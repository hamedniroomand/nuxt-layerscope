import { writeFileSync } from 'node:fs';

import { join } from 'pathe';
import { expect, vi } from 'vite-plus/test';

import { EXIT_CLEAN, run } from '#src/cli.ts';
import { ProjectSession } from '#src/mcp/session.ts';
import type { SymbolList } from '#src/symbol-list.ts';

import { tempDir } from './watch-project.ts';

export async function cli(
  ...args: string[]
): Promise<{ code: number; stdout: string; stderr: string }> {
  const out = vi.spyOn(process.stdout, 'write').mockReturnValue(true);
  const err = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
  const code = await run(['node', 'layerscope', 'symbols', ...args]);
  const text = (calls: unknown[][]): string => calls.map(call => String(call[0])).join('');
  const result = { code, stdout: text(out.mock.calls), stderr: text(err.mock.calls) };
  vi.restoreAllMocks();
  return result;
}

export async function json(...args: string[]): Promise<SymbolList> {
  const { code, stdout } = await cli(...args, '--format', 'json');
  expect(code).toBe(EXIT_CLEAN);
  return JSON.parse(stdout) as SymbolList;
}

export function configWith(layers: string): string {
  const configFile = join(tempDir(), 'layerscope.config.mjs');
  writeFileSync(configFile, `export default { layers: ${layers} };\n`);
  return configFile;
}

export function sessionWith(rootDir: string, configFile?: string): ProjectSession {
  return new ProjectSession({
    rootDir,
    configFile,
    source: 'auto',
    baseline: 'layerscope-baseline.json',
  });
}
