# Architecture Documentation

## Overview

**shadcn-registry-sync-mcp** is a Model Context Protocol (MCP) server that automates the maintenance of `registry.json` manifests for shadcn/ui projects. It scans project source code, detects components/blocks/hooks/utilities, analyzes dependencies, and generates a registry manifest compatible with the shadcn/ui standard.

## System Architecture

### High-Level Component Architecture

```mermaid
graph TB
    subgraph Client["MCP Client Layer"]
        A[MCP Client / AI Assistant]
    end

    subgraph Server["MCP Server Layer"]
        B[index.ts - MCP Server Entry Point]
    end

    subgraph Runner["Runner Layer"]
        C[run-local.js - Standalone Runner]
    end

    subgraph Core["Core Logic Layer"]
        D[scanner.ts - Project Discovery]
        E[parser.ts - Dependency Analyzer]
        F[builder.ts - Registry Constructor]
        G[describer.ts - Description Generator]
    end

    subgraph Data["Data Layer"]
        H[("Project Filesystem")]
        I[("registry.json")]
    end

    A -->|1. sync-registry call| B
    B -->|2. spawn child process| C
    C -->|3. orchestrates| D
    C -->|4. orchestrates| E
    C -->|5. orchestrates| F

    D -->|6. read directory| H
    D -->|7. ScannedItem array| C

    E -->|8. read imports| H
    E -->|9. AnalyzedDependencies| F

    F -->|10. generate metadata| G
    G -->|11. read source| H
    G -->|12. description| F

    F -->|13. Registry object| C
    C -->|14. writeFile| I

    style Client fill:#e1f5ff
    style Server fill:#fff4e1
    style Runner fill:#f0f0f0
    style Core fill:#e8f5e9
    style Data fill:#fce4ec
```

### Module Dependency Graph

```mermaid
graph LR
    subgraph Entry["Entry Points"]
        A[index.ts]
        B[run-local.js]
    end

    subgraph Core["Core Modules"]
        C[scanner.ts]
        D[parser.ts]
        E[builder.ts]
        F[describer.ts]
    end

    subgraph Support["Support Modules"]
        G[constants.ts]
        H[types.ts]
    end

    A --> C
    A --> D
    A --> E
    B --> C
    B --> E

    C --> G
    C --> H

    D --> G
    D --> H

    E --> F
    E --> D
    E --> G
    E --> H

    F --> G
    F --> H

    style Entry fill:#e3f2fd
    style Core fill:#f3e5f5
    style Support fill:#fff3e0
```

## Module Responsibilities

### 1. `index.ts` - MCP Server Entry Point

**Purpose:** Exposes the `sync-registry` tool to MCP clients.

**Responsibilities:**

- Registers MCP tool with Zod-validated schema
- Resolves project root (auto-detect or user-provided)
- Spawns `run-local.js` as a child process for clean module resolution
- Reads generated `registry.json` and formats summary for AI client
- Handles errors and returns structured feedback

**Key Design Decisions:**

- Uses separate process execution to avoid module caching issues
- Returns rich summary with item counts and breakdown by type

---

### 2. `run-local.js` - Standalone Runner

**Purpose:** Executable script for running registry sync outside MCP context.

**Responsibilities:**

- Reads `PROJECT_ROOT` from environment variable
- Executes scan → build pipeline
- Writes `registry.json` to project root

**Usage:**

```bash
PROJECT_ROOT=/path/to/project node run-local.js
```

---

### 3. `scanner.ts` - Project Discovery Engine

**Purpose:** Scans project filesystem to discover registry items.

**Scanned Directories:**
| Directory | Type | Description |
|-----------|------|-------------|
| `src/components` | component | Reusable UI components |
| `src/features` | block | Feature modules (layouts, components, models) |
| `src/hooks` | hook | Custom React hooks |
| `src/lib` | lib | Utility libraries |
| `src/types` | file | TypeScript type definitions |

**Key Functions:**

- **`scanComponents()`**: Scans `src/components/*` for component directories with `index.tsx`
- **`scanFeatures()`**: Recursively discovers feature modules with complex nesting
  - `features/[domain]/layouts/*` → blocks
  - `features/[domain]/components/*` → blocks (recursive)
  - `features/[domain]/models/*` → blocks
