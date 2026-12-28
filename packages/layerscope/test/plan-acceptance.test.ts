import { readFileSync, rmSync } from 'node:fs';

import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';

import { loadConfig } from '#src/config/load.ts';
import type { AllowEntry, LayerscopeConfig } from '#src/types.ts';
import { NUXT3_ROOT } from '#test/fixtures.ts';

import {
  boundaryFindings,
  layerscope,
  movePlanned,
  nuxtProject,
  page,
  planJson,
  saveConfig,
  writeConfig,
} from './plan-project.ts';
import type { PlanJson } from './plan-project.ts';
import { prepareFixture, privateFixture } from './private-fixture.ts';

/** Each config that lacks one entry that the plan added to `allow` or `expose`. */
function withoutOne(
  config: LayerscopeConfig,
  before: LayerscopeConfig,
  block: PlanJson['config'],
): [string, LayerscopeConfig][] {
  return Object.entries(block).flatMap(([name, entry]) =>
    (['allow', 'expose'] as const).flatMap(key => {
      const old: AllowEntry[] = before.layers?.[name]?.[key] ?? [];
      return (entry[key] ?? [])
        .filter(item => !old.includes(item))
        .map((item): [string, LayerscopeConfig] => {
          const list = (config.layers?.[name]?.[key] ?? []) as AllowEntry[];
          const layer = { ...config.layers?.[name], [key]: list.filter(other => other !== item) };
          return [
            `${name}.${key}: ${JSON.stringify(item)}`,
            { ...config, layers: { ...config.layers, [name]: layer } },
          ];
        });
    }),
  );
}

async function assertNeeded(
  root: string,
  config: LayerscopeConfig,
  before: LayerscopeConfig,
  block: PlanJson['config'],
): Promise<void> {
  const variants = withoutOne(config, before, block);
  expect(variants.length).toBeGreaterThan(0);
  for (const [dropped, variant] of variants) {
    saveConfig(root, variant);
    // eslint-disable-next-line no-await-in-loop -- one config file at a time
    expect(await boundaryFindings(root), `without ${dropped}`).not.toEqual([]);
  }
  saveConfig(root, config);
}

const APP = {
  'app/pages/index.vue': page('const cart = useCart();\nconst user = useUser();', '<CartBox />'),
  'app/pages/checkout.vue': page(
    "import { useCart } from '~/composables/useCart';\nimport CartLine from '../components/cart/Line.vue';\nuseCart();",
    '<CartLine />',
  ),
  'app/components/cart/Box.vue': page(
    "import { useCart } from '../../composables/useCart';\nconst cart = useCart();",
    '<div><CartLine />{{ formatPrice(1) }}</div>',
  ),
  'app/components/cart/Line.vue': page(
    "import { LIMIT } from '~/utils/limit';",
    '<p>{{ LIMIT }}</p>',
  ),
  'app/composables/useCart.ts':
    "import { LIMIT } from '../utils/limit';\nexport const useCart = () => [useUser(), cartTotal(), LIMIT];\n",
  'app/composables/useUser.ts': 'export const useUser = () => useCart;\n',
  'app/utils/cartTotal.ts': 'export const cartTotal = () => roundMoney(1);\n',
  'app/utils/roundMoney.ts': 'export const roundMoney = (value: number) => value;\n',
  'app/utils/limit.ts': 'export const LIMIT = 3;\n',
  'app/utils/formatPrice.ts': 'export const formatPrice = (value: number) => value;\n',
  'server/api/cart.get.ts': 'export default defineEventHandler(() => getCartStore());\n',
  'server/utils/cartStore.ts': 'export const getCartStore = () => [];\n',
};

const SELECTED = ['app/components/cart', 'app/composables/useCart.ts', 'server/utils/*.ts'];

/** The app uses the cart, and the cart uses the app. */
function assertBothWays(plan: PlanJson): void {
  expect(plan.uses).toEqual([expect.objectContaining({ layer: 'root' })]);
  expect(plan.usedBy).toEqual([expect.objectContaining({ layer: 'root' })]);
  expect(plan.bothWays).toContainEqual({
    fromLayer: 'cart',
    toLayer: 'root',
    symbol: 'useUser',
    file: 'app/composables/useCart.ts',
  });
  expect(plan.bothWays).toContainEqual({
    fromLayer: 'root',
    toLayer: 'cart',
    symbol: 'useCart',
    file: 'app/composables/useUser.ts',
  });
}

