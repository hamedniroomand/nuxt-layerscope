import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';

import { dirname, join } from 'pathe';
import { expect, vi } from 'vite-plus/test';

import { EXIT_CLEAN, run } from '#src/cli.ts';
import { loadConfig } from '#src/config/load.ts';
import type { AllowEntry, LayerscopeConfig } from '#src/types.ts';
import { NUXT4_ROOT } from '#test/fixtures.ts';

import { write } from './fix-project.ts';

export interface PlanJson {
  layer: { name: string; path: string };
  files: { from: string; to: string | null; byHand: string | null }[];
  uses: { layer: string; symbols: { name: string; uses: number }[] }[];
  usedBy: PlanJson['uses'];
  bothWays: { fromLayer: string; toLayer: string; symbol: string; file: string }[];
  takeToo: string[];
  imports: { file: string; line: number; column: number; from: string; to: string | null }[];
  config: Record<string, { allow?: AllowEntry[]; expose?: string[]; path?: string }>;
  accepted: { fromLayer: string; toLayer: string }[];
  conflicts: { kind: string; name: string; file: string; other: string; winner: string | null }[];
  blindSpots: { kind: string }[];
}

/**
 * A Nuxt project with these files, after `nuxi prepare`. It is in the fixtures folder, so that
 * the module and the packages of the nuxt4 fixture resolve. The caller removes it.
 */
export function nuxtProject(files: Record<string, string>): string {
  const root = mkdtempSync(join(NUXT4_ROOT, '..', 'plan-private-'));
  write(
    root,
    'nuxt.config.ts',
    "export default defineNuxtConfig({\n  modules: ['../../../src/index.ts'],\n  compatibilityDate: '2025-07-15',\n});\n",
  );
  for (const [path, content] of Object.entries(files)) {
    write(root, path, content);
  }
  symlinkSync(join(NUXT4_ROOT, 'node_modules'), join(root, 'node_modules'));
  return root;
}

export async function layerscope(
  ...args: string[]
): Promise<{ code: number; stdout: string; stderr: string }> {
  const out = vi.spyOn(process.stdout, 'write').mockReturnValue(true);
  const err = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
  const code = await run(['node', 'layerscope', ...args]);
  const text = (calls: unknown[][]): string => calls.map(call => String(call[0])).join('');
  const result = { code, stdout: text(out.mock.calls), stderr: text(err.mock.calls) };
  vi.restoreAllMocks();
  return result;
}

/** `plan` with the root and paths in it, as JSON. */
export async function planJson(root: string, name: string, ...paths: string[]): Promise<PlanJson> {
  const files = paths.map(path => join(root, path));
  const { code, stdout, stderr } = await layerscope(
    'plan',
    name,
    root,
    ...files,
    '--format',
    'json',
  );
  expect(stderr).not.toMatch(/^layerscope: (?!note)/u);
  expect(code).toBe(EXIT_CLEAN);
  return JSON.parse(stdout) as PlanJson;
}

/** Edits the imports and moves the files, as the plan says. */
export function movePlanned(root: string, plan: PlanJson): void {
  // From the end of each line, so an earlier edit does not shift a later column.
  for (const update of plan.imports.toSorted((a, b) => b.column - a.column)) {
    expect(update.to, `${update.file}: ${update.from}`).not.toBeNull();
    const file = join(root, update.file);
    const lines = readFileSync(file, 'utf8').split('\n');
    const line = lines[update.line - 1];
    const head = line.slice(0, update.column - 1);
    const tail = line.slice(update.column - 1);
    expect(tail).toContain(update.from);
    lines[update.line - 1] = head + tail.replace(update.from, update.to ?? '');
    writeFileSync(file, lines.join('\n'));
  }
  for (const { from, to } of plan.files) {
    expect(to, from).not.toBeNull();
    mkdirSync(dirname(join(root, to ?? '')), { recursive: true });
    renameSync(join(root, from), join(root, to ?? ''));
  }
  write(root, `${plan.layer.path}/nuxt.config.ts`, 'export default defineNuxtConfig({});\n');
}

/** Writes the config as the only config file of the project. */
export function saveConfig(root: string, config: LayerscopeConfig): void {
  write(root, 'layerscope.config.mjs', `export default ${JSON.stringify(config)};\n`);
}

/** Sets the keys of the config block in the config of the project. */
export async function writeConfig(
  root: string,
  block: PlanJson['config'],
): Promise<LayerscopeConfig> {
  const config = await loadConfig(root);
  const layers = { ...config.layers };
  for (const [name, entry] of Object.entries(block)) {
    layers[name] = { ...layers[name], ...entry };
  }
  const merged = { ...config, layers };
  saveConfig(root, merged);
  return merged;
}

/** The boundary findings of a full `check` after `nuxi prepare`. */
export async function boundaryFindings(
  root: string,
  ...flags: string[]
): Promise<{ rule: string; file: string; symbol: string }[]> {
  const { stdout, stderr } = await layerscope(
    'check',
    root,
    '--config',
    'layerscope.config.mjs',
    '--format',
    'json',
    ...flags,
  );
  expect(stderr).not.toMatch(/^layerscope: (?!note)/u);
  const report = JSON.parse(stdout) as {
    findings: { rule: string; file: string; symbol: string }[];
  };
  return report.findings.filter(finding =>
    ['layer-boundary', 'layer-internal'].includes(finding.rule),
  );
}

export function page(script: string, template = '<div />'): string {
  return `<script setup lang="ts">\n${script}\n</script>\n<template>\n  ${template}\n</template>\n`;
}

export { write };