- **`scanHooks()`**: Scans `src/hooks/*.ts` for hook files
- **`scanLib()`**: Scans `src/lib/*.ts` (skips `storybook/` directory)
- **`scanTypes()`**: Scans `src/types/*.d.ts` for type definitions

**File Filtering:**

- Skips: `.stories.tsx`, `.test.tsx`, `.spec.tsx`
- Includes: `index.tsx`, `*.model.ts`, `*.d.ts`, and all `.ts/.tsx` files

**Recursive Discovery:**

- `findComponentDirsRecursive()` finds deeply nested components:
  ```
  features/report/components/device-availability/
    └── card-info-device-availability/
        └── index.tsx  ← detected as component
  ```

---

### 4. `parser.ts` - Dependency Analyzer

**Purpose:** Analyzes import statements to classify dependencies.

**Import Classification:**

```mermaid
flowchart TD
    A[Import Specifier] --> B{Import Type?}

    B -->|Internal @/...| C{Path Prefix}
    B -->|External npm| D{Dependency Type}

    C -->|components/| E[registryDeps]
    C -->|hooks/| E
    C -->|lib/| E
    C -->|features/| E

    C -->|skip list| F[Skip]

    D -->|Framework deps| F
    D -->|Implicit deps| F
    D -->|node:* modules| F
    D -->|trackable| G[dependencies]

    style A fill:#4caf50,color:#fff
    style E fill:#2196f3,color:#fff
    style G fill:#2196f3,color:#fff
    style F fill:#9e9e9e,color:#fff
```

**Key Functions:**

- **`extractImports()`**: Regex-based import extraction

  ```typescript
  // Handles:
  import X from 'specifier';
  import { X } from 'specifier';
  import type { X } from 'specifier';
  import 'specifier';
  ```

- **`resolveInternalImport()`**: Maps `@/components/button` → `button`
  - Special handling for `features/` paths with nested structures
  - Filesystem verification for index file existence

- **`analyzeDependencies()`**: Classifies all imports from item files
  - Tracks npm packages (excludes framework deps like `react`)
  - Tracks registry dependencies (e.g., `@shadcn-ui/button`)
  - Handles implicit deps (e.g., `@tanstack/react-table` → `@shadcn-ui/tanstack-table`)

**Skip Lists:**

- **Framework deps:** `react`, `react-dom`, `react-router`, etc.
- **Implicit deps:** `clsx`, `tailwind-merge`, `tailwindcss`
- **Node built-ins:** `node:*` modules

---

### 5. `builder.ts` - Registry Constructor

**Purpose:** Transforms scanned items into shadcn-compatible registry format.

**Transformation Pipeline:**

```mermaid
flowchart LR
    A["ScannedItem array"] --> B[buildRegistryItem]
    B --> C["RegistryItem array"]
    C --> D[sortItems by type order]
    D --> E["Registry - schema, name, homepage, items"]

    style A fill:#4caf50,color:#fff
    style E fill:#2196f3,color:#fff
```

**Type Mapping:**
| Scanned Kind | Registry Type |
|--------------|---------------|
| component | `registry:component` |
| block | `registry:block` |
| hook | `registry:hook` |
| lib | `registry:lib` |
| file | `registry:file` |

**Metadata Generation:**

- **Title:** Converts `kebab-case` → `Title Case` (or `camelCase` for hooks)
- **Description:** Delegated to `describer.ts`
- **Files:** Maps file paths with optional `target` for blocks
- **Dependencies:** Injects non-empty `dependencies` and `registryDependencies` arrays

**Sorting Order:**

1. `registry:lib` (priority 0)
2. `registry:file` (priority 1)
3. `registry:hook` (priority 2)
4. `registry:component` (priority 3)
5. `registry:block` (priority 4)

---

### 6. `describer.ts` - Smart Description Generator

**Purpose:** Generates rich, contextual descriptions by analyzing source code.

**Analysis Pipeline:**

```mermaid
flowchart TD
    A[Source Files] --> B[readSourceContent]
    B --> C{Analysis Steps}

    C --> D[extractLeadingComment<br/>JSDoc extraction]
    C --> E[extractExports<br/>symbol detection]
    C --> F[extractImportSources<br/>library detection]
    C --> G[detectNamePattern<br/>naming conventions]

    D --> H[generateKindDescription]
    E --> H
    F --> H
    G --> H

    style A fill:#4caf50,color:#fff
    style H fill:#2196f3,color:#fff
```

