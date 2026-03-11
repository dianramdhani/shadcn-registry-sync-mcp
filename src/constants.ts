/**
 * Registry Manifest Metadata
 */

export const REGISTRY_SCHEMA = 'https://ui.shadcn.com/schema/registry.json';
export const REGISTRY_NAME = 'shadcn-ui';
export const REGISTRY_HOMEPAGE = 'https://ui.shadcn.com';
export const REGISTRY_PREFIX = '@shadcn-ui/';

/**
 * Path Configurations
 */

export const COMPONENT_DIRS = ['src/components'];
export const FEATURE_DIR = 'src/features';
export const HOOKS_DIR = 'src/hooks';
export const LIB_DIR = 'src/lib';
export const TYPES_DIR = 'src/types';

/**
 * Filtering and Skip Rules
 */

/** Directories within src/lib to skip */
export const LIB_SKIP_DIRS = ['storybook'];

/** File patterns to skip */
export const SKIP_FILE_PATTERNS = [/\.stories\.tsx?$/, /\.test\.tsx?$/, /\.spec\.tsx?$/];

/** Import specifiers that are framework/utility deps — not tracked */
export const FRAMEWORK_DEPS = new Set([
  'react',
  'react-dom',
  'react/jsx-runtime',
  'react/jsx-dev-runtime',
  'react-router',
  'react-router-dom',
]);

/** Internal utility imports to skip (not registry deps) */
export const INTERNAL_SKIP_IMPORTS = new Set<string>([]);

/** npm packages that are implicit / always available — not tracked */
export const IMPLICIT_DEPS = new Set(['clsx', 'tailwind-merge', 'tailwindcss']);

/**
 * Import and Path Resolvers
 */

export const ALIAS_PREFIX = '@/';
export const ALIAS_SRC = 'src/';

/**
 * Project Structure Mappings
 */

/**
 * Maps internal alias import paths to registry item names.
 * e.g., "@/components/button" → "button"
 *       "@/hooks/use-mobile"  → "use-mobile"
 */
export const INTERNAL_PATH_PREFIXES: { prefix: string; strip: boolean }[] = [
  { prefix: 'components/', strip: true },
  { prefix: 'hooks/', strip: true },
  { prefix: 'lib/', strip: true },
  { prefix: 'types/', strip: true },
  { prefix: 'features/', strip: false }, // handled specially
];
