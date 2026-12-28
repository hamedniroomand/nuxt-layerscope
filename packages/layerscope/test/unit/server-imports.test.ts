import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';

import { dirname, join } from 'pathe';
import { describe, expect, it, onTestFinished, vi } from 'vite-plus/test';

import type { Nitro, Nuxt, UnimportImport } from '#src/module/nuxt.ts';
import { ServerImports, shadowedServerImports } from '#src/module/server-imports.ts';
import type { LoadServerBuild } from '#src/module/server-imports.ts';
import { readServerReExports } from '#src/nuxt/server-types.ts';
import { loadSymbolTable } from '#src/nuxt/symbols.ts';
import { collectProject } from '#test/collect-project.ts';
import { NUXT4_ROOT } from '#test/fixtures.ts';

const warn = vi.hoisted(() => vi.fn<(message: string) => void>());
vi.mock('@nuxt/kit', async original => ({
  ...(await original<object>()),
  useLogger: (): { warn: typeof warn } => ({ warn }),
}));

// The files that Nuxt 5.0.0-alpha.1 writes in `.nuxt/types`.
const SERVER_IMPORTS_DTS = `export { useAppConfig } from 'nuxt/server';
export { getCart, default as useDb, type Cart } from '../../server/utils/cart';
export type { Order } from '../../server/utils/cart';
export * as zod from '#internal/server-imports/zod';
`;
const SERVER_GLOBALS_DTS = `declare global {
  const getCart: typeof import('../../server/utils/cart').getCart
  const useAppConfig: typeof import('nuxt/server').useAppConfig
  const z: typeof import('#internal/server-imports/zod').z
}
export {}
`;

/** A project with a server util, in the root of the fixture, so that its unimport is found. */
function project(): { base: string; write: (file: string, content: string) => string } {
  const base = realpathSync(mkdtempSync(join(NUXT4_ROOT, '..', 'nuxt4-private-server-')));
  onTestFinished(() => {
    rmSync(base, { recursive: true, force: true });
    warn.mockClear();
  });
  const write = (file: string, content: string): string => {
    const path = join(base, file);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, content);
    return path;
  };
  return { base, write };
}

function fakeNuxt(base: string): Nuxt {
  return {
    _version: '5.0.0',
    options: {
      rootDir: NUXT4_ROOT,
      buildDir: join(base, '.nuxt'),
      _layers: [{ cwd: base, config: { rootDir: base, srcDir: base } }],
      alias: {},
      ignore: [],
    },
  } as unknown as Nuxt;
}

/** Nitro 3, as Nuxt 5 gives it: no `unimport`. */
function nitro3(base: string, imports: false | object = {}): Nitro {
  return { options: { imports, scanDirs: [`${join(base, 'server')}/`] } } as Nitro;
}

function builder(imports: UnimportImport[]): LoadServerBuild {
  return async () => {
    await Promise.resolve();
    return { imports: async () => (await Promise.resolve(imports)) as UnimportImport[] };
  };
}

const failing: LoadServerBuild = async () => {
  await Promise.resolve();
  throw new Error('no useServerBuild');
};

const names = (imports: UnimportImport[]): string[] => imports.map(entry => entry.as ?? entry.name);

describe('the readers of the Nuxt 5 types', () => {
  it('reads the types file', () => {
    const { base, write } = project();
    const file = write('server/utils/cart.ts', 'export const getCart = 1;\n');
    write('.nuxt/types/server-imports.d.ts', SERVER_IMPORTS_DTS);

    expect(readServerReExports(join(base, '.nuxt'))).toEqual([
      { name: 'useAppConfig', as: 'useAppConfig', from: 'nuxt/server' },
      { name: 'getCart', as: 'getCart', from: file },
      { name: 'default', as: 'useDb', from: file },
      { name: '*', as: 'zod', from: 'zod' },
    ]);
  });

  it('reads the globals file for `--source types`', () => {
    const { base, write } = project();
    const file = write('server/utils/cart.ts', 'export const getCart = 1;\n');
    write('.nuxt/types/imports.d.ts', '');
    write('.nuxt/components.d.ts', '');
    write('.nuxt/types/server-globals.d.ts', SERVER_GLOBALS_DTS);

    const { server } = loadSymbolTable(join(base, '.nuxt')).imports;
    expect(server.get('getCart')).toEqual({ file, module: null });
    expect(server.get('z')).toEqual({ file: null, module: 'zod' });
  });
});

