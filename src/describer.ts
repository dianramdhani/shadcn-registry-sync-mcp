import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { ScannedItem } from './types.js';

/**
 * Source Code Analysis
 * Reads source files and generates meaningful descriptions by analyzing:
 * - JSDoc/block comments
 * - Exported symbols (functions, classes, interfaces, types)
 * - Import patterns (Radix, Tanstack, etc.)
 * - Naming conventions (dialog-, drawer-, chart-, table-, etc.)
 */

// --- File Content Reader ---

function readSourceContent(filePaths: string[], projectRoot: string): string {
  const contents: string[] = [];
  for (const filePath of filePaths) {
    try {
      contents.push(readFileSync(join(projectRoot, filePath), 'utf-8'));
    } catch {
      // skip unreadable files
    }
  }
  return contents.join('\n');
}

// --- JSDoc / Block Comment Extraction ---

/**
 * Extract the first JSDoc or block comment from source code.
 * Finds the JSDoc comment attached to the main exported function/class.
 * Falls back to null if no suitable comment is found.
 */
function extractLeadingComment(content: string): string | null {
  // Look for JSDoc directly preceding an export function/class declaration
  const exportJsdocRegex =
    /\/\*\*\s*([\s\S]*?)\s*\*\/\s*\n\s*export\s+(?:default\s+)?(?:function|class)\s/g;

  let match: RegExpExecArray | null;
  while ((match = exportJsdocRegex.exec(content)) !== null) {
    const raw = match[1];
    const cleaned = raw
      .split('\n')
      .map((line) => line.replace(/^\s*\*\s?/, '').trim())
      .filter((line) => !line.startsWith('@') && !line.startsWith('*'))
      .join(' ')
      .trim();
    if (cleaned.length > 25 && cleaned.includes(' ') && !/^[a-zA-Z]+$/.test(cleaned)) {
      return cleaned;
    }
  }

  return null;
}

// --- Export Symbol Extraction ---

interface ExportedSymbol {
  kind: 'function' | 'class' | 'interface' | 'type' | 'const';
  name: string;
}

function extractExports(content: string): ExportedSymbol[] {
  const symbols: ExportedSymbol[] = [];
  const seen = new Set<string>();

  const patterns: Array<{
    kind: ExportedSymbol['kind'];
    regex: RegExp;
  }> = [
    {
      kind: 'function',
      regex: /export\s+(?:default\s+)?function\s+([A-Z][a-zA-Z0-9]*)/g,
    },
    {
      kind: 'class',
      regex: /export\s+(?:default\s+)?class\s+([A-Z][a-zA-Z0-9]*)/g,
    },
    {
      kind: 'interface',
      regex: /export\s+(?:default\s+)?interface\s+([A-Z][a-zA-Z0-9]*)/g,
    },
    {
      kind: 'type',
      regex: /export\s+(?:default\s+)?type\s+([A-Z][a-zA-Z0-9]*)/g,
    },
    {
      kind: 'const',
      regex: /export\s+const\s+([a-zA-Z][a-zA-Z0-9]*)/g,
    },
  ];

  for (const { kind, regex } of patterns) {
    let match: RegExpExecArray | null;
    while ((match = regex.exec(content)) !== null) {
      if (!seen.has(match[1])) {
        seen.add(match[1]);
        symbols.push({ kind, name: match[1] });
      }
    }
  }

  // Also catch exported hooks: export function useFoo
  const hookRegex = /export\s+(?:default\s+)?function\s+(use[A-Z][a-zA-Z0-9]*)/g;
  let hookMatch: RegExpExecArray | null;
  while ((hookMatch = hookRegex.exec(content)) !== null) {
    if (!seen.has(hookMatch[1])) {
      seen.add(hookMatch[1]);
      symbols.push({ kind: 'function', name: hookMatch[1] });
    }
  }

  return symbols;
}

// --- Import Pattern Detection ---

function extractImportSources(content: string): string[] {
  const sources: string[] = [];
  const importRegex = /from\s+['"]([^'"]+)['"]/g;
  let match: RegExpExecArray | null;
  while ((match = importRegex.exec(content)) !== null) {
    sources.push(match[1]);
  }
  return sources;
}

// --- Pattern-based Description Enrichment ---

function nameToSubject(name: string, prefix = '', suffix = ''): string {
  let subject = name;
  if (prefix && subject.startsWith(prefix)) {
    subject = subject.slice(prefix.length);
  }
  if (suffix && subject.endsWith(suffix)) {
    subject = subject.slice(0, -suffix.length);
  }
  return subject.split('-').join(' ');
}