**Description Strategies:**

1. **JSDoc Priority:** Uses attached JSDoc comments if available

   ```typescript
   /**
    * Confirmation dialog for deleting users
    */
   export function DialogDeleteUser() { ... }
   ```

2. **Pattern Matching:** Detects naming conventions
   - `dialog-delete-*` → "Confirmation dialog for deleting \*"
   - `drawer-configure-*` → "Configuration drawer for \*"
   - `chart-trend-*` → "Trend line chart visualization for \*"
   - `table-*` → "Data table for displaying \*"
   - `*-models` → "Data models, types, and API service functions for \*"

3. **Library Context:** Enriches with library information
   - `@radix-ui/react-dialog` → "built on Radix UI Dialog primitive"
   - `@tanstack/react-table` → "built on TanStack Table"
   - `vaul` → "built on Vaul drawer"

4. **Export Summarization:** Lists exported symbols
   - `Exports: useFoo, useBar`

**Hook-Specific Analysis:**
Detects hook patterns from source content:

- `matchMedia` → mobile viewport detection
- `useSWR` / `useSWRMutation` → data fetching with cache invalidation
- `useReactTable` → table state management
- `debounce` → debounced value updates
- `theme` → light/dark mode management

---

### 7. `constants.ts` - Configuration Hub

**Purpose:** Centralized configuration for paths, patterns, and metadata.

**Configuration Categories:**

| Category           | Constants                                                            |
| ------------------ | -------------------------------------------------------------------- |
| Registry Metadata  | `REGISTRY_SCHEMA`, `REGISTRY_NAME`, `REGISTRY_HOMEPAGE`              |
| Path Configs       | `COMPONENT_DIRS`, `FEATURE_DIR`, `HOOKS_DIR`, `LIB_DIR`, `TYPES_DIR` |
| Skip Patterns      | `LIB_SKIP_DIRS`, `SKIP_FILE_PATTERNS`                                |
| Dependency Filters | `FRAMEWORK_DEPS`, `INTERNAL_SKIP_IMPORTS`, `IMPLICIT_DEPS`           |
| Path Resolvers     | `ALIAS_PREFIX`, `ALIAS_SRC`, `INTERNAL_PATH_PREFIXES`                |

---

### 8. `types.ts` - Type Definitions

**Purpose:** Shared TypeScript interfaces for type safety across modules.

**Core Types:**

```typescript
// Registry output types (shadcn-compatible)
RegistryItem { name, type, title, description, files, dependencies?, registryDependencies? }
RegistryFile { type, path, target? }
Registry { $schema, name, homepage, items }

// Internal scanner types
ScannedItem { name, kind, files, baseDir, targetPrefix? }
ParsedImport { specifier, isInternal }
AnalyzedDependencies { dependencies, registryDependencies }
```

---

## Data Flow

### Complete Synchronization Flow (Sequence Diagram)

```mermaid
sequenceDiagram
    participant Client as MCP Client
    participant Server as index.ts<br/>(MCP Server)
    participant Runner as run-local.js
    participant Scanner as scanner.ts
    participant Parser as parser.ts
    participant Builder as builder.ts
    participant Describer as describer.ts
    participant FS as Filesystem

    Client->>Server: sync-registry tool call
    Server->>Server: Validate input schema
    Server->>Runner: Spawn child process

    activate Runner
    Runner->>Scanner: scanProject(projectRoot)
    activate Scanner

    loop Scan each directory type
        Scanner->>FS: readdir(src/components, src/features, etc.)
        FS-->>Scanner: Directory entries
        Scanner->>FS: stat() to check file/directory
        FS-->>Scanner: File stats
        Scanner->>FS: readFile(index.tsx)
        FS-->>Scanner: File content
    end

    Scanner-->>Runner: ScannedItem[]
    deactivate Scanner

    Runner->>Builder: buildRegistry(scannedItems)
    activate Builder

    loop Build each registry item
        Builder->>Builder: kindToRegistryType()
        Builder->>Builder: generateTitle()
        Builder->>Describer: generateSmartDescription()
        activate Describer
        Describer->>FS: readFile(source files)
        FS-->>Describer: Source content
        Describer->>Describer: extractLeadingComment()
        Describer->>Describer: extractExports()
        Describer->>Describer: detectNamePattern()
        Describer-->>Builder: description string
        deactivate Describer

        Builder->>Parser: analyzeDependencies(files)
        activate Parser
        Parser->>FS: readFile(each file)
        FS-->>Parser: File content
        Parser->>Parser: extractImports()
        Parser->>Parser: resolveInternalImport()
        Parser->>Parser: classifyDependencies()
        Parser-->>Builder: dependencies, registryDependencies
        deactivate Parser

        Builder->>Builder: buildRegistryFiles()
    end

    Builder->>Builder: sortItems() by type order
    Builder-->>Runner: Registry object
    deactivate Builder

    Runner->>FS: writeFile(registry.json)
    Runner-->>Server: Exit 0 (success)
    deactivate Runner

    Server->>FS: readFile(registry.json)
    FS-->>Server: Registry content
    Server->>Server: Generate summary
    Server-->>Client: Return tool result
```

