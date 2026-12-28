import { readFileSync, writeFileSync } from 'node:fs';

import { join, relative } from 'pathe';
import { describe, expect, it } from 'vite-plus/test';

import type { Registry } from '#src/registry/schema.ts';
import type { AnalyzeResult, LayerRule, LayerscopeConfig } from '#src/types.ts';

import { overridesProject, SHOP } from './overrides-project.ts';
import type { Project } from './overrides-project.ts';

const CALLER = 'layers/shop/app/pages/links.vue';

const LINKS = `<script setup lang="ts">
await useFetch('/api/hello');
</script>
<template><NuxtLink to="/cart">Cart</NuxtLink></template>
`;

const RULES: LayerscopeConfig['rules'] = { 'layer-page': 'warn' };

const ACCEPT: Record<string, LayerRule> = {
  brand: { allow: [], overrides: ['server/api/hello.get.ts', 'app/pages/cart/index.vue'] },
  shop: SHOP,
};

async function run(project: Project, layers: Record<string, LayerRule>): Promise<AnalyzeResult> {
  const result = await project.analyze({ config: { layers, rules: RULES } });
  return result;
}

function urlFindingsOf(result: AnalyzeResult): string[] {
  return result.findings
    .filter(finding => ['layer-server-route', 'layer-page'].includes(finding.rule))
    .map(finding => `${finding.rule} ${finding.symbol} ${finding.toLayer}`)
    .toSorted();
}

/** Where each use by URL goes, and the file that Nuxt uses, relative to the root. */
function targets(result: AnalyzeResult): unknown[] {
  const path = (file: string | null | undefined): string | undefined =>
    file === null || file === undefined ? undefined : relative(result.rootDir, file);
  return result.urlEdges.map(edge => ({
    to: path(edge.to),
    toLayer: edge.toLayer,
    winner: path(edge.winner),
    otherFiles: edge.otherFiles?.map(file => path(file)),
  }));
}

/** A `POST` route of the same path, which `brand` replaces in `replaced`. */
function addPost(project: Project, replaced: string[]): void {
  const file = 'server/api/hello.post.ts';
  for (const layer of ['brand', ...replaced]) {
    writeFileSync(project.at(layer, file), '');
  }
  const registryFile = join(project.root, '.nuxt/layerscope/registry.json');
  const registry = JSON.parse(readFileSync(registryFile, 'utf8')) as Registry;
  const brand = project.at('brand', file);
  registry.serverRoutes?.push({ route: '/api/hello', method: 'POST', file: brand });
  registry.shadowedServerRoutes.push(
    ...replaced.map(layer => ({
      name: 'POST /api/hello',
      file: project.at(layer, file),
      shadowedBy: brand,
    })),
  );
  writeFileSync(registryFile, JSON.stringify(registry));
}

const ANY_METHOD = `<script setup lang="ts">
const method = 'get';
await $fetch('/api/hello', { method });
</script>
<template><div /></template>
`;

describe('a use by URL of an accepted override', () => {
  it('is a finding of both rules without the keys', async () => {
    const project = overridesProject({ shop: SHOP }, { [CALLER]: LINKS });

    expect(urlFindingsOf(await run(project, { shop: SHOP }))).toEqual([
      'layer-page /cart brand',
      'layer-server-route /api/hello brand',
    ]);
  });

  it('counts for the replaced file with them, and keeps the winner', async () => {
    const project = overridesProject(ACCEPT, { [CALLER]: LINKS });
    const result = await run(project, ACCEPT);

    expect(urlFindingsOf(result)).toEqual([]);
    expect(targets(result)).toEqual(
      ['server/api/hello.get.ts', 'app/pages/cart/index.vue'].map(file => ({
        to: `layers/base/${file}`,
        toLayer: 'base',
        winner: `layers/brand/${file}`,
      })),
    );
  });

  it('stays on the winner when no replaced file may be used', async () => {
    const layers = { ...ACCEPT, shop: { allow: [] } };
    const project = overridesProject(layers, { [CALLER]: LINKS });

    expect(urlFindingsOf(await run(project, layers))).toEqual([
      'layer-page /cart brand',
      'layer-server-route /api/hello brand',
    ]);
  });
});

describe('a use by URL that reaches several overridden files', () => {
  const layers = {
    ...ACCEPT,
    brand: { allow: [], overrides: ['server/api/**'] },
  };

  it('moves when each file leads to one layer', async () => {
    const project = overridesProject(layers, { [CALLER]: ANY_METHOD });
    addPost(project, ['base']);
    const result = await run(project, layers);

    expect(targets(result)).toEqual([
      {
        to: 'layers/base/server/api/hello.get.ts',
        toLayer: 'base',
        winner: 'layers/brand/server/api/hello.get.ts',
        otherFiles: ['layers/base/server/api/hello.post.ts'],
      },
    ]);
  });

  it('stays on the winners when one file is not replaced', async () => {
    const project = overridesProject(layers, { [CALLER]: ANY_METHOD });
    addPost(project, []);
    const result = await run(project, layers);

    expect(targets(result)).toEqual([
      {
        to: 'layers/brand/server/api/hello.get.ts',
        toLayer: 'brand',
        otherFiles: ['layers/brand/server/api/hello.post.ts'],
      },
    ]);
  });
});