function detectNamePattern(name: string): string | null {
  // Dialog patterns
  if (name.startsWith('dialog-delete-'))
    return `Confirmation dialog for deleting ${nameToSubject(name, 'dialog-delete-')}`;
  if (name.startsWith('dialog-bulk-delete-'))
    return `Bulk delete confirmation dialog for ${nameToSubject(name, 'dialog-bulk-delete-')}`;
  if (name.startsWith('dialog-bulk-update-'))
    return `Bulk update dialog for ${nameToSubject(name, 'dialog-bulk-update-')}`;
  if (name.startsWith('dialog-connect-'))
    return `Connection dialog for ${nameToSubject(name, 'dialog-connect-')}`;
  if (name.startsWith('dialog-select-'))
    return `Selection dialog for ${nameToSubject(name, 'dialog-select-')}`;
  if (name.startsWith('dialog-')) return `Dialog for ${nameToSubject(name, 'dialog-')}`;

  // Drawer patterns
  if (name.startsWith('drawer-configure-'))
    return `Configuration drawer for ${nameToSubject(name, 'drawer-configure-')}`;
  if (name.startsWith('drawer-')) return `Side drawer panel for ${nameToSubject(name, 'drawer-')}`;

  // Chart patterns
  if (name.startsWith('chart-donut-')) {
    const subject = nameToSubject(name, 'chart-donut-');
    return `Donut chart visualization — ${subject}`;
  }
  if (name.startsWith('chart-trend-'))
    return `Trend line chart visualization for ${nameToSubject(name, 'chart-trend-')}`;
  if (name.startsWith('chart-')) return `Chart visualization for ${nameToSubject(name, 'chart-')}`;

  // Table patterns
  if (name.startsWith('table-'))
    return `Data table for displaying ${nameToSubject(name, 'table-')}`;

  // Card patterns
  if (name.startsWith('card-info-'))
    return `Information card displaying ${nameToSubject(name, 'card-info-')}`;
  if (name.startsWith('card-')) return `Summary card for ${nameToSubject(name, 'card-')}`;

  // Form page patterns
  if (name.startsWith('form-') && name.endsWith('-page-layout'))
    return `Form page layout for managing ${nameToSubject(name.replace(/-page-layout$/, ''), 'form-')}`;

  // Page layout patterns
  if (name.endsWith('-page-layout'))
    return `Full page layout for the ${nameToSubject(name, '', '-page-layout')} page`;

  // Layout patterns
  if (name.endsWith('-layout'))
    return `Layout wrapper for the ${nameToSubject(name, '', '-layout')} section`;

  // Models
  if (name.endsWith('-models'))
    return `Data models, types, and API service functions for the ${nameToSubject(name, '', '-models')} feature`;

  // View patterns
  if (name.endsWith('-view'))
    return `View component for displaying ${nameToSubject(name, '', '-view')}`;

  // Tabs patterns
  if (name.endsWith('-tabs'))
    return `Tabbed navigation component for ${nameToSubject(name, '', '-tabs')}`;

  return null;
}

// --- Library/Dependency Context ---

const KNOWN_LIBS: Record<string, string> = {
  '@radix-ui/react-avatar': 'Radix UI Avatar primitive',
  '@radix-ui/react-checkbox': 'Radix UI Checkbox primitive',
  '@radix-ui/react-collapsible': 'Radix UI Collapsible primitive',
  '@radix-ui/react-dialog': 'Radix UI Dialog primitive',
  '@radix-ui/react-dropdown-menu': 'Radix UI Dropdown Menu primitive',
  '@radix-ui/react-label': 'Radix UI Label primitive',
  '@radix-ui/react-popover': 'Radix UI Popover primitive',
  '@radix-ui/react-radio-group': 'Radix UI Radio Group primitive',
  '@radix-ui/react-select': 'Radix UI Select primitive',
  '@radix-ui/react-separator': 'Radix UI Separator primitive',
  '@radix-ui/react-slot': 'Radix UI Slot',
  '@tanstack/react-table': 'TanStack Table',
  'react-day-picker': 'React Day Picker',
  cmdk: 'cmdk command menu',
  vaul: 'Vaul drawer',
  'input-otp': 'input-otp library',
  swr: 'SWR data fetching',
  axios: 'Axios HTTP client',
  'date-fns': 'date-fns date utility',
  'class-variance-authority': 'CVA variant management',
  sonner: 'Sonner toast notifications',
  'radix-ui': 'Radix UI primitives',
};

function getLibContext(importSources: string[]): string | null {
  for (const src of importSources) {
    if (KNOWN_LIBS[src]) return KNOWN_LIBS[src];
  }
  return null;
}

// --- Exported Symbol Summarization ---

