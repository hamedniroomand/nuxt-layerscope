import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';

import { dirname, join, relative } from 'pathe';
import { onTestFinished } from 'vite-plus/test';

import { analyze } from '#src/analyze/index.ts';
import type { AnalyzeOptions } from '#src/analyze/index.ts';
import { REGISTRY_VERSION } from '#src/registry/schema.ts';
import type { Registry, ShadowedFile } from '#src/registry/schema.ts';
import type { AnalyzeResult, LayerRule, LayerscopeConfig } from '#src/types.ts';

import { makeLayer, noNuxtIgnore } from './factories.ts';

/** Highest priority first. `brand` wins over `base` and `core`. */
const LAYERS = ['root', 'shop', 'brand', 'base', 'core'];

const REPLACED = [
  'app/components/AppHeader.vue',
  'app/layouts/default.vue',
  'app/middleware/auth.ts',
  'app/pages/cart/index.vue',
  'server/api/hello.get.ts',
  'app/composables/useTheme.ts',
  'server/utils/useDb.ts',
];

export const SHOP_PAGE = 'layers/shop/app/pages/shop.vue';

const PAGE = `<script setup lang="ts">
import '../../../brand/app/composables/useTheme';
definePageMeta({ layout: 'default', middleware: 'auth' });
useTheme();
</script>
<template><AppHeader /></template>
`;

export interface Project {
  root: string;
  /** The path of a file of a layer. */
  at: (layer: string, file: string) => string;
  analyze: (options?: AnalyzeOptions) => Promise<AnalyzeResult>;
}

function write(file: string, content: string): void {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, content);
}

function registryOf(at: Project['at']): Registry {
  const shadowed = <T extends object>(file: string, name: string, more: T): (ShadowedFile & T)[] =>
    ['base', 'core'].map(layer =>
      Object.assign({ name, file: at(layer, file), shadowedBy: at('brand', file) }, more),
    );
  const [component, layout, middleware, page, route, composable, util] = REPLACED;
  const brand = (file: string): string => at('brand', file);
  const facts = { mode: 'all' as const, island: false, global: false, priority: 1 };
  return {
    version: REGISTRY_VERSION,
    generator: { name: 'nuxt-layerscope', version: '0.0.0', nuxt: '4.0.0' },
    layers: LAYERS.map(name => {
      const root = dirname(at(name, 'nuxt.config.ts'));
      return Object.assign(makeLayer(name, root), { srcDir: join(root, 'app') });
    }),
    components: [{ name: 'AppHeader', file: brand(component), ...facts }],
    shadowedComponents: shadowed(component, 'AppHeader', facts),
    shadowedLayouts: shadowed(layout, 'default', {}),
    shadowedMiddleware: shadowed(middleware, 'auth', {}),
    shadowedPages: shadowed(page, 'cart/index', { routes: ['/cart'] }),
    shadowedServerRoutes: shadowed(route, 'GET /api/hello', {}),
    shadowedImports: shadowed(composable, 'useTheme', {}),
    shadowedServerImports: shadowed(util, 'useDb', {}),
    serverRoutes: [{ route: '/api/hello', method: 'GET', file: brand(route) }],
    pages: [{ path: '/cart', file: brand(page) }],
    layouts: [{ name: 'default', file: brand(layout) }],
    middleware: [{ name: 'auth', file: brand(middleware) }],
    componentDirs: [],
    importDirs: [],
    nuxtIgnore: noNuxtIgnore(),
    nuxtContent: false,
    imports: {
      app: [{ name: 'useTheme', from: brand(composable) }],
      server: [{ name: 'useDb', from: brand(util) }],
      shared: [],
    },
  };
}

/** The `allow` of `shop`: it may use `base` and `core`, and not `brand`. */
export const SHOP: LayerRule = { allow: ['base', 'core'] };

/** Every name that the page of `shop` uses, and the file that wins it. */
export const USED = {
  AppHeader: 'app/components/AppHeader.vue',
  default: 'app/layouts/default.vue',
  auth: 'app/middleware/auth.ts',
  useTheme: 'app/composables/useTheme.ts',
};

/** `brand` overrides them all, and `shop` may not use `brand`. */
export const ACCEPT: Record<string, LayerRule> = {
  brand: { allow: [], overrides: Object.keys(USED) },
  shop: SHOP,
};

/**
 * A project with a registry: every kind of file in `brand`, `base` and `core`, and a page of
 * `shop` that uses the names. `layers` is the `layers` key of its config.
 */
export function overridesProject(
  layers: Record<string, LayerRule>,
  extra: Record<string, string> = {},
): Project {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'layerscope-overrides-')));
  onTestFinished(() => {
    rmSync(root, { recursive: true, force: true });
  });
  const at = (layer: string, file: string): string =>
    join(root, layer === 'root' ? '' : `layers/${layer}`, file);
  for (const layer of ['brand', 'base', 'core']) {
    for (const file of REPLACED) {
      write(at(layer, file), file.endsWith('.vue') ? '<template><p /></template>' : '');
    }
  }
  write(join(root, SHOP_PAGE), PAGE);
  for (const [file, content] of Object.entries(extra)) {
    write(join(root, file), content);
  }
  const config: LayerscopeConfig = { layers };
  write(join(root, 'layerscope.config.mjs'), `export default ${JSON.stringify(config)};`);
  write(join(root, '.nuxt/layerscope/registry.json'), JSON.stringify(registryOf(at)));
  return {
    root,
    at,
    analyze: async (options = {}): Promise<AnalyzeResult> => {
      const result = await analyze({ rootDir: root, ...options });
      return result;
    },
  };
}

/** `rule file` of each finding, with the file relative to the root. */
export function findingsOf(result: AnalyzeResult): string[] {
  return result.findings
    .map(finding => `${finding.rule} ${relative(result.rootDir, finding.file)}`)
    .toSorted();
}