### Scanner Discovery Flow

```mermaid
graph TD
    Start[scanProject] --> ScanComp[scanComponents]
    Start --> ScanFeat[scanFeatures]
    Start --> ScanHooks[scanHooks]
    Start --> ScanLib[scanLib]
    Start --> ScanTypes[scanTypes]

    ScanComp --> CompLoop{For each dir in<br/>src/components}
    CompLoop -->|has index.tsx| CompAdd[Add ScannedItem]
    CompLoop -->|no index| CompSkip[Skip]

    ScanFeat --> DomainLoop{For each domain}
    DomainLoop --> Layouts[Scan layouts → blocks]
    DomainLoop --> CompScan[Scan components → blocks<br/>recursive]
    DomainLoop --> Models[Scan models → blocks]

    CompScan --> Recurse[findComponentDirsRecursive]
    Recurse --> HasIndex{Has index file?}
    HasIndex -->|yes| AddDir[Add to results]
    HasIndex -->|no| RecurseSub[Recurse subdirs]

    ScanHooks --> HookLoop{"For each file in src/hooks"}
    HookLoop -->|*.ts file| HookAdd[Add ScannedItem]

    ScanLib --> LibLoop{"For each file in src/lib"}
    LibLoop -->|Skip storybook| LibSkip[Skip]
    LibLoop -->|*.ts file| LibAdd[Add ScannedItem]

    ScanTypes --> TypeLoop{"For each file in src/types"}
    TypeLoop -->|*.d.ts file| TypeAdd[Add ScannedItem]

    CompAdd --> Collect["Collect all ScannedItem array"]
    HookAdd --> Collect
    LibAdd --> Collect
    TypeAdd --> Collect
    Layouts --> Collect
    CompScan --> Collect
    Models --> Collect

    style Start fill:#4caf50,color:#fff
    style Collect fill:#2196f3,color:#fff
```

### Parser Dependency Classification Flow

```mermaid
flowchart TD
    Start[analyzeDependencies] --> ReadFile[Read file content]
    ReadFile --> Extract[extractImports regex]

    Extract --> Classify{Import type?}

    Classify -->|"@/... Internal"| InternalCheck{Resolve path}
    Classify -->|"./... Relative"| ResolveRel[Resolve to alias path]
    Classify -->|npm package| NpmCheck{Should track?}

    InternalCheck -->|components/| CompDep["registryDeps += item name"]
    InternalCheck -->|hooks/| HookDep["registryDeps += hook name"]
    InternalCheck -->|lib/| LibDep["registryDeps += lib name"]
    InternalCheck -->|features/| FeatDep["registryDeps += feature name"]
    InternalCheck -->|skip list| SkipInt[Skip]

    ResolveRel --> InternalCheck

    NpmCheck -->|Framework deps| SkipFwk["Skip react, react-dom, etc."]
    NpmCheck -->|Implicit deps| SkipImp["Skip clsx, tailwind-merge"]
    NpmCheck -->|node modules| SkipNode[Skip]
    NpmCheck -->|trackable| NpmDep["dependencies += package name"]

    CompDep --> Collect1{More files?}
    HookDep --> Collect1
    LibDep --> Collect1
    FeatDep --> Collect1
    SkipInt --> Collect1
    SkipFwk --> Collect1
    SkipImp --> Collect1
    SkipNode --> Collect1
    NpmDep --> Collect1

    Collect1 -->|yes| ReadFile
    Collect1 -->|no| Return[Return dependencies]

    NpmDep -->|has tanstack table| Special{Special cases?}
    Special -->|"ownName != tanstack-table"| Tanstack["registryDeps += @shadcn-ui/tanstack-table"]
    Special -->|no special| Return

    style Start fill:#4caf50,color:#fff
    style Return fill:#2196f3,color:#fff
    style Special fill:#ff9800,color:#fff
```