function summarizeExports(symbols: ExportedSymbol[]): string | null {
  if (symbols.length === 0) return null;

  const funcs = symbols.filter((s) => s.kind === 'function');
  const classes = symbols.filter((s) => s.kind === 'class');
  const ifaces = symbols.filter((s) => s.kind === 'interface');
  const types = symbols.filter((s) => s.kind === 'type');

  const parts: string[] = [];

  if (funcs.length > 0) {
    parts.push(funcs.map((f) => f.name).join(', '));
  }
  if (classes.length > 0) {
    parts.push(classes.map((c) => c.name).join(', '));
  }
  if (ifaces.length > 0 && ifaces.length <= 3) {
    parts.push(ifaces.map((i) => i.name).join(', '));
  }
  if (types.length > 0 && types.length <= 3) {
    parts.push(types.map((t) => t.name).join(', '));
  }

  if (parts.length === 0) return null;
  return parts.join(', ');
}

// --- Main Description Generator ---

/**
 * Generate a rich, contextual description for a registry item.
 * Reads the actual source code to produce a meaningful description.
 */
export function generateSmartDescription(item: ScannedItem, projectRoot: string): string {
  const content = readSourceContent(item.files, projectRoot);
  if (!content) return generateFallbackDescription(item.name, item.kind);

  const jsdoc = extractLeadingComment(content);
  const exports = extractExports(content);
  const importSources = extractImportSources(content);
  const libContext = getLibContext(importSources);
  const patternDesc = detectNamePattern(item.name);

  switch (item.kind) {
    case 'component':
      return describeComponent(item.name, jsdoc, exports, libContext, patternDesc);
    case 'block':
      return describeBlock(item.name, jsdoc, exports, libContext, patternDesc);
    case 'hook':
      return describeHook(item.name, jsdoc, exports, content);
    case 'lib':
      return describeLib(item.name, jsdoc, exports, content);
    case 'file':
      return describeFile(item.name, jsdoc, exports);
    default:
      return generateFallbackDescription(item.name, item.kind);
  }
}

// --- Kind-specific Describers ---

function describeComponent(
  name: string,
  jsdoc: string | null,
  exports: ExportedSymbol[],
  libContext: string | null,
  patternDesc: string | null
): string {
  if (jsdoc) return jsdoc;

  const exportSummary = summarizeExports(exports);
  const parts: string[] = [];

  if (patternDesc) {
    parts.push(patternDesc);
  } else {
    const title = toTitleCase(name);
    parts.push(`A reusable ${title} component`);
  }

  if (libContext && !libContext.includes('Slot') && !libContext.includes('CVA')) {
    parts.push(`built on ${libContext}`);
  }

  if (exportSummary && !parts[0].includes(exportSummary)) {
    const exportList = `Exports: ${exportSummary}`;
    if (exportList.length < 80) {
      parts.push(exportList);
    }
  }

  return joinDescription(parts);
}

function describeBlock(
  name: string,
  jsdoc: string | null,
  exports: ExportedSymbol[],
  libContext: string | null,
  patternDesc: string | null
): string {
  if (jsdoc) return jsdoc;

  const parts: string[] = [];

  if (patternDesc) {
    parts.push(patternDesc);
  } else {
    const title = toTitleCase(name);
    parts.push(`${title} block component`);
  }

  if (libContext && !libContext.includes('Slot') && !libContext.includes('CVA')) {
    parts.push(`built on ${libContext}`);
  }

  const funcs = exports.filter((s) => s.kind === 'function');
  if (funcs.length > 0 && funcs.length <= 3) {
    const names = funcs.map((f) => f.name).join(', ');
    if (!parts[0].includes(names)) {
      parts.push(`Exports: ${names}`);
    }
  }

  return joinDescription(parts);
}