// `types/components.d.ts` of Nuxt 5.0.0-alpha.1. For a `.client` and `.server` pair, it has only the
// `.client` file.
const COMPONENTS_DTS = `interface _GlobalComponents {
  Clock: typeof import("../../components/Clock.client.vue")['default']
  LazyClock: typeof import('../components').LazyClock
}
`;

describe('the components of Nuxt 5', () => {
  it('gives a lazy component the file of the component', () => {
    const { base, write } = project();
    const file = write('components/Clock.client.vue', '<template><div /></template>\n');
    write('.nuxt/types/imports.d.ts', '');
    write('.nuxt/types/components.d.ts', COMPONENTS_DTS);

    const { components } = loadSymbolTable(join(base, '.nuxt'));

    expect(components.get('LazyClock')).toEqual([{ file, module: null }]);
    expect(components.get('Clock')).toEqual([{ file, module: null }]);
  });
});

describe('the server imports without the unimport of Nitro', () => {
  it('asks the server builder, and finds the util that another util replaces', async () => {
    const { base, write } = project();
    const used = write('server/utils/cart.ts', 'export const getCart = 1;\n');
    const lost = write('server/utils/old.ts', 'export const getCart = 2;\n');
    const reader = new ServerImports(fakeNuxt(base), builder([{ name: 'getCart', from: used }]));
    const dirs = [{ dir: dirname(used), globs: [], scanner: 'nuxt' as const, files: [used, lost] }];

    const { imports, context } = await reader.read(nitro3(base), dirs);

    expect(names(imports)).toEqual(['getCart']);
    expect(await shadowedServerImports(nitro3(base), context, {})).toEqual([
      { name: 'getCart', file: lost, shadowedBy: used },
    ]);
    expect(warn).not.toHaveBeenCalled();
  });

  it('reads the types file when the server builder fails', async () => {
    const { base, write } = project();
    write('server/utils/cart.ts', 'export const getCart = 1;\n');
    write('.nuxt/types/server-imports.d.ts', SERVER_IMPORTS_DTS);
    const reader = new ServerImports(fakeNuxt(base), failing);

    const { imports } = await reader.read(nitro3(base), []);

    expect(names(imports)).toContain('getCart');
    expect(reader.awaitsTypes).toBe(false);
  });
});

describe('the note about no server imports', () => {
  it('prints a note when it finds nothing and a layer has server utils', async () => {
    const { base, write } = project();
    write('server/utils/cart.ts', 'export const getCart = 1;\n');
    const reader = new ServerImports(fakeNuxt(base), builder([]));

    await reader.read(nitro3(base), []);
    await reader.read(nitro3(base), []);

    expect(warn).toHaveBeenCalledOnce();
    expect(warn.mock.calls[0]?.[0]).toContain('Nuxt 5.0.0');
  });

  it('prints the note when Nuxt has no Nitro', async () => {
    const { base, write } = project();
    write('server/utils/cart.ts', 'export const getCart = 1;\n');

    await new ServerImports(fakeNuxt(base), builder([])).read(null, []);

    expect(warn).toHaveBeenCalledOnce();
  });

  it('prints no note without server utils, or with the auto-imports off', async () => {
    const { base, write } = project();
    await new ServerImports(fakeNuxt(base), builder([])).read(nitro3(base), []);
    write('server/utils/cart.ts', 'export const getCart = 1;\n');
    await new ServerImports(fakeNuxt(base), builder([])).read(nitro3(base, false), []);

    expect(warn).not.toHaveBeenCalled();
  });

  it('waits for the types file before it prints the note', async () => {
    const { base, write } = project();
    write('server/utils/cart.ts', 'export const getCart = 1;\n');
    const reader = new ServerImports(fakeNuxt(base), failing);

    await reader.read(nitro3(base), []);
    expect(reader.awaitsTypes).toBe(true);
    expect(warn).not.toHaveBeenCalled();

    await reader.reportMissingTypes();
    expect(warn).toHaveBeenCalledOnce();
  });
});

describe('the collector without the unimport of Nitro', () => {
  it('records the server imports, and their dirs with the ignore rules of Nuxt', async () => {
    const collect = await collectProject();
    collect.write('server/utils/cart.ts', 'export const getCart = 1;\n');
    collect.write(
      '.nuxt/types/server-imports.d.ts',
      SERVER_IMPORTS_DTS.replaceAll('../../', '../'),
    );
    await collect.call('nitro:init', { options: { imports: { dirs: collect.nitroDirs } } });

    const registry = await collect.collect();

    expect(registry.imports.server.map(entry => entry.name)).toContain('getCart');
    expect(registry.importDirs?.map(dir => dir.scanner)).not.toContain('nitro');
  });
});
