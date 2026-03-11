import { existsSync, readdirSync, statSync } from 'node:fs';
import { basename, extname, join, relative } from 'node:path';

import {
  COMPONENT_DIRS,
  FEATURE_DIR,
  HOOKS_DIR,
  LIB_DIR,
  LIB_SKIP_DIRS,
  SKIP_FILE_PATTERNS,
  TYPES_DIR,
} from './constants.js';
import type { ScannedItem } from './types.js';

/**
 * Helper Utilities
 * Internal file system and pattern checking helpers.
 */

function isDir(p: string): boolean {
  try {
    return statSync(p).isDirectory();
  } catch {
    return false;
  }
}

function shouldSkipFile(filename: string): boolean {
  return SKIP_FILE_PATTERNS.some((pat) => pat.test(filename));
}

/**
 * Get relevant files in a directory:
 * - index.tsx (main file)
 * - *.model.ts (model files)
 * - *.d.ts (type declaration files)
 * Skips stories, tests, specs.
 */
function getRelevantFiles(dirPath: string, projectRoot: string): string[] {
  if (!existsSync(dirPath)) return [];

  const entries = readdirSync(dirPath);
  const files: string[] = [];

  for (const entry of entries) {
    const fullPath = join(dirPath, entry);
    if (!statSync(fullPath).isFile()) continue;
    if (shouldSkipFile(entry)) continue;

    // Include all TS/TSX files
    const ext = extname(entry);
    if (ext === '.ts' || ext === '.tsx') {
      files.push(relative(projectRoot, fullPath));
    }
  }

  return files;
}

/**
 * Component Scanner
 * Scans directories defined in COMPONENT_DIRS for registry items.
 */

function scanComponents(projectRoot: string): ScannedItem[] {
  const items: ScannedItem[] = [];

  for (const dir of COMPONENT_DIRS) {
    const fullDir = join(projectRoot, dir);
    if (!existsSync(fullDir)) continue;

    const entries = readdirSync(fullDir);
    for (const entry of entries) {
      const entryPath = join(fullDir, entry);
      if (!isDir(entryPath)) continue;

      const files = getRelevantFiles(entryPath, projectRoot);
      if (files.length === 0) continue;

      items.push({
        name: entry,
        kind: 'component',
        files,
        baseDir: join(dir, entry),
      });
    }
  }

  return items;
}

/**
 * Recursive Discovery
 * Utilities to find deeply nested component directories.
 */

/**
 * Recursively find all directories that contain an index.tsx or index.ts file.
 * This handles nested component grouping like:
 *   report/components/device-availability/card-info-device-availability/index.tsx
 */
function findComponentDirsRecursive(dir: string): string[] {
  const results: string[] = [];
  if (!existsSync(dir)) return results;

  const entries = readdirSync(dir);

  // Check if this directory itself contains an index file
  const hasIndex = entries.some(
    (e) => (e === 'index.tsx' || e === 'index.ts') && statSync(join(dir, e)).isFile()
  );

  if (hasIndex) {
    results.push(dir);
  }

  // Recurse into subdirectories
  for (const entry of entries) {
    const entryPath = join(dir, entry);
    if (isDir(entryPath)) {
      results.push(...findComponentDirsRecursive(entryPath));
    }
  }

  return results;
}

/**
 * Feature Scanner
 * Handles complex feature-based modules (layouts, components, models).
 */