function describeHook(
  name: string,
  jsdoc: string | null,
  exports: ExportedSymbol[],
  content: string
): string {
  if (jsdoc) return jsdoc;

  const hookName = toCamelCase(name);
  const parts: string[] = [];

  // Analyze the hook purpose from content patterns
  if (content.includes('matchMedia') || content.includes('MOBILE_BREAKPOINT')) {
    parts.push(
      'React hook for detecting mobile viewport. Returns a boolean indicating whether the current screen width is below the mobile breakpoint'
    );
  } else if (content.includes('useSWR') || name.includes('swr')) {
    parts.push(
      'React hook wrapping SWR for data fetching with built-in error toast notifications and loading state management'
    );
    if (content.includes('useSWRMutation') || content.includes('Mutation')) {
      parts[0] +=
        '. Includes useSWRMutation wrapper with cache invalidation and success/error toasts';
    }
  } else if (content.includes('useReactTable') || name.includes('datatable')) {
    parts.push(
      'React hook for managing data table state including sorting, filtering, pagination, and column visibility using TanStack Table'
    );
  } else if (content.includes('debounce') || name.includes('debounced')) {
    parts.push(
      'React hook that returns a debounced version of a value, delaying updates until after a specified timeout'
    );
  } else if (content.includes('theme') || name.includes('theme')) {
    parts.push(
      'React hook for managing application theme (light/dark mode) with localStorage persistence'
    );
  } else {
    const purpose = name.replace(/^use-/, '').split('-').join(' ');
    parts.push(`React hook for managing ${purpose} state and logic`);
  }

  // Add exported hook names
  const funcExports = exports.filter((s) => s.kind === 'function');
  if (funcExports.length > 1) {
    const names = funcExports.map((f) => f.name).join(', ');
    parts.push(`Exports: ${names}`);
  } else if (funcExports.length === 1 && funcExports[0].name !== hookName) {
    parts.push(`Exported as ${funcExports[0].name}`);
  }

  return joinDescription(parts);
}

function describeLib(
  name: string,
  jsdoc: string | null,
  exports: ExportedSymbol[],
  content: string
): string {
  if (jsdoc) return jsdoc;

  const parts: string[] = [];

  if (name === 'utils' || name === 'util') {
    parts.push(
      'General utility functions including className merging (cn) and common helper methods'
    );
    if (content.includes('date-fns') || content.includes('format')) {
      parts[0] += ' with date formatting support';
    }
  } else if (name === 'axios') {
    parts.push(
      'Configured Axios HTTP client instance with interceptors for authentication token injection, response transformation, and error handling'
    );
  } else if (name === 'storage') {
    parts.push(
      'Type-safe localStorage wrapper (AppStorage) for managing persistent application data like auth tokens, user preferences, and cache'
    );
  } else if (name === 'adapter') {
    parts.push(
      'Generic data adapter class for transforming between API DTOs and domain models. Supports single item, list, and paginated response transformations'
    );
  } else if (name === 'action-adapter') {
    parts.push(
      'Generic action handler adapter for permission-based action execution. Provides a unified interface for checking permissions (can) and executing actions (handler) on records'
    );
  } else {
    const title = toTitleCase(name);
    const classExports = exports.filter((s) => s.kind === 'class');
    const funcExports = exports.filter((s) => s.kind === 'function');

    if (classExports.length > 0) {
      parts.push(`${title} utility class providing ${classExports.map((c) => c.name).join(', ')}`);
    } else if (funcExports.length > 0) {
      parts.push(`${title} utility library exporting ${funcExports.map((f) => f.name).join(', ')}`);
    } else {
      parts.push(`${title} utility library`);
    }
  }

  // Add export summary for generic cases
  const exportSummary = summarizeExports(exports);
  if (exportSummary && parts[0].length < 120 && !parts[0].includes('Exports:')) {
    const exportLine = `Exports: ${exportSummary}`;
    if (exportLine.length < 100) {
      parts.push(exportLine);
    }
  }

  return joinDescription(parts);
}

function describeFile(name: string, jsdoc: string | null, exports: ExportedSymbol[]): string {
  if (jsdoc) return jsdoc;

  const title = toTitleCase(name);
  const types = exports.filter((s) => s.kind === 'interface' || s.kind === 'type');

  if (types.length > 0 && types.length <= 5) {
    const names = types.map((t) => t.name).join(', ');
    return `TypeScript type declarations for ${title}. Defines: ${names}`;
  }

  return `TypeScript type declarations and module augmentation for ${title}`;
}

// --- Fallback + Helpers ---

function generateFallbackDescription(name: string, kind: ScannedItem['kind']): string {
  const title = toTitleCase(name);
  switch (kind) {
    case 'component':
      return `A reusable ${title} UI component`;
    case 'block':
      return `${title} block component`;
    case 'hook':
      return `React hook for ${name.replace(/^use-/, '').split('-').join(' ')}`;
    case 'lib':
      return `${title} utility library`;
    case 'file':
      return `TypeScript type declarations for ${title}`;
    default:
      return title;
  }
}

function toTitleCase(name: string): string {
  return name
    .split('-')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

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

function joinDescription(parts: string[]): string {
  if (parts.length === 0) return '';
  if (parts.length === 1) return parts[0];

  let result = parts[0];
  if (!result.endsWith('.')) result += '.';

  for (let i = 1; i < parts.length; i++) {
    result += ' ' + parts[i];
    if (!parts[i].endsWith('.')) result += '.';
  }

  return result;
}
