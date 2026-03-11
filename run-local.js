import { writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Import from dist
import { buildRegistry } from './dist/builder.js';
import { scanProject } from './dist/scanner.js';

// Resolve project root
const projectRoot = process.env.PROJECT_ROOT || resolve(__dirname, '../..');
console.error(`[run-local] Project root: ${projectRoot}`);

console.error('[run-local] Scanning...');
const scannedItems = scanProject(projectRoot);
console.error(`[run-local] Found ${scannedItems.length} items`);

console.error('[run-local] Building registry...');
const registry = buildRegistry(scannedItems, projectRoot);

const outputPath = join(projectRoot, 'registry.json');
writeFileSync(outputPath, JSON.stringify(registry, null, 2) + '\n');
console.error(`[run-local] Written to ${outputPath}`);
