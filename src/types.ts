/**
 * Registry Standards Types
 * Definitions matching the shadcn/ui registry schema.
 */

export type RegistryType =
  | 'registry:component'
  | 'registry:block'
  | 'registry:hook'
  | 'registry:lib'
  | 'registry:file'
  | 'registry:item';

export interface RegistryFile {
  type: RegistryType;
  path: string;
  target?: string;
}

export interface RegistryItem {
  name: string;
  type: RegistryType;
  title: string;
  description: string;
  files: RegistryFile[];
  dependencies?: string[];
  registryDependencies?: string[];
}

export interface Registry {
  $schema: string;
  name: string;
  homepage: string;
  items: RegistryItem[];
}

/**
 * Internal Scanner Types
 */

export type ScannedItemKind = 'component' | 'block' | 'hook' | 'lib' | 'file';

export interface ScannedItem {
  /** Name used as the registry item name (e.g., "button", "use-mobile") */
  name: string;
  /** What kind of item this is */
  kind: ScannedItemKind;
  /** All files belonging to this item (index.tsx, *.model.ts, *.d.ts) */
  files: string[];
  /** The base directory where this item lives (relative to project root) */
  baseDir: string;
  /** For blocks: the target path pattern */
  targetPrefix?: string;
}

/**
 * Parser and Analysis Types
 */

export interface ParsedImport {
  /** The raw import specifier, e.g. "@/components/button" or "lucide-react" */
  specifier: string;
  /** Whether this is an internal alias import (@/) */
  isInternal: boolean;
}

export interface AnalyzedDependencies {
  /** npm package dependencies (e.g., ["@radix-ui/react-slot"]) */
  dependencies: string[];
  /** Internal registry dependencies (e.g., ["@sentri-ui/button"]) */
  registryDependencies: string[];
}
