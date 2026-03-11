#!/usr/bin/env node

import { join, resolve } from 'node:path';

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';

/**
 * MCP Registry Sync Server
 * Entry point for the Model Context Protocol server that handles registry synchronization.
 */

const server = new McpServer({
  name: 'shadcn-registry-sync-mcp',
  version: '1.0.0',
});

/**
 * Tool: sync-registry
 * Scans the project source code, detects components, and generates/updates the registry.json manifest.
 */
server.registerTool(
  'sync-registry',
  {
    description:
      'Scans the project and generates/updates registry.json at the project root. ' +
      'Automatically detects components, blocks, hooks, libs, and type files. ' +
      'Parses import statements to detect dependencies and registryDependencies.',
    inputSchema: z.object({
      projectRoot: z
        .string()
        .optional()
        .describe(
          'Absolute path to the project root. ' +
            'Default: Auto-detected relative to the tool location.'
        ),
    }),
  },
  async ({ projectRoot: inputRoot }) => {
    try {
      /**
       * Resolve project root (compiled script is in dist/index.js)
       */
      const projectRoot = inputRoot
        ? resolve(inputRoot)
        : resolve(import.meta.dirname, '..', '..', '..');

      console.error(`[shadcn-registry-sync-mcp] Project root: ${projectRoot}`);

      /**
       * Execute synchronization logic in a separate process to ensure clean module resolution.
       */
      console.error('[shadcn-registry-sync-mcp] Running synchronization process...');
      const { execSync } = await import('node:child_process');
      const runnerPath = resolve(import.meta.dirname, '..', 'run-local.js');

      try {
        execSync(`node "${runnerPath}"`, {
          cwd: resolve(import.meta.dirname, '..'),
          env: { ...process.env, PROJECT_ROOT: projectRoot },
          stdio: 'pipe',
        });
      } catch (err) {
        throw new Error(
          `Runner execution failed: ${err instanceof Error ? err.message : String(err)}`,
          { cause: err }
        );
      }

      const outputPath = join(projectRoot, 'registry.json');
      const registry = JSON.parse(
        await import('node:fs/promises').then((fs) => fs.readFile(outputPath, 'utf-8'))
      );

      console.error(`[shadcn-registry-sync-mcp] Registry successfully read from ${outputPath}`);

      /**
       * Generate execution summary for the AI client.
       */
      const typeCounts: Record<string, number> = {};
      for (const item of registry.items) {
        typeCounts[item.type] = (typeCounts[item.type] ?? 0) + 1;
      }

      const summary = [
        `✅ Registry synchronization successful!`,
        ``,
        `📁 Output: ${outputPath}`,
        `📦 Total items: ${registry.items.length}`,
        ``,
        `Breakdown:`,
        ...Object.entries(typeCounts)
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([type, count]) => `  • ${type}: ${count}`),
        ``,
        `Item List:`,
        ...registry.items.map((item: any) => `  • [${item.type}] ${item.name} — ${item.title}`),
      ].join('\n');

      return {
        content: [{ type: 'text' as const, text: summary }],
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(`[shadcn-registry-sync-mcp] Error: ${message}`);
      return {
        content: [
          {
            type: 'text' as const,
            text: `❌ Registry synchronization failed: ${message}`,
          },
        ],
        isError: true,
      };
    }
  }
);

// ─── Start Server ───────────────────────────────────────────────────

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error('[shadcn-registry-sync-mcp] Server MCP berjalan pada stdio');
}

main().catch((error) => {
  console.error('Fatal error:', error);
  process.exit(1);
});
