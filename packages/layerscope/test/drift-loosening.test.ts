// Real git repositories: the config of the base is read from git.
import { renameSync, rmSync, writeFileSync } from 'node:fs';

import { join } from 'pathe';
import { describe, expect, it, vi } from 'vite-plus/test';

import { run } from '#src/cli.ts';
import { REGISTRY_VERSION } from '#src/registry/schema.ts';
import { commit, drift, errorPage, FILE, repository, writeBaseline } from '#test/drift-project.ts';
import { write } from '#test/fix-project.ts';
import { git } from '#test/git-project.ts';

const CONFIG = 'layerscope.config.mjs';
const LAYERS = "web: { path: 'layers/web', allow: [] }, shop: { path: 'layers/shop', allow: [] }";
const LOOSE = LAYERS.replace("shop', allow: []", "shop', allow: ['web']");

function setConfig(root: string, body: string, name = CONFIG): void {
  writeFileSync(join(root, name), `export default { ${body} };\n`);
}

/** A branch of a repository whose base has one error that the config of the branch can hide. */
function branch(baseBody = `layers: { ${LAYERS} }`): string {
  const root = repository();
  setConfig(root, baseBody);
  writeBaseline(root, FILE, []);
  commit(root, 'base');
  git(root, 'checkout', '-q', '-b', 'pr');
  write(root, 'layers/shop/app/pages/s0.vue', errorPage(false));
  return root;
}

async function cli(
  root: string,
  ...args: string[]
): Promise<{ code: number; out: string; err: string }> {
  const out = vi.spyOn(process.stdout, 'write').mockReturnValue(true);
  const err = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
  try {
    const code = await run(['node', 'layerscope', 'drift', root, '--base', 'main', ...args]);
    const text = (spy: typeof out): string => spy.mock.calls.map(call => String(call[0])).join('');
    return { code, out: text(out), err: text(err) };
  } finally {
    out.mockRestore();
    err.mockRestore();
  }
}

describe('drift, a looser config', () => {
  it('lists the change and the error that it hides, and fails only with the flag', async () => {
    const root = branch();
    setConfig(root, `layers: { ${LOOSE} }`);
    const plain = await cli(root, '--fail-on-growth');
    expect(plain.code).toBe(0);
    expect(plain.out).toContain('Config is looser, and hides 1 error:\n  allow      shop → web\n');
    expect(plain.out).toContain('Hidden:\n  layers/shop/app/pages/s0.vue  layer-boundary');
    const failing = await cli(root, '--fail-on-loosening');
    expect(failing.code).toBe(1);
    expect(failing.out).toContain('✖ The config is looser than at main (--fail-on-loosening).');
    const json = JSON.parse((await cli(root, '--format', 'json')).out) as Record<string, unknown>;
    expect(json).toMatchObject({
      adds: 0,
      hides: 1,
      loosened: [{ key: 'allow', layer: 'shop', from: null, to: 'web' }],
      hidden: [{ rule: 'layer-boundary', file: 'layers/shop/app/pages/s0.vue' }],
    });
  });

  it('fails when nothing is hidden yet', async () => {
    const root = branch();
    rmSync(join(root, 'layers/shop/app/pages/s0.vue'));
    setConfig(root, `layers: { ${LOOSE} }`);
    const result = await cli(root, '--fail-on-loosening');
    expect(result.code).toBe(1);
    expect(result.out).toContain('hides no errors:');
  });

  it('does not hide an error that the baseline of the base accepts', async () => {
    const root = repository();
    write(root, 'layers/shop/app/pages/s0.vue', errorPage(false));
    writeBaseline(root, FILE, (await drift(root)).added);
    commit(root, 'base');
    setConfig(root, `layers: { ${LOOSE} }`);
    const result = await drift(root);
    expect(result.loosened).toHaveLength(1);
    expect(result.hidden).toEqual([]);
  });
});

