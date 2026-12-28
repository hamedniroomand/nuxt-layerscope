// The override keys in drift: on two configs, and on a copy of examples/shop with the module.
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';

import { join, resolve } from 'pathe';
import { describe, expect, it, vi } from 'vite-plus/test';

import { run } from '#src/cli.ts';
import { loosenings } from '#src/drift/loosened.ts';
import type { LayerRule } from '#src/types.ts';
import { git } from '#test/git-project.ts';

const changes = (before: LayerRule, now: LayerRule): [string, unknown, unknown][] =>
  loosenings({ layers: { web: before } }, { layers: { web: now } }, ['web']).map(
    ({ key, from, to }) => [key, from, to],
  );

describe('loosenings of the override keys', () => {
  it('lists each new entry of overrides', () => {
    expect(changes({}, { overrides: ['A'] })).toStrictEqual([['overrides', null, 'A']]);
    expect(changes({ overrides: ['A'] }, { overrides: ['A', 'B'] })).toStrictEqual([
      ['overrides', null, 'B'],
    ]);
    expect(changes({ overrides: ['A', 'B'] }, { overrides: ['A'] })).toStrictEqual([]);
    expect(changes({ overrides: ['A'] }, {})).toStrictEqual([]);
  });

  it('lists each new entry of overridable, also in a new list, and a lost list', () => {
    expect(changes({}, { overridable: ['A'] })).toStrictEqual([['overridable', null, 'A']]);
    expect(changes({}, { overridable: [] })).toStrictEqual([]);
    expect(changes({ overridable: ['A', 'B'] }, { overridable: ['A'] })).toStrictEqual([]);
    expect(changes({ overridable: [] }, {})).toStrictEqual([['overridable', [], null]]);
  });
});

const SHOP = resolve(import.meta.dirname, '../../../examples/shop');
const COPIED = [
  'app',
  'layers',
  'layerscope.config.ts',
  'layerscope-baseline.json',
  'package.json',
  'tsconfig.json',
];
const MODULE = resolve(import.meta.dirname, '../src/index.ts');

/** The shop example, where `root` replaces the button of `shared` on the base already. */
function shop(): string {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'layerscope-shop-')));
  for (const path of COPIED) {
    cpSync(join(SHOP, path), join(root, path), { recursive: true });
  }
  symlinkSync(join(SHOP, 'node_modules'), join(root, 'node_modules'));
  // The keys need the registry, so the module runs from its source.
  writeFileSync(
    join(root, 'nuxt.config.ts'),
    `export default defineNuxtConfig({ modules: [${JSON.stringify(MODULE)}], compatibilityDate: '2025-07-15' });\n`,
  );
  writeFileSync(join(root, '.gitignore'), '.nuxt\n.output\nnode_modules\n');
  git(root, 'init', '-q', '-b', 'main');
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', 'start');
  git(root, 'checkout', '-q', '-b', 'pr');
  mkdirSync(join(root, 'app/components'), { recursive: true });
  writeFileSync(join(root, 'app/components/BaseButton.vue'), '<template><button /></template>\n');
  return root;
}

describe('drift with a new overrides entry on examples/shop', () => {
  it('lists it with the errors that it hides, and fails with the flag', async () => {
    const root = shop();
    const file = join(root, 'layerscope.config.ts');
    const config = readFileSync(file, 'utf8');
    writeFileSync(
      file,
      config.replace('  layers: {', "$&\n    root: { overrides: ['BaseButton'] },"),
    );
    const out = vi.spyOn(process.stdout, 'write').mockReturnValue(true);
    vi.spyOn(process.stderr, 'write').mockReturnValue(true);
    const command = `node layerscope drift ${root} --base main --prepare --fail-on-loosening`;
    const code = await run(command.split(' '));
    const text = out.mock.calls.map(call => String(call[0])).join('');
    vi.restoreAllMocks();
    expect(code).toBe(1);
    // The shadowed file, the 2 boundary errors and the cycles of `root` with them.
    expect(text).toContain(
      'Config is looser, and hides 6 errors:\n  overrides  root → BaseButton\n',
    );
    for (const rule of ['shadowed-component', 'layer-boundary', 'layer-cycle']) {
      expect(text).toContain(rule);
    }
  }, 180_000);
});
