import { mkdirSync, mkdtempSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';

import { dirname, join } from 'pathe';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

import { analyze } from '#src/analyze/index.ts';
import { EXIT_CLEAN, EXIT_ERROR, run } from '#src/cli.ts';
import { layerList } from '#src/layer-list.ts';
import type { LayerList } from '#src/layer-list.ts';
import { originLookup } from '#src/nuxt/layer-origin.ts';
import { MATRIX_ROOT, NUXT3_ROOT, NUXT4_ROOT } from '#test/fixtures.ts';

import { callTool, dataOf } from './mcp-helpers.ts';

function write(root: string, path: string, content: string): void {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), content);
}

function tempRoot(): string {
  return realpathSync(mkdtempSync(join(tmpdir(), 'layerscope-layers-')));
}

/** A project with empty generated types, and layers that the config declares. */
function declaredProject(config: string): string {
  const root = tempRoot();
  write(root, '.nuxt/types/imports.d.ts', 'export {}\n');
  write(root, '.nuxt/components.d.ts', '\n');
  write(root, 'layerscope.config.mjs', `export default ${config};\n`);
  return root;
}

async function cli(...args: string[]): Promise<{ code: number; stdout: string; stderr: string }> {
  const out = vi.spyOn(process.stdout, 'write').mockReturnValue(true);
  const err = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
  const code = await run(['node', 'layerscope', 'layers', ...args]);
  const text = (calls: unknown[][]): string => calls.map(call => String(call[0])).join('');
  const result = { code, stdout: text(out.mock.calls), stderr: text(err.mock.calls) };
  vi.restoreAllMocks();
  return result;
}

async function json(...args: string[]): Promise<LayerList> {
  const { code, stdout } = await cli(...args, '--format', 'json');
  expect(code).toBe(EXIT_CLEAN);
  return JSON.parse(stdout) as LayerList;
}

const origins = (list: LayerList): [string, string][] =>
  list.layers.map(layer => [layer.name, layer.from]);

afterEach(() => {
  vi.restoreAllMocks();
});

describe('layerscope layers', () => {
  it('lists the layers in the order of Nuxt, and where each one comes from', async () => {
    const list = await json(NUXT4_ROOT);
    expect(origins(list)).toEqual([
      ['root', 'project'],
      ['web', 'layers/'],
      ['shared', 'layers/'],
      ['auth', 'layers/'],
      ['admin', 'layers/'],
      ['ui', 'extends'],
    ]);
    expect(list.layers.map(layer => layer.priority)).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('knows layers from extends in Nuxt 3', async () => {
    expect(origins(await json(NUXT3_ROOT))).toEqual([
      ['root', 'project'],
      ['base', 'extends'],
      ['checkout', 'extends'],
      ['backoffice', 'extends'],
    ]);
  });

  it('knows package and remote layers, and counts the files that a layer overrides', async () => {
    const list = await json(MATRIX_ROOT);
    const rows = new Map(list.layers.map(layer => [layer.name, [layer.from, layer.replaces]]));
    // Nuxt 4.0 and later 4.x order `layers/*` differently, so only the set is stable.
    expect(rows).toEqual(
      new Map([
        ['root', ['project', 6]],
        ['theme', ['layers/', 1]],
        ['shop', ['layers/', 0]],
        ['base', ['layers/', 1]],
        ['npm', ['package', 0]],
        ['remote', ['remote', 0]],
      ]),
    );
  });
});

describe('the text of layerscope layers', () => {
  it('prints an aligned table with the preset', async () => {
    const root = declaredProject(`{ preset: 'layered', layers: {
      root: { path: '.' },
      shared: { path: 'layers/shared', expose: [] },
      'かご': { path: 'layers/cart', allow: [{ layer: 'shared', only: ['a', 'b'] }] },
      admin: { path: 'layers/admin', expose: ['x'] },
    } }`);
    for (const name of ['shared', 'cart', 'admin']) {
      mkdirSync(join(root, 'layers', name), { recursive: true });
    }
    const { code, stdout } = await cli(root, '--source', 'types');
    expect(code).toBe(EXIT_CLEAN);
    expect(stdout).toBe(
      [
        'Highest priority first: when two layers define the same name, the first one wins.',
        '',
        '  #  layer   root           from     files  may use           exposes  replaces',
        '  1  root    .              project      0  every layer       all      -',
        '  2  shared  layers/shared  layers/      0  nothing           nothing  -',
        '  3  かご    layers/cart    layers/      0  shared (2 names)  all      -',
        '  4  admin   layers/admin   layers/      0  shared            1 name   -',
        '',
        'Preset: layered (base: shared)',
        '',
      ].join('\n'),
    );
  });

  it('works for a project with only the root layer, without a preset line', async () => {
    const root = declaredProject("{ layers: { root: { path: '.' } } }");
    const { code, stdout } = await cli(root);
    expect(code).toBe(EXIT_CLEAN);
    expect(stdout).toContain('  1  root   .     project      0  every layer  all      -');
    expect(stdout).not.toContain('Preset');
  });
});

describe('the data of layerscope layers', () => {
  it('gives null for replaces with the .d.ts files', async () => {
    const list = await json(NUXT4_ROOT, '--source', 'types');
    expect(list.layers.map(layer => layer.replaces)).toEqual([null, null, null, null, null, null]);
  });

  it('gives the same data as the MCP tool', async () => {
    const tool = await callTool('layers');
    expect(dataOf<LayerList>(tool)).toEqual(await json(NUXT4_ROOT));
    expect(dataOf<LayerList>(tool)).toEqual(
      JSON.parse(JSON.stringify(layerList(await analyze({ rootDir: NUXT4_ROOT })))),
    );
  });

  it('exits 2 on a format or a project that it cannot read', async () => {
    const format = await cli(NUXT4_ROOT, '--format', 'xml');
    expect(format.code).toBe(EXIT_ERROR);
    expect(format.stderr).toContain('Unknown format "xml". Use text, json.');
    expect((await cli(tempRoot())).code).toBe(EXIT_ERROR);
  });
});

describe('the origin of a layer', () => {
  const layer = (root: string): Parameters<ReturnType<typeof originLookup>>[0] => ({
    name: 'x',
    root,
    srcDir: root,
    serverDir: root,
    sharedDir: root,
    modulesDir: root,
    publicDir: root,
    defaultComponents: true,
  });

  it('is layers/ for a link in layers/, and remote for a dir in a clone', () => {
    const root = tempRoot();
    const target = tempRoot();
    mkdirSync(join(root, 'layers'));
    symlinkSync(target, join(root, 'layers/linked'));
    const originOf = originLookup(root);
    expect(originOf(layer(target))).toBe('layers/');
    expect(originOf(layer(join(root, 'node_modules/.c12/github_a_b_1/base')))).toBe('remote');
    expect(originOf(layer('/home/u/.cache/c12/github_a_b_1'))).toBe('remote');
  });
});