### Describer Analysis Pipeline

```mermaid
flowchart LR
    Start[generateSmartDescription] --> ReadSource[readSourceContent]

    ReadSource --> Parallel1[extractLeadingComment]
    ReadSource --> Parallel2[extractExports]
    ReadSource --> Parallel3[extractImportSources]
    ReadSource --> Parallel4[detectNamePattern]

    Parallel1 --> JSDoc{Has JSDoc?}
    Parallel2 --> Exports[Summarize exports]
    Parallel3 --> Libs[getLibContext]
    Parallel4 --> Pattern[Pattern description]

    JSDoc -->|yes| UseJSDoc[Return JSDoc]
    JSDoc -->|no| KindCheck{Item kind?}

    KindCheck -->|component| DescribeComp[describeComponent]
    KindCheck -->|block| DescribeBlock[describeBlock]
    KindCheck -->|hook| DescribeHook[describeHook]
    KindCheck -->|lib| DescribeLib[describeLib]
    KindCheck -->|file| DescribeFile[describeFile]

    DescribeComp --> Combine1[Combine: pattern + lib + exports]
    DescribeBlock --> Combine2[Combine: pattern + lib + exports]
    DescribeHook --> AnalyzeHook{Content patterns?}
    DescribeLib --> AnalyzeLib{Name-based rules}
    DescribeFile --> Combine4[Types/interfaces list]

    AnalyzeHook -->|matchMedia| HookMobile[Mobile viewport hook]
    AnalyzeHook -->|useSWR| HookSWR[SWR data fetching]
    AnalyzeHook -->|useReactTable| HookTable[TanStack Table]
    AnalyzeHook -->|debounce| HookDebounce[Debounced value]
    AnalyzeHook -->|theme| HookTheme[Theme management]

    AnalyzeLib -->|utils| LibUtils[Utility functions + cn]
    AnalyzeLib -->|axios| LibAxios[HTTP client instance]
    AnalyzeLib -->|storage| LibStorage[localStorage wrapper]
    AnalyzeLib -->|adapter| LibAdapter[Data adapter class]
    AnalyzeLib -->|default| LibDefault[Generic lib description]

    Combine1 --> Join[Join description parts]
    Combine2 --> Join
    HookMobile --> Join
    HookSWR --> Join
    HookTable --> Join
    HookDebounce --> Join
    HookTheme --> Join
    LibUtils --> Join
    LibAxios --> Join
    LibStorage --> Join
    LibAdapter --> Join
    LibDefault --> Join
    Combine4 --> Join

    UseJSDoc --> Final[Return description]
    Join --> Final

    style Start fill:#4caf50,color:#fff
    style Final fill:#2196f3,color:#fff
```

### Builder Transformation Pipeline

```mermaid
flowchart LR
    Input["ScannedItem array"] --> Map[map buildRegistryItem]

    subgraph BuildItem["buildRegistryItem"]
        direction TB
        B1[kindToRegistryType] --> B2[generateTitle]
        B2 --> B3[generateSmartDescription]
        B3 --> B4[buildRegistryFiles]
        B4 --> B5[analyzeDependencies]
        B5 --> B6[Assemble RegistryItem]
    end

    Map --> BuildItem
    BuildItem --> Sort[sortItems by type order]

    subgraph SortOrder["Type Priority"]
        direction TB
        S1["registry:lib - priority 0"]
        S2["registry:file - priority 1"]
        S3["registry:hook - priority 2"]
        S4["registry:component - priority 3"]
        S5["registry:block - priority 4"]
    end

    Sort --> SortOrder
    SortOrder --> Assemble[Assemble Registry object]

    Assemble --> Output["Registry - schema, name, homepage, items"]

    style Input fill:#4caf50,color:#fff
    style Output fill:#2196f3,color:#fff
    style BuildItem fill:#fff3e0
    style SortOrder fill:#f3e5f5
```

---

## Design Principles

### 1. Separation of Concerns

Each module has a single, well-defined responsibility:

