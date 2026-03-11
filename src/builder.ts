import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { REGISTRY_HOMEPAGE, REGISTRY_NAME, REGISTRY_SCHEMA } from './constants.js';
import { generateSmartDescription } from './describer.js';
import { analyzeDependencies } from './parser.js';
import type { Registry, RegistryFile, RegistryItem, RegistryType, ScannedItem } from './types.js';

/**
 * Metadata Generation
 * Utilities for cleaning and formatting titles and descriptions.
 */

/**
 * Convert kebab-case to Title Case.
 * "data-table-serverside" → "Data Table Serverside"
 */
function toTitleCase(name: string): string {
  return name
    .split('-')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

/**
 * Convert kebab-case hook name to camelCase.
 * "use-debounced-state" → "useDebouncedState"
 */
function toCamelCase(name: string): string {
  const parts = name.split('-');
  return (
    parts[0] +
    parts
      .slice(1)
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join('')
  );
}

/**
 * Generate title based on item kind and name.
 */
function generateTitle(name: string, kind: ScannedItem['kind']): string {
  if (kind === 'hook') {
    return toCamelCase(name);
  }
  return toTitleCase(name);
}

// Description generation is now handled by describer.ts
// which analyzes actual source code for rich, contextual descriptions.

/**
 * Registry Mappings
 */

function kindToRegistryType(kind: ScannedItem['kind']): RegistryType {
  switch (kind) {
    case 'component':
      return 'registry:component';
    case 'block':
      return 'registry:block';
    case 'hook':
      return 'registry:hook';
    case 'lib':
      return 'registry:lib';
    case 'file':
      return 'registry:file';
  }
}

/**
 * Item Construction logic
 */

function buildRegistryFiles(item: ScannedItem, registryType: RegistryType): RegistryFile[] {
  return item.files.map((filePath) => {
    const file: RegistryFile = {
      type: registryType,
      path: filePath,
    };

    // If a targetPrefix is provided, we use it to calculate the destination target path.
    // For blocks and feature items, we want to maintain the folder structure.
    if (item.targetPrefix) {
      // If the file path is e.g. "src/features/auth/layouts/login-page-layout/index.tsx"
      // and baseDir is "src/features/auth/layouts/login-page-layout",
      // the relative part within the item is "index.tsx".
      const relativePathInItem = filePath.startsWith(item.baseDir)
        ? filePath.slice(item.baseDir.length).replace(/^\//, '')
        : (filePath.split('/').pop() ?? filePath);

      file.target = `${item.targetPrefix}/${relativePathInItem}`;
    } else if (item.kind === 'file') {
      // Files (type definitions) always require a target
      file.target = filePath;
    }

    return file;
  });
}

/**
 * Build a single registry item from a scanned item.
 */
function buildRegistryItem(
  item: ScannedItem,
  projectRoot: string,
  registryName: string
): RegistryItem {
  const registryType = kindToRegistryType(item.kind);
  const title = generateTitle(item.name, item.kind);
  const description = generateSmartDescription(item, projectRoot);
  const files = buildRegistryFiles(item, registryType);

  // Analyze dependencies from file imports
  const { dependencies, registryDependencies } = analyzeDependencies(
    item.files,
    projectRoot,
    item.name,
    registryName
  );

  const registryItem: RegistryItem = {
    name: item.name,
    type: registryType, // This will be registry:block for feature items
    title,
    description,
    files,
  };

  // Only include non-empty arrays
  if (dependencies.length > 0) {
    registryItem.dependencies = dependencies;
  }
  if (registryDependencies.length > 0) {
    registryItem.registryDependencies = registryDependencies;
  }

  return registryItem;
}

/**
 * Sorting logic for final output
 */

const TYPE_ORDER: Record<string, number> = {
  'registry:lib': 0,
  'registry:file': 1,
  'registry:hook': 2,
  'registry:component': 3,
  'registry:block': 4,
};

function sortItems(items: RegistryItem[]): RegistryItem[] {
  return items.sort((a, b) => {
    const typeA = TYPE_ORDER[a.type] ?? 99;
    const typeB = TYPE_ORDER[b.type] ?? 99;
    if (typeA !== typeB) return typeA - typeB;
    return a.name.localeCompare(b.name);
  });
}

/**
 * Registry Assembly
 */

export function buildRegistry(scannedItems: ScannedItem[], projectRoot: string): Registry {
  let name = REGISTRY_NAME;
  let homepage = REGISTRY_HOMEPAGE;

  // Preserve existing metadata if registry.json exists
  const existingPath = join(projectRoot, 'registry.json');
  if (existsSync(existingPath)) {
    try {
      const content = readFileSync(existingPath, 'utf-8');
      const existing = JSON.parse(content) as Partial<Registry>;
      if (existing.name) name = existing.name;
      if (existing.homepage) homepage = existing.homepage;
    } catch (err) {
      console.error(
        `[builder] Warning: Could not parse existing registry.json: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }

  const items = scannedItems.map((item) => buildRegistryItem(item, projectRoot, name));

  return {
    $schema: REGISTRY_SCHEMA,
    name,
    homepage,
    items: sortItems(items),
  };
}