describe('drift, a config that is not looser', () => {
  it.each([
    ['a stricter config', `layers: { ${LAYERS} }, rules: { 'layer-cycle': 'error' }`],
    [
      'another order',
      "layers: { shop: { allow: [], path: 'layers/shop' }, web: { path: 'layers/web', allow: [] } }",
    ],
    [
      'a preset written out as the same lists',
      "preset: 'stacked', layers: { web: { path: 'layers/web' }, shop: { path: 'layers/shop' } }",
    ],
  ])('prints nothing for %s', async (_name, body) => {
    const preset =
      "preset: 'stacked', layers: { web: { path: 'layers/web' }, shop: { path: 'layers/shop' } }";
    const root = branch(
      body === preset
        ? "layers: { web: { path: 'layers/web', allow: ['shop'] }, shop: { path: 'layers/shop', allow: [] } }"
        : undefined,
    );
    setConfig(root, body);
    const result = await cli(root, '--fail-on-loosening');
    expect(result.code).toBe(0);
    expect(result.out).not.toContain('looser');
  });

  it('prints nothing for a base without a config', async () => {
    const root = repository();
    git(root, 'rm', '-q', '--cached', CONFIG);
    write(root, '.gitignore', `.nuxt\n${CONFIG}\n`);
    commit(root, 'no config');
    expect((await drift(root)).loosened).toEqual([]);
  });
});

describe('drift, the file of the config', () => {
  it('compares a renamed config', async () => {
    const root = branch();
    renameSync(join(root, CONFIG), join(root, 'layerscope.config.js'));
    write(root, 'package.json', '{ "type": "module" }\n');
    expect((await drift(root)).loosened).toEqual([]);
    setConfig(root, `layers: { ${LOOSE} }`, 'layerscope.config.js');
    expect((await drift(root)).loosened).toHaveLength(1);
  });

  it('lists what an emptied config no longer limits', async () => {
    const root = branch(
      `layers: { ${LAYERS} }, rules: { 'layer-cycle': 'error' }, typeImports: 'check'`,
    );
    setConfig(root, "layers: { web: { path: 'layers/web' }, shop: { path: 'layers/shop' } }");
    const emptied = await drift(root);
    expect(emptied.loosened.map(item => item.key)).toEqual(['allow', 'allow', 'rules.layer-cycle']);
  });

  it('compares a new file of --config with the default config of the base', async () => {
    const root = branch();
    setConfig(root, `layers: { ${LOOSE} }`, 'new.config.mjs');
    const result = await cli(root, '--config', 'new.config.mjs', '--fail-on-loosening');
    expect(result.out).toContain('shop → web');
    expect(result.code).toBe(1);
  });

  it('notes a config that imports a file of the project', async () => {
    const root = repository();
    write(root, 'shared.mjs', `export const layers = { ${LAYERS} };\n`);
    writeFileSync(
      join(root, CONFIG),
      "import { layers } from './shared.mjs';\nexport default { layers };\n",
    );
    commit(root, 'base');
    const result = await drift(root);
    expect(result.notes?.join('\n')).toContain('imports a file of the project');
  });

  it('cannot compare a config of the base that does not load', async () => {
    const root = branch("layers: { web: { allow: 'no' } }");
    setConfig(root, `layers: { ${LAYERS} }`);
    expect((await cli(root)).code).toBe(0);
    const failing = await cli(root, '--fail-on-loosening');
    expect(failing.code).toBe(2);
    expect(failing.err).toContain('Could not load the config at main');
  });
});

describe('drift, options in nuxt.config', () => {
  it('cannot compare the options of now', async () => {
    const root = branch();
    rmSync(join(root, CONFIG));
    write(
      root,
      '.nuxt/layerscope/registry.json',
      JSON.stringify({
        version: REGISTRY_VERSION,
        config: { layers: { shop: { path: 'layers/shop' } } },
      }),
    );
    const plain = await cli(root, '--source', 'types');
    expect(plain.code).toBe(0);
    expect(plain.err).toContain('Move the options to layerscope.config.ts');
    expect((await cli(root, '--source', 'types', '--fail-on-loosening')).code).toBe(2);
  });

  it('cannot compare the options of the base', async () => {
    const root = repository();
    git(root, 'rm', '-q', '--cached', CONFIG);
    write(
      root,
      'nuxt.config.ts',
      'export default defineNuxtConfig({\n  layerscope: { rules: {} },\n});\n',
    );
    write(root, '.gitignore', '.nuxt\nlayerscope.config.mjs\n');
    commit(root, 'options in nuxt.config');
    expect((await cli(root, '--fail-on-loosening')).code).toBe(2);
  });
});