- **Scanner:** Discovery only (no analysis)
- **Parser:** Analysis only (no I/O)
- **Builder:** Transformation only (no discovery)
- **Describer:** Description generation only

### 2. Process Isolation

Runner executes in separate process to:

- Avoid module caching issues
- Ensure clean filesystem state
- Enable standalone execution

### 3. Convention Over Configuration

Sensible defaults reduce configuration overhead:

- Standard directory structure (`src/components`, `src/hooks`, etc.)
- Automatic dependency detection
- Pattern-based description generation

### 4. Extensibility

Easy to extend with new scanners:

- Add directory to `COMPONENT_DIRS` array
- Implement new `scan*()` function
- Update `kindToRegistryType()` mapping

### 5. Type Safety

Comprehensive TypeScript types prevent runtime errors:

- Strict interfaces for all data structures
- Type guards for runtime validation
- No `any` types in core logic

---

## Extension Points

### Adding New Component Types

```mermaid
graph TD
    Start[Add New Type] --> Step1[Add scanner function<br/>in scanner.ts]
    Step1 --> Step2[Register in<br/>scanProject]
    Step2 --> Step3[Update kindToRegistryType<br/>in builder.ts]
    Step3 --> Step4[Add to ScannedItemKind<br/>in types.ts]
    Step4 --> Step5[Add description logic<br/>in describer.ts]
    Step5 --> Test[Test with sample files]

    style Start fill:#4caf50,color:#fff
    style Test fill:#2196f3,color:#fff
```

**Example: Adding a new "widget" type**

1. **Add scanner function** in `scanner.ts`:

   ```typescript
   function scanWidgets(projectRoot: string): ScannedItem[] {
     // ... implementation
   }
   ```

2. **Register in `scanProject()`**:

   ```typescript
   export function scanProject(projectRoot: string): ScannedItem[] {
     return [
       ...scanComponents(projectRoot),
       ...scanWidgets(projectRoot), // ← add here
     ];
   }
   ```

3. **Update type mapping** in `builder.ts`:
   ```typescript
   function kindToRegistryType(kind: ScannedItem['kind']): RegistryType {
     switch (kind) {
       case 'widget':
         return 'registry:component'; // ← add case
     }
   }
   ```

### Adding Custom Description Patterns

```mermaid
graph LR
    Start[New Pattern] --> Step1{Pattern type?}

    Step1 -->|Naming pattern| NamePattern[Add to<br/>detectNamePattern]
    Step1 -->|Library detection| LibPattern[Add to<br/>KNOWN_LIBS]
    Step1 -->|Hook behavior| HookPattern[Add to<br/>describeHook]
    Step1 -->|Lib behavior| LibDesc[Add to<br/>describeLib]

    NamePattern --> Test[Test description<br/>generation]
    LibPattern --> Test
    HookPattern --> Test
    LibDesc --> Test

    style Start fill:#4caf50,color:#fff
    style Test fill:#2196f3,color:#fff
```

1. **Add pattern to `detectNamePattern()`** in `describer.ts`:

   ```typescript
   if (name.startsWith('widget-')) return `Custom widget for ${nameToSubject(name, 'widget-')}`;
   ```

2. **Add library context** to `KNOWN_LIBS`:
   ```typescript
   const KNOWN_LIBS: Record<string, string> = {
     'my-custom-lib': 'My Custom Library',
   };
   ```

### Modifying Scan Directories

```mermaid
graph TD
    Config[constants.ts] --> CompDirs[COMPONENT_DIRS]
    Config --> FeatureDir[FEATURE_DIR]
    Config --> HooksDir[HOOKS_DIR]
    Config --> LibDir[LIB_DIR]
    Config --> TypesDir[TYPES_DIR]

    CompDirs --> Scanner[scanner.ts]
    FeatureDir --> Scanner
    HooksDir --> Scanner
    LibDir --> Scanner
    TypesDir --> Scanner

    Scanner --> Results["ScannedItem array"]

    style Config fill:#ff9800,color:#fff
    style Results fill:#2196f3,color:#fff
```

To add a new scan directory, update `constants.ts`:

```typescript
// Add new directory to scan
export const COMPONENT_DIRS = ['src/components', 'src/ui'];

// Or add entirely new category
export const WIDGETS_DIR = 'src/widgets';
```

---

## Testing Strategy

### Test Coverage Map

