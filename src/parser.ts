import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { ALIAS_PREFIX, FRAMEWORK_DEPS, IMPLICIT_DEPS, INTERNAL_SKIP_IMPORTS } from './constants.js';
import type { AnalyzedDependencies, ParsedImport } from './types.js';

/**
 * Import Extraction
 * Logic for detecting and parsing Import statements.
 */

/**
 * Extract all import specifiers from a TypeScript/TSX file.
 * Handles:
 *   import X from 'specifier'
 *   import { X } from 'specifier'
 *   import type { X } from 'specifier'
 *   import 'specifier'
 */
const IMPORT_REGEX = /import\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"]/g;

export function extractImports(fileContent: string): ParsedImport[] {
  const imports: ParsedImport[] = [];
  const seen = new Set<string>();

  let match: RegExpExecArray | null;
  while ((match = IMPORT_REGEX.exec(fileContent)) !== null) {
    const specifier = match[1];
    if (seen.has(specifier)) continue;
    seen.add(specifier);

    imports.push({
      specifier,
      isInternal: specifier.startsWith(ALIAS_PREFIX),
    });
  }

  return imports;
}

/**
 * Dependency Classification
 * Logic for mapping imports to registry sources or NPM packages.
 */

/**
 * Resolve an internal import (@/...) to a registry item name.
 * e.g., "@/components/button" → "button"
 *       "@/hooks/use-mobile"  → "use-mobile"
 *       "@/lib/utils"         → null (skipped)
 */
function resolveInternalImport(specifier: string, projectRoot: string): string | null {
  // Check skip list
  if (INTERNAL_SKIP_IMPORTS.has(specifier)) return null;

  // Strip the alias prefix: "@/components/button" → "components/button"
  const path = specifier.slice(ALIAS_PREFIX.length);

  // Map known prefixes
  if (path.startsWith('components/')) {
    const parts = path.slice('components/'.length).split('/');
    return parts[0];
  }

  if (path.startsWith('hooks/')) {
    const parts = path.slice('hooks/'.length).split('/');
    return parts[0];
  }

  if (path.startsWith('lib/')) {
    const parts = path.slice('lib/'.length).split('/');
    return parts[0];
  }

  if (path.startsWith('types/')) {
    const parts = path.slice('types/'.length).split('/');
    return parts[0];
  }

  // Features - e.g., "@/features/auth/components/dialog-otp" → "dialog-otp"
  // Features - e.g., "@/features/report/models" → "report-models"
  if (path.startsWith('features/')) {
    const parts = path.slice('features/'.length).split('/');
    if (parts.length >= 2) {
      const domain = parts[0];
      const type = parts[1];

      if (type === 'layouts' || type === 'components') {
        // Nested path handles e.g., features/report/components/shared/chart-trend-double-line
        // We need to decide which part is the registry item name.
        // Heuristic: Anything under features/[domain]/components is an item if it contains an index file.
        // Or we just find the direct child of components/ OR if it's shared/, the child after shared.
        // However, some have deep nesting like report/components/device-availability/card-info-device-availability

        // Let's use FS access to find the nearest directory containing an index file
        const currentPath = join('src/features', domain, type);
        const subPaths = parts.slice(2);

        // Go through the subPaths and find the deepest directory that HAS an index file.
        // But for shadcn registry, it's usually the directory ITSELF.
        // If imp.specifier is "@/features/auth/components/dialog-connect-telegram/otp-illustration"
        // we want to return "dialog-connect-telegram".

        let foundItem: string | null = null;
        let builtPath = currentPath;

        for (const part of subPaths) {
          builtPath = join(builtPath, part);
          const indexPath = join(projectRoot, builtPath, 'index.tsx');
          const indexPath2 = join(projectRoot, builtPath, 'index.ts');
          if (existsSync(indexPath) || existsSync(indexPath2)) {
            foundItem = part;
          }
        }

        if (foundItem) return foundItem;

        // Fallback to the last part if no index file found (might be a direct file import)
        return parts[parts.length - 1];
      }
      if (type === 'models') {
        return `${domain}-models`;
      }
    }
  }

  return null;
}

/**
 * Check if an npm package should be tracked as a dependency.
 */
function shouldTrackNpmDep(specifier: string): boolean {
  // Skip framework deps
  if (FRAMEWORK_DEPS.has(specifier)) return false;

  // Skip implicit deps
  if (IMPLICIT_DEPS.has(specifier)) return false;

  // Skip relative imports (handled separately)
  if (specifier.startsWith('.')) return false;

  // Skip Node.js built-ins
  if (specifier.startsWith('node:')) return false;

  return true;
}

/**
 * Get the npm package name from a specifier.
 * Handles scoped packages: "@radix-ui/react-avatar" → "@radix-ui/react-avatar"
 * Regular packages: "lucide-react" → "lucide-react"
 * Deep imports: "react-day-picker/something" → "react-day-picker"
 */
function getNpmPackageName(specifier: string): string {
  if (specifier.startsWith('@')) {
    // Scoped package: take first two parts
    const parts = specifier.split('/');
    return parts.slice(0, 2).join('/');
  }
  // Regular package: take first part
  return specifier.split('/')[0];
}

/**
 * Dependency Analysis
 */

/**
 * Analyze all files of a scanned item and return classified dependencies.
 */
export function analyzeDependencies(
  filePaths: string[],
  projectRoot: string,
  ownName: string,
  registryName: string
): AnalyzedDependencies {
  const deps = new Set<string>();
  const registryDeps = new Set<string>();
  const prefix = `@${registryName}/`;

  for (const filePath of filePaths) {
    const fullPath = join(projectRoot, filePath);
    let content: string;
    try {
      content = readFileSync(fullPath, 'utf-8');
    } catch {
      continue;
    }

    const imports = extractImports(content);

    for (const imp of imports) {
      if (imp.isInternal) {
        const itemShortName = resolveInternalImport(imp.specifier, projectRoot);
        if (itemShortName && itemShortName !== ownName) {
          registryDeps.add(`${prefix}${itemShortName}`);
        }
      } else if (imp.specifier.startsWith('.')) {
        // Handle relative imports by resolving them to alias paths
        const currentDir = dirname(filePath);
        const resolvedPath = join(currentDir, imp.specifier);

        // Convert "src/..." to "@/..."
        let aliasPath = resolvedPath;
        if (resolvedPath.startsWith('src/')) {
          aliasPath = ALIAS_PREFIX + resolvedPath.slice('src/'.length);
        }

        const itemShortName = resolveInternalImport(aliasPath, projectRoot);
        if (itemShortName && itemShortName !== ownName) {
          registryDeps.add(`${prefix}${itemShortName}`);
        }
      } else {
        const pkgName = getNpmPackageName(imp.specifier);
        if (shouldTrackNpmDep(pkgName)) {
          deps.add(pkgName);
        }
      }
    }
  }

  // Handle implicit registry dependencies based on NPM usage
  // e.g., uses @tanstack/react-table -> depends on @registry-name/tanstack-table (the types)
  if (deps.has('@tanstack/react-table') && ownName !== 'tanstack-table') {
    registryDeps.add(`${prefix}tanstack-table`);
  }

  return {
    dependencies: [...deps].sort(),
    registryDependencies: [...registryDeps].sort(),
  };
}