describe('plan on an app without layers', () => {
  let root: string;
  let plan: PlanJson;

  beforeAll(async () => {
    root = nuxtProject(APP);
    prepareFixture(root);
    plan = await planJson(root, 'cart', ...SELECTED);
  });

  afterAll(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it('lists where each file lands, and the uses in both directions', () => {
    expect(plan.files.map(file => file.to)).toEqual([
      'layers/cart/app/components/cart/Box.vue',
      'layers/cart/app/components/cart/Line.vue',
      'layers/cart/app/composables/useCart.ts',
      'layers/cart/server/utils/cartStore.ts',
    ]);
    assertBothWays(plan);
  });

  it('takes along the files that only the selection uses, step by step', () => {
    // `limit` is used by the selection only; `formatPrice` too; `roundMoney` only by `cartTotal`.
    expect(plan.takeToo).toEqual([
      'app/utils/cartTotal.ts',
      'app/utils/formatPrice.ts',
      'app/utils/limit.ts',
      'app/utils/roundMoney.ts',
    ]);
  });

  it('gives a config that passes after the moves, and needs each entry of it', async () => {
    movePlanned(root, plan);
    const config = await writeConfig(root, plan.config);
    prepareFixture(root);
    expect(await boundaryFindings(root)).toEqual([]);
    await assertNeeded(root, config, {}, plan.config);
  });
});

describe('plan that splits an existing layer', () => {
  let root: string;
  let plan: PlanJson;

  beforeAll(async () => {
    root = privateFixture();
    plan = await planJson(
      root,
      'checkout',
      'layers/web/app/components/CartSummary.vue',
      'layers/web/app/composables/useCart.ts',
      'layers/web/server/utils',
    );
  });

  afterAll(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it('adds the new layer to the allow of the layers that use it', () => {
    expect(plan.config.admin.allow).toContain('checkout');
    expect(plan.config.checkout.expose).toContain('useCart');
    expect(plan.accepted).toContainEqual({ fromLayer: 'admin', toLayer: 'checkout' });
  });

  it('passes after the moves, and needs each entry that it adds', async () => {
    const old = await loadConfig(root);
    saveConfig(root, old);
    rmSync(`${root}/layerscope.config.ts`);
    // The nuxt4 fixture has findings of its own: only they may be left.
    const today = new Set((await boundaryFindings(root)).map(finding => finding.symbol));
    movePlanned(root, plan);
    const config = await writeConfig(root, plan.config);
    prepareFixture(root);
    const left = await boundaryFindings(root);
    expect(left.map(finding => finding.symbol)).toEqual(['useTheme']);
    expect(today).toContain('useTheme');
    await assertNeeded(root, config, old, plan.config);
  });
});

describe('the winner of a name conflict that plan names', () => {
  // `aaa` and `zzz` are on both sides of `other` in the order of Nuxt.
  it.each(['aaa', 'zzz'])('is the file that Nuxt uses after the move to "%s"', async name => {
    const root = nuxtProject({
      'app/composables/useTheme.ts': "export const useTheme = () => 'app';\n",
      'layers/other/app/composables/useTheme.ts': "export const useTheme = () => 'other';\n",
      'layers/other/nuxt.config.ts': 'export default defineNuxtConfig({});\n',
    });
    try {
      prepareFixture(root);
      const plan = await planJson(root, name, 'app/composables/useTheme.ts');
      expect(plan.conflicts).toHaveLength(1);
      movePlanned(root, plan);
      prepareFixture(root);
      const types = readFileSync(`${root}/.nuxt/types/imports.d.ts`, 'utf8');
      const used = /const useTheme: typeof import\('[./]*layers\/(\w+)\//u.exec(types)?.[1];
      expect(used).toBe(plan.conflicts[0].winner);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe('plan on Nuxt 3', () => {
  it('puts the files in the root of the layer, where Nuxt 3 reads them', async () => {
    const { stdout } = await layerscope('layers', NUXT3_ROOT, '--format', 'json');
    const layers = JSON.parse(stdout) as { layers: { name: string; root: string }[] };
    const base = layers.layers.find(layer => layer.name === 'base');
    const plan = await planJson(NUXT3_ROOT, 'extra', `${base?.root ?? ''}/components`);
    expect(plan.files.map(file => file.to)).toEqual(['layers/extra/components/UiCard.vue']);
  });
});