```mermaid
graph TD
    subgraph Unit["Unit Tests"]
        U1[scanner.test.ts<br/>Directory discovery]
        U2[parser.test.ts<br/>Import extraction]
        U3[builder.test.ts<br/>Registry assembly]
        U4[describer.test.ts<br/>Description generation]
    end

    subgraph Integration["Integration Tests"]
        I1[Full pipeline test<br/>scan → parse → build]
        I2[Filesystem I/O test<br/>read → write registry.json]
        I3[MCP tool test<br/>sync-registry invocation]
    end

    subgraph Fixture["Test Fixtures"]
        F1[mock-project/<br/>src/components/]
        F2[mock-project/<br/>src/features/]
        F3[mock-project/<br/>src/hooks/]
        F4[expected-registry.json]
    end

    U1 --> F1
    U2 --> F1
    U3 --> F4
    U4 --> F1

    I1 --> U1
    I1 --> U2
    I1 --> U3
    I2 --> I1
    I3 --> I2

    style Unit fill:#e8f5e9
    style Integration fill:#fff3e0
    style Fixture fill:#e3f2fd
```

### Manual Testing Flow

```mermaid
sequenceDiagram
    participant Dev as Developer
    participant CLI as Terminal
    participant Runner as run-local.js
    participant FS as Filesystem

    Dev->>CLI: node run-local.js
    CLI->>Runner: Execute
    Runner->>FS: Scan project
    FS-->>Runner: Files found
    Runner->>FS: Write registry.json
    FS-->>Runner: Write complete
    Runner-->>CLI: Exit 0

    Dev->>CLI: cat registry.json
    CLI-->>Dev: Display registry
    Dev->>Dev: Verify output
```

### Debugging Workflow

```mermaid
flowchart TD
    Start[Issue Detected] --> Check{What failed?}

    Check -->|No items found| DebugScan[Debug scanner]
    Check -->|Wrong deps| DebugParse[Debug parser]
    Check -->|Bad description| DebugDesc[Debug describer]
    Check -->|Invalid schema| DebugBuild[Debug builder]

    DebugScan --> Log1[console.error<br/>scannedItems.length]
    DebugParse --> Log2[console.error<br/>extracted imports]
    DebugDesc --> Log3[console.error<br/>description output]
    DebugBuild --> Log4[console.error<br/>registry structure]

    Log1 --> Fix[Apply fix]
    Log2 --> Fix
    Log3 --> Fix
    Log4 --> Fix

    Fix --> Rebuild[npm run build]
    Rebuild --> Retest[node run-local.js]
    Retest --> Verify{Issue resolved?}

    Verify -->|yes| Done[✅ Done]
    Verify -->|no| Check

    style Start fill:#f44336,color:#fff
    style Done fill:#4caf50,color:#fff
    style Verify fill:#ff9800,color:#fff
```

---

## Performance Considerations

### Performance Bottleneck Analysis

```mermaid
graph TD
    subgraph Scanner["Scanner Performance"]
        S1["readdirSync - Fast - OS level"]
        S2["statSync - Medium - FS metadata"]
        S3["findComponentDirsRecursive - Slow - deep traversal"]
    end

    subgraph Parser["Parser Performance"]
        P1["readFileSync - Medium - FS I/O"]
        P2["Regex exec - Fast - in-memory"]
        P3["existsSync - Fast - FS check"]
    end

    subgraph Describer["Describer Performance"]
        D1["readFileSync x N files - Slow - multiple I/O"]
        D2["Multiple regex passes - Medium - string parsing"]
        D3["String manipulation - Fast - in-memory"]
    end

    subgraph Builder["Builder Performance"]
        B1["Array mapping - Fast"]
        B2["Sorting O-n-log-n - Fast"]
        B3["Object assembly - Fast"]
    end

    S3 -->|Bottleneck| LargeProj[Large projects]
    P1 -->|Bottleneck| ManyFiles[Many files]
    D1 -->|Bottleneck| DeepAnalysis[Deep analysis]

    style LargeProj fill:#ff9800,color:#fff
    style ManyFiles fill:#ff9800,color:#fff
    style DeepAnalysis fill:#ff9800,color:#fff
```

### Optimization Strategies

