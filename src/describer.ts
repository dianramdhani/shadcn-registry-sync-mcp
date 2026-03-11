import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { ScannedItem } from './types.js';

/**
 * AI-Enhanced Description Generator
 * Analyzes source code to generate "premium-feel" descriptions.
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
 * Extracts a professional summary from JSDoc.
 * Filters out noise, technical boilerplate, and code snippets.
 */
function extractConciseSummary(content: string, itemName: string): string | null {
  const jsdocRegex =
    /\/\*\*\s*([\s\S]*?)\s*\*\/\s*\n\s*(?:export\s+(?:default\s+)?(?:function|class|const|interface|type|async\s+function)\s)/g;

  let match: RegExpExecArray | null;
  while ((match = jsdocRegex.exec(content)) !== null) {
    const raw = match[1];
    const lines = raw.split('\n').map((line) => line.replace(/^\s*\*\s?/, '').trim());

    const summaryLines: string[] = [];
    for (const line of lines) {
      if (
        line.startsWith('@') ||
        line.startsWith('```') ||
        (line === '' && summaryLines.length > 0)
      )
        break;
      if (line !== '') summaryLines.push(line);
    }

    if (summaryLines.length === 0) continue;

    let summary = summaryLines.join(' ').trim();
    summary = summary.replace(/\/\s*export\s+[\s\S]*$/, '').trim();

    // Check if it's just repeating the name
    const normalizedSummary = summary.toLowerCase().replace(/[^a-z0-9]/g, '');
    const normalizedName = itemName.toLowerCase().replace(/[^a-z0-9]/g, '');
    const isJustName =
      normalizedSummary === normalizedName ||
      normalizedSummary === normalizedName.replace(/^use/, '') ||
      normalizedSummary === normalizedName + 'component';

    if (summary.length > 20 && !isJustName && !summary.includes('{')) {
      return summary;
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
    { kind: 'function', regex: /export\s+(?:default\s+)?function\s+([A-Z][a-zA-Z0-9]*)/g },
    { kind: 'class', regex: /export\s+(?:default\s+)?class\s+([A-Z][a-zA-Z0-9]*)/g },
    { kind: 'interface', regex: /export\s+(?:default\s+)?interface\s+([A-Z][a-zA-Z0-9]*)/g },
    { kind: 'type', regex: /export\s+(?:default\s+)?type\s+([A-Z][a-zA-Z0-9]*)/g },
    { kind: 'const', regex: /export\s+const\s+([a-zA-Z][a-zA-Z0-9]*)/g },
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

// --- Import Sources ---

function extractImportSources(content: string): string[] {
  const sources: string[] = [];
  const importRegex = /from\s+['"]([^'"]+)['"]/g;
  let match: RegExpExecArray | null;
  while ((match = importRegex.exec(content)) !== null) {
    sources.push(match[1]);
  }
  return sources;
}

// --- Pattern Detectors ---

function nameToSubject(name: string, prefix = '', suffix = ''): string {
  let subject = name;
  if (prefix && subject.startsWith(prefix)) subject = subject.slice(prefix.length);
  if (suffix && subject.endsWith(suffix)) subject = subject.slice(0, -suffix.length);
  return subject.split('-').join(' ');
}

function detectNamePattern(name: string): string | null {
  if (name.startsWith('dialog-delete-'))
    return `Secure confirmation dialog for deleting ${nameToSubject(name, 'dialog-delete-')}`;
  if (name.startsWith('dialog-bulk-'))
    return `Efficient bulk processing dialog for ${nameToSubject(name, 'dialog-bulk-')}`;
  if (name.startsWith('dialog-'))
    return `Interactive modal dialog for ${nameToSubject(name, 'dialog-')}`;
  if (name.startsWith('drawer-configure-'))
    return `Contextual configuration panel for ${nameToSubject(name, 'drawer-configure-')}`;
  if (name.startsWith('drawer-'))
    return `Side-access drawer panel for ${nameToSubject(name, 'drawer-')}`;
  if (name.startsWith('chart-donut-'))
    return `High-level donut chart visualization for ${nameToSubject(name, 'chart-donut-')}`;
  if (name.startsWith('chart-trend-'))
    return `Dynamic trend analysis visualization for ${nameToSubject(name, 'chart-trend-')}`;
  if (name.startsWith('chart-'))
    return `Data-driven chart visualization for ${nameToSubject(name, 'chart-')}`;
  if (name.startsWith('table-'))
    return `Optimized data table for ${nameToSubject(name, 'table-')} display`;
  if (name.startsWith('card-info-'))
    return `Detailed information card for ${nameToSubject(name, 'card-info-')}`;
  if (name.startsWith('form-') && name.endsWith('-page-layout'))
    return `Comprehensive form layout for managing ${nameToSubject(name.replace(/-page-layout$/, ''), 'form-')}`;
  if (name.endsWith('-page-layout'))
    return `Structured page layout for the ${nameToSubject(name, '', '-page-layout')} viewport`;
  if (name.endsWith('-models'))
    return `Type-safe data models and API service definitions for ${nameToSubject(name, '', '-models')}`;
  return null;
}

const KNOWN_LIBS: Record<string, string> = {
  '@radix-ui/react-avatar': 'Radix UI Avatar',
  '@radix-ui/react-dialog': 'Radix UI Dialog',
  '@tanstack/react-table': 'TanStack Table engine',
  'react-day-picker': 'React Day Picker',
  cmdk: 'Command palette primitive',
  vaul: 'premium drawer primitive',
  axios: 'standardized HTTP client',
  'date-fns': 'date utility suite',
  sonner: 'toast notification system',
};

function getLibContext(importSources: string[]): string | null {
  for (const src of importSources) if (KNOWN_LIBS[src]) return KNOWN_LIBS[src];
  return null;
}

// --- Main Logic ---

export function generateSmartDescription(item: ScannedItem, projectRoot: string): string {
  const content = readSourceContent(item.files, projectRoot);
  if (!content) return generateFallbackDescription(item.name, item.kind);

  const jsdoc = extractConciseSummary(content, item.name);
  const exports = extractExports(content);
  const libContext = getLibContext(extractImportSources(content));
  const patternDesc = detectNamePattern(item.name);

  switch (item.kind) {
    case 'component':
      return describeComponent(item.name, jsdoc, exports, libContext, patternDesc);
    case 'block':
      return describeBlock(item.name, jsdoc, exports, libContext, patternDesc);
    case 'hook':
      return describeHook(item.name, jsdoc, exports, content);
    case 'lib':
      return describeLib(item.name, jsdoc);
    case 'file':
      return `TypeScript type definitions for ${toTitleCase(item.name)}`;
    default:
      return generateFallbackDescription(item.name, item.kind);
  }
}

function describeComponent(
  name: string,
  jsdoc: string | null,
  exports: ExportedSymbol[],
  lib: string | null,
  pattern: string | null
): string {
  if (jsdoc) return jsdoc;
  const parts = [pattern || `A customizable ${toTitleCase(name)} component`];
  if (lib) parts.push(`built on ${lib}`);
  const summary = summarizeExports(exports);
  if (summary && summary.length < 50) parts.push(`Exports: ${summary}`);
  return joinDescription(parts);
}

function describeBlock(
  name: string,
  jsdoc: string | null,
  exports: ExportedSymbol[],
  lib: string | null,
  pattern: string | null
): string {
  if (jsdoc) return jsdoc;
  const parts = [pattern || `High-level ${toTitleCase(name)} block component`];
  if (lib) parts.push(`utilizing ${lib}`);
  return joinDescription(parts);
}

function describeHook(
  name: string,
  jsdoc: string | null,
  exports: ExportedSymbol[],
  content: string
): string {
  if (jsdoc) return jsdoc;
  const parts: string[] = [];
  if (content.includes('matchMedia')) parts.push('React hook for responsive viewport detection');
  else if (content.includes('useSWR'))
    parts.push('Data-fetching hook with SWR integration and error handling');
  else if (content.includes('useReactTable'))
    parts.push('Table state management hook powered by TanStack Table');
  else if (content.includes('debounce'))
    parts.push('Value debouncing hook for optimized performance');
  else parts.push(`React hook for managing ${name.replace(/^use-/, '').replace(/-/g, ' ')} logic`);
  return joinDescription(parts);
}

function describeLib(name: string, jsdoc: string | null): string {
  if (jsdoc) return jsdoc;
  if (name === 'utils') return 'Core utility collection for class merging and shared helper logic';
  if (name === 'axios')
    return 'Pre-configured HTTP client with interceptors for auth and error handling';
  return `${toTitleCase(name)} logic library for standardized application utilities`;
}

function summarizeExports(symbols: ExportedSymbol[]): string | null {
  const names = symbols.map((s) => s.name);
  return names.length > 0 && names.length <= 3 ? names.join(', ') : null;
}

function generateFallbackDescription(name: string, kind: ScannedItem['kind']): string {
  return `${toTitleCase(name)} ${kind} for shadcn/ui registry`;
}

function toTitleCase(name: string): string {
  return name
    .split('-')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

function joinDescription(parts: string[]): string {
  return parts
    .map((p) => p.trim())
    .filter((p) => p)
    .map((p) => (p.endsWith('.') ? p : p + '.'))
    .join(' ');
}
