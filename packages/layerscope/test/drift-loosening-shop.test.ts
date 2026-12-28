// The table of the issue, on a copy of examples/shop. `nuxi prepare` uses the workspace packages.
import {
  cpSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';

import { join, resolve } from 'pathe';
import { describe, expect, it } from 'vite-plus/test';

import { measureDrift } from '#src/drift/index.ts';
import { formatDrift } from '#src/report/drift.ts';
import { git } from '#test/git-project.ts';

const SHOP = resolve(import.meta.dirname, '../../../examples/shop');
const COPIED = [
  'app',
  'layers',
  'layerscope.config.ts',
  'layerscope-baseline.json',
  'package.json',
  'tsconfig.json',
];
const ADDED = [
  'layers/shop/server/api/order-count.get.ts',
  'layers/shared/app/composables/useCartBadge.ts',
];

function shop(): string {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'layerscope-shop-')));
  for (const path of COPIED) {
    cpSync(join(SHOP, path), join(root, path), { recursive: true });
  }
  symlinkSync(join(SHOP, 'node_modules'), join(root, 'node_modules'));
  // Without the module: it needs a build of this package.
  writeFileSync(
    join(root, 'nuxt.config.ts'),
    "export default defineNuxtConfig({ compatibilityDate: '2025-07-15' });\n",
  );
  writeFileSync(join(root, '.gitignore'), '.nuxt\n.output\nnode_modules\n');
  git(root, 'init', '-q', '-b', 'main');
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', 'start');
  return root;
}

function loosen(root: string): void {
  const file = join(root, 'layerscope.config.ts');
  const config = readFileSync(file, 'utf8')
    .replace(
      "admin: { allow: ['shared', 'auth'] },",
      "$&\n shop: { allow: ['shared', 'admin'] },\n shared: { allow: ['shop'] },",
    )
    .replace("'layer-cycle': 'error'", "'layer-cycle': 'off'");
  writeFileSync(file, config);
}

describe('drift on examples/shop', () => {
  it('prints the 3 changes and the 5 errors that they hide', async () => {
    const root = shop();
    git(root, 'checkout', '-q', '-b', 'pr');
    for (const path of ADDED) {
      cpSync(join(SHOP, 'violations', path), join(root, path), { recursive: true });
    }
    const strict = await measureDrift({ rootDir: root, prepare: true }, 'main');
    expect(strict.added).toHaveLength(5);
    expect(strict.loosened).toEqual([]);
    loosen(root);
    const result = await measureDrift({ rootDir: root }, 'main');
    const text = formatDrift(result, 'text');
    expect(text).toContain(
      'Config is looser, and hides 5 errors:\n  allow      shop → admin\n  allow      shared → shop\n  rules      layer-cycle: error → off\n',
    );
    expect(result.added).toEqual([]);
    expect(result.hidden).toHaveLength(5);

    // A deleted config is as loose as it can be: every list and every rule is gone.
    rmSync(join(root, 'layerscope.config.ts'));
    const deleted = await measureDrift({ rootDir: root }, 'main');
    expect(deleted.unchecked).toBeUndefined();
    expect(
      deleted.loosened.filter(item => item.key === 'allow').map(item => [item.layer, item.to]),
    ).toEqual(
      expect.arrayContaining(['admin', 'auth', 'shared', 'shop'].map(name => [name, null])),
    );
    expect(deleted.loosened.map(item => item.key)).toContain('rules.layer-cycle');
    expect(deleted.hidden).toHaveLength(5);
  }, 180_000);
});