function scanFeatures(projectRoot: string): ScannedItem[] {
  const items: ScannedItem[] = [];
  const featuresDir = join(projectRoot, FEATURE_DIR);
  if (!existsSync(featuresDir)) return items;

  const domains = readdirSync(featuresDir).filter((d) => isDir(join(featuresDir, d)));

  for (const domain of domains) {
    const domainDir = join(featuresDir, domain);

    // Scan layouts → blocks
    const layoutsDir = join(domainDir, 'layouts');
    if (existsSync(layoutsDir) && isDir(layoutsDir)) {
      const layouts = readdirSync(layoutsDir).filter((d) => isDir(join(layoutsDir, d)));
      for (const layout of layouts) {
        const layoutPath = join(layoutsDir, layout);
        const files = getRelevantFiles(layoutPath, projectRoot);
        if (files.length === 0) continue;

        const layoutRelPath = relative(projectRoot, layoutPath);
        items.push({
          name: layout,
          kind: 'block',
          files,
          baseDir: layoutRelPath,
          targetPrefix: layoutRelPath,
        });
      }
    }

    // Scan feature components → blocks
    const componentsDir = join(domainDir, 'components');
    if (existsSync(componentsDir) && isDir(componentsDir)) {
      const featureComponents = findComponentDirsRecursive(componentsDir);
      for (const compPath of featureComponents) {
        const compName = basename(compPath);
        const files = getRelevantFiles(compPath, projectRoot);
        if (files.length === 0) continue;

        const relCompPath = relative(projectRoot, compPath);
        items.push({
          name: compName,
          kind: 'block',
          files,
          baseDir: relCompPath,
          targetPrefix: relCompPath,
        });
      }
    }

    // Scan feature models → blocks
    const modelsDir = join(domainDir, 'models');
    if (existsSync(modelsDir) && isDir(modelsDir)) {
      const files = getRelevantFiles(modelsDir, projectRoot);
      if (files.length > 0) {
        const relModelsPath = relative(projectRoot, modelsDir);
        items.push({
          name: `${domain}-models`,
          kind: 'block',
          files,
          baseDir: relModelsPath,
          targetPrefix: relModelsPath,
        });
      }
    }
  }

  return items;
}

/**
 * Hooks Scanner
 */

function scanHooks(projectRoot: string): ScannedItem[] {
  const items: ScannedItem[] = [];
  const hooksDir = join(projectRoot, HOOKS_DIR);
  if (!existsSync(hooksDir)) return items;

  const entries = readdirSync(hooksDir);
  for (const entry of entries) {
    const fullPath = join(hooksDir, entry);
    if (!statSync(fullPath).isFile()) continue;
    if (shouldSkipFile(entry)) continue;

    const ext = extname(entry);
    if (ext !== '.ts' && ext !== '.tsx') continue;

    const name = basename(entry, ext);
    const relPath = relative(projectRoot, fullPath);

    items.push({
      name,
      kind: 'hook',
      files: [relPath],
      baseDir: HOOKS_DIR,
    });
  }

  return items;
}

/**
 * Utility Library Scanner
 */

function scanLib(projectRoot: string): ScannedItem[] {
  const items: ScannedItem[] = [];
  const libDir = join(projectRoot, LIB_DIR);
  if (!existsSync(libDir)) return items;

  const entries = readdirSync(libDir);
  for (const entry of entries) {
    const fullPath = join(libDir, entry);

    // Skip directories in the skip list
    if (isDir(fullPath)) {
      if (LIB_SKIP_DIRS.includes(entry)) continue;
      // Don't recurse into subdirs for now
      continue;
    }

    if (shouldSkipFile(entry)) continue;

    const ext = extname(entry);
    if (ext !== '.ts' && ext !== '.tsx') continue;

    const name = basename(entry, ext);
    const relPath = relative(projectRoot, fullPath);

    items.push({
      name,
      kind: 'lib',
      files: [relPath],
      baseDir: LIB_DIR,
    });
  }

  return items;
}

/**
 * Type Definitions Scanner
 */

function scanTypes(projectRoot: string): ScannedItem[] {
  const items: ScannedItem[] = [];
  const typesDir = join(projectRoot, TYPES_DIR);
  if (!existsSync(typesDir)) return items;

  const entries = readdirSync(typesDir);
  for (const entry of entries) {
    const fullPath = join(typesDir, entry);
    if (!statSync(fullPath).isFile()) continue;
    if (!entry.endsWith('.d.ts')) continue;

    // e.g., "tanstack-table.d.ts" → name "tanstack-table"
    const name = entry.replace(/\.d\.ts$/, '');
    const relPath = relative(projectRoot, fullPath);

    items.push({
      name,
      kind: 'file',
      files: [relPath],
      baseDir: TYPES_DIR,
    });
  }

  return items;
}

/**
 * Main Orchestrator
 * entry point for scanning the entire project.
 */

export function scanProject(projectRoot: string): ScannedItem[] {
  const items: ScannedItem[] = [
    ...scanComponents(projectRoot),
    ...scanFeatures(projectRoot),
    ...scanHooks(projectRoot),
    ...scanLib(projectRoot),
    ...scanTypes(projectRoot),
  ];

  return items;
}
