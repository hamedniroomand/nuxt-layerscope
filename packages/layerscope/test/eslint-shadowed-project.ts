import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';

import { join } from 'pathe';
import { onTestFinished } from 'vite-plus/test';

import type { Registry } from '#src/registry/schema.ts';
import { REGISTRY_FILE } from '#src/registry/schema.ts';

import { makeLayer, makeRegistry } from './factories.ts';

/** One file of each kind that can lose, at the same path in the `web` and the `base` layer. */
export const LOSERS = [
  ['shadowed-component', 'components/AppButton.vue'],
  ['shadowed-layout', 'layouts/default.vue'],
  ['shadowed-middleware', 'middleware/auth.ts'],
  ['shadowed-page', 'pages/about.vue'],
  ['shadowed-server-route', 'server/api/ping.ts'],
  ['shadowed-auto-import', 'composables/useTheme.ts'],
] as const;

/** A project where `web` overrides each file of `LOSERS` of `base`, and a symlink to it. */
export function createShadowedEslintProject(): { dir: string; link: string } {
  const parent = realpathSync(mkdtempSync(join(tmpdir(), 'layerscope-eslint-shadowed-')));
  onTestFinished(() => {
    rmSync(parent, { recursive: true, force: true });
  });
  const dir = join(parent, 'app');
  const base = join(dir, 'layers/base');
  const web = join(dir, 'layers/web');
  for (const layer of [base, web]) {
    for (const [, path] of [...LOSERS, ['', 'utils/other.ts'] as const]) {
      mkdirSync(join(layer, path, '..'), { recursive: true });
      writeFileSync(join(layer, path), path.endsWith('.vue') ? '<template><div /></template>' : '');
    }
  }
  const [component, layout, middleware, page, route, composable] = LOSERS.map(([, path]) => ({
    name: path,
    file: join(base, path),
    shadowedBy: join(web, path),
  }));
  const registry: Registry = {
    ...makeRegistry([[component.name, component.file, component.shadowedBy]]),
    layers: [makeLayer('web', web), makeLayer('base', base)],
    shadowedLayouts: [layout],
    shadowedMiddleware: [middleware],
    shadowedPages: [{ ...page, routes: ['/about'] }],
    shadowedServerRoutes: [route],
    shadowedImports: [composable],
  };
  mkdirSync(join(dir, '.nuxt/layerscope'), { recursive: true });
  writeFileSync(join(dir, '.nuxt', REGISTRY_FILE), JSON.stringify(registry));
  const link = join(parent, 'link');
  symlinkSync(dir, link, 'junction');
  return { dir, link };
}
