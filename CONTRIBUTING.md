# Contributing to shadcn-registry-sync-mcp

Thank you for your interest in contributing! This guide will help you get started.

## 🚀 Quick Start

### 1. Fork and Clone

```bash
git clone https://github.com/your-username/shadcn-registry-sync-mcp.git
cd shadcn-registry-sync-mcp
```

### 2. Install Dependencies

```bash
yarn install
```

### 3. Build the Project

```bash
yarn build
```

### 4. Test Locally

```bash
export PROJECT_ROOT=/path/to/test/project
node run-local.js
```

---

## 📋 Development Workflow

### Making Changes

1. **Create a branch**:

   ```bash
   git checkout -b feat/your-feature-name
   ```

2. **Make your changes** in the `src/` directory

3. **Build and test**:

   ```bash
   yarn build
   yarn lint
   yarn format
   node run-local.js
   ```

4. **Commit using Commitizen**:

   ```bash
   yarn commit
   ```

   This will launch an interactive prompt to create properly formatted commit messages.

### Commit Message Format

This project follows [Conventional Commits](https://www.conventionalcommits.org/):

```
<type>(<scope>): <description>

[optional body]

[optional footer]
```

**Types:**

- `feat`: New feature
- `fix`: Bug fix
- `docs`: Documentation changes
- `style`: Code style changes (formatting, etc.)
- `refactor`: Code refactoring
- `perf`: Performance improvements
- `test`: Adding or updating tests
- `build`: Build system changes
- `ci`: CI/CD changes
- `chore`: Maintenance tasks
- `revert`: Reverting changes

**Examples:**

```
feat(scanner): add support for custom component directories
fix(parser): resolve nested import detection
docs: update architecture documentation
refactor(builder): simplify registry item construction
```

### Pre-commit Hooks

This project uses Husky with lint-staged:

- **pre-commit**: Automatically runs ESLint and Prettier on staged files
- **commit-msg**: Validates commit message format

Files are automatically formatted and linted before commit. If there are errors, the commit will be rejected.

---

## 🏗️ Architecture Overview

### Key Files

| File               | Purpose                           |
| ------------------ | --------------------------------- |
| `src/index.ts`     | MCP server entry point            |
| `src/scanner.ts`   | Discovers components in project   |
| `src/parser.ts`    | Analyzes imports and dependencies |
| `src/builder.ts`   | Constructs registry.json          |
| `src/describer.ts` | Generates smart descriptions      |
| `src/constants.ts` | Configuration constants           |
| `src/types.ts`     | TypeScript type definitions       |

### Data Flow

```mermaid
flowchart LR
    A[MCP Client] --> B[index.ts]
    B --> C[run-local.js]
    C --> D[scanner.ts]
    D --> E[parser.ts]
    E --> F[builder.ts]
    F --> G[registry.json]

    D --> H[(filesystem)]
    E --> I[(imports)]
    F --> J[(descriptions)]

    style A fill:#4caf50,color:#fff
    style G fill:#2196f3,color:#fff
    style H fill:#f0f0f0
    style I fill:#f0f0f0
    style J fill:#f0f0f0
```

For detailed architecture, see [ARCHITECTURE.md](./ARCHITECTURE.md).

---

## 🧪 Testing

### Manual Testing

```bash
# Build
yarn build

# Run sync on a test project
export PROJECT_ROOT=/path/to/test/project
node run-local.js

# Verify output
cat registry.json | jq '.items | length'
```

### Linting

```bash
# Check for lint errors
yarn lint

# Auto-fix
yarn lint:fix
```

### Formatting

```bash
# Check formatting
yarn format:check

# Format files
yarn format
```

---

## 📝 Making Pull Requests

1. **Fork** the repository
2. **Create** a feature branch from `main`
3. **Make** your changes
4. **Test** thoroughly
5. **Commit** using `yarn commit`
6. **Push** to your fork
7. **Open** a Pull Request

### PR Title Format

PR titles should follow Conventional Commits:

```
feat: add support for custom scan directories
fix: resolve import parsing for nested paths
```

### PR Description

Include:

- **What** changes were made
- **Why** the changes are needed
- **How** to test the changes
- Screenshots or examples (if applicable)

---

## 🐛 Reporting Issues

### Bug Reports

Include:

- **Steps to reproduce**
- **Expected behavior**
- **Actual behavior**
- **Environment** (Node version, OS)
- **Error messages** or logs

### Feature Requests

Include:

- **Use case** - why you need this feature
- **Proposed solution** - how it should work
- **Alternatives considered** - other approaches

---

## 💻 Development Tips

### Debugging

Add debug logs in your code:

```typescript
console.error('[debug] Your message:', data);
```

### Understanding the Codebase

1. Start with `src/index.ts` to understand the MCP server setup
2. Read `src/scanner.ts` to see how components are discovered
3. Check `src/parser.ts` for dependency analysis logic
4. Look at `src/builder.ts` for registry construction

### Common Tasks

**Add a new scan directory:**

```typescript
// src/constants.ts
export const COMPONENT_DIRS = ['src/components', 'src/new-dir'];
```

**Add a new description pattern:**

```typescript
// src/describer.ts
if (name.startsWith('your-pattern-')) return `Description for ${name}`;
```

**Add a new dependency skip rule:**

```typescript
// src/constants.ts
export const FRAMEWORK_DEPS = new Set([
  'react',
  'your-package', // Add here
]);
```

---

## 🎯 Areas Needing Contribution

- [ ] Unit tests for scanner, parser, builder
- [ ] Integration tests with mock projects
- [ ] Support for additional component types
- [ ] Performance optimizations for large projects
- [ ] Documentation improvements
- [ ] TypeScript type enhancements

---

## 📄 Code of Conduct

- Be respectful and inclusive
- Provide constructive feedback
- Accept constructive criticism
- Focus on what's best for the community

---

## 🙏 Thank You!

Every contribution, no matter how small, makes a difference. We appreciate your time and effort in making this project better!

---

**Need help?** [Report an issue](https://github.com/dianramdhani/shadcn-registry-sync-mcp/issues) or reach out to the maintainers.