| Module        | Current               | Bottleneck                     | Future Optimization                                |
| ------------- | --------------------- | ------------------------------ | -------------------------------------------------- |
| **Scanner**   | Sync `readdirSync`    | Deep recursive traversal       | Async with `fs.promises`, parallel directory scans |
| **Parser**    | Sync `readFileSync`   | Multiple reads per file        | Cache file content, single-pass parsing            |
| **Describer** | Multiple regex passes | String manipulation            | Pre-compiled regex, memoization                    |
| **Builder**   | Sort after build      | O(n log n) on large registries | Incremental sort, maintain order during build      |

### Performance Flow Analysis

```mermaid
flowchart LR
    subgraph Current["Current Flow"]
        C1[Scan All Dirs] --> C2[Read All Files]
        C2 --> C3[Parse All Imports]
        C3 --> C4[Generate All Descriptions]
        C4 --> C5[Build Registry]
        C5 --> C6[Write Output]
    end

    subgraph Optimized["Optimized Flow"]
        O1[Parallel Scan] --> O2[Cache File Content]
        O2 --> O3[Single-pass Parse]
        O3 --> O4[Memoized Descriptions]
        O4 --> O5[Incremental Build]
        O5 --> O6[Write Output]
    end

    Current -.->|Refactor| Optimized

    style Current fill:#ffebee
    style Optimized fill:#e8f5e9
```

### Scalability Characteristics

```mermaid
xychart-beta
    title "Performance Scaling by Project Size"
    x-axis [Small, Medium, Large, XLarge]
    y-axis "Relative Time (ms)" 0 --> 1000
    line [50, 150, 400, 800]
    bar [50, 150, 400, 800]
```

**Scaling Factors:**

- **Scanner:** Linear with directory count
- **Parser:** Linear with file count × average imports per file
- **Describer:** Linear with file count × file size
- **Builder:** O(n log n) with item count

---

## File Structure

### Physical Directory Structure

```
shadcn-registry-sync-mcp/
├── src/
│   ├── index.ts          # MCP server entry point
│   ├── scanner.ts        # Project discovery
│   ├── parser.ts         # Dependency analysis
│   ├── builder.ts        # Registry construction
│   ├── describer.ts      # Description generation
│   ├── constants.ts      # Configuration
│   └── types.ts          # Type definitions
├── dist/                 # Compiled JavaScript output
├── run-local.js          # Standalone runner
├── package.json          # Dependencies & scripts
├── tsconfig.json         # TypeScript configuration
├── README.md             # User documentation
└── ARCHITECTURE.md       # Developer documentation
```

### Module Import Dependencies

| Module         | Imports From                               |
| -------------- | ------------------------------------------ |
| `index.ts`     | scanner, parser, builder, constants, types |
| `run-local.js` | scanner, builder                           |
| `scanner.ts`   | constants, types                           |
| `parser.ts`    | constants, types                           |
| `builder.ts`   | describer, parser, constants, types        |
| `describer.ts` | types                                      |
| `constants.ts` | —                                          |
| `types.ts`     | —                                          |

---

## Glossary

### Core Concepts

```mermaid
mindmap
  root((Core Concepts))
    Registry Item
      Component
      Block
      Hook
      Lib
      File
    Dependency
      NPM Package
      Registry Dep
    Scanning
      Directory
      File
      Index
    Description
      JSDoc
      Pattern
      Export
```

### Term Definitions

| Term                    | Definition                                                         | Example                                               |
| ----------------------- | ------------------------------------------------------------------ | ----------------------------------------------------- |
| **Registry Item**       | A shadcn-compatible component/block/hook/lib definition            | `{ name: "button", type: "registry:component" }`      |
| **Scanned Item**        | Internal representation of discovered project item                 | `{ name: "button", kind: "component", files: [...] }` |
| **Registry Dependency** | Reference to another item in the registry (`@shadcn-ui/*`)         | `@shadcn-ui/button`                                   |
| **NPM Dependency**      | External package from node_modules                                 | `@radix-ui/react-slot`                                |
| **Block**               | Composite component with multiple files or complex structure       | Feature layouts, multi-file components                |
| **Feature**             | Domain-specific module containing layouts, components, and models  | `features/auth/components/*`                          |
| **MCP Server**          | Model Context Protocol server exposing tools to AI clients         | `sync-registry` tool                                  |
| **ScannedItem**         | Internal type representing a discovered item before transformation | Used internally by scanner                            |
| **RegistryItem**        | Final shadcn-compatible output format                              | Written to registry.json                              |

---

_Last updated: March 11, 2026_
