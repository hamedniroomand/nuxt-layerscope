import { rmSync } from 'node:fs';

import { join } from 'pathe';
import { afterAll, beforeAll, describe, expect, it } from 'vite-plus/test';

import type { LayerscopeConfig } from '#src/types.ts';

import {
  layerscope,
  movePlanned,
  nuxtProject,
  page,
  planJson,
  saveConfig,
  writeConfig,
} from './plan-project.ts';
import type { PlanJson } from './plan-project.ts';
import { prepareFixture } from './private-fixture.ts';

const APP = {
  'app/app.vue': '<template><NuxtPage /></template>\n',
  'app/pages/index.vue': page(
    "await useFetch('/api/user');\nawait $fetch('/api/cart/count');",
    '<NuxtLink to="/cart">Cart</NuxtLink>',
  ),
  'app/pages/cart.vue': page("await useFetch('/api/user');", '<CartBox />'),
  'app/components/cart/Box.vue': page(
    "await $fetch('/api/cart', { method: 'POST' });\nawait $fetch('/api/cart/count');",
  ),
  'server/api/cart.post.ts': 'export default defineEventHandler(() => []);\n',
  'server/api/cart/count.get.ts': 'export default defineEventHandler(() => 0);\n',
  'server/api/user.get.ts': 'export default defineEventHandler(() => null);\n',
};

const SELECTED = ['app/components/cart', 'app/pages/cart.vue', 'server/api/cart'];

const CONFIG: LayerscopeConfig = {
  rules: { 'layer-server-route': 'error', 'layer-page': 'error' },
  layers: { root: { allow: [] } },
};

async function findings(root: string): Promise<string[]> {
  const { stdout } = await layerscope('check', root, '--format', 'json');
  const report = JSON.parse(stdout) as { findings: { rule: string; symbol: string }[] };
  return report.findings.map(finding => `${finding.rule} ${finding.symbol}`);
}

describe('plan with uses by URL', () => {
  let root: string;
  let first: PlanJson;
  let plan: PlanJson;

  beforeAll(async () => {
    root = nuxtProject(APP);
    saveConfig(root, CONFIG);
    prepareFixture(root);
    first = await planJson(root, 'cart', ...SELECTED);
    plan = await planJson(root, 'cart', ...SELECTED, ...first.takeToo);
  });

  afterAll(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it('takes along a route file that only moved files call', () => {
    expect(first.takeToo).toEqual(['server/api/cart.post.ts']);
  });

  it('shows each use by its URL', () => {
    const names = (uses: PlanJson['uses']): string[] =>
      uses.flatMap(use => use.symbols.map(symbol => symbol.name));

    expect(names(plan.uses)).toEqual(['GET /api/user']);
    expect(names(plan.usedBy).toSorted()).toEqual(['/cart', 'GET /api/cart/count']);
    expect(plan.imports).toEqual([]);
  });

  it('names the files of the new layer in expose', () => {
    expect(plan.config.cart.expose).toEqual(['app/pages/cart.vue', 'server/api/cart/count.get.ts']);
  });

  it('gives a config that passes check after the moves', async () => {
    movePlanned(root, plan);
    await writeConfig(root, plan.config);
    rmSync(join(root, '.nuxt'), { recursive: true, force: true });
    prepareFixture(root);

    await expect(findings(root)).resolves.toEqual([]);
  });
});
