import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vite-plus/test';

import { affectedProject, report } from './affected-project.ts';
import type { AffectedProject } from './affected-project.ts';

const ITEMS = 'layers/data/server/api/items.get.ts';
const DETAIL = 'layers/data/app/pages/detail.vue';
const HANDLER = 'export default defineEventHandler(() => []);\n';

const vue = (script: string): string =>
  `<script setup lang="ts">\n${script}\n</script>\n<template>\n  <div />\n</template>\n`;

/** `web` uses `data` only by `useFetch()`, and `menu` only by a link to its page. */
const LAYER = 'export default defineNuxtConfig({});\n';

const FILES = {
  'layers/data/nuxt.config.ts': LAYER,
  'layers/web/nuxt.config.ts': LAYER,
  'layers/menu/nuxt.config.ts': LAYER,
  [ITEMS]: HANDLER,
  [DETAIL]: vue(''),
  'layers/web/app/pages/list.vue': vue("useFetch('/api/items');"),
  'layers/menu/app/components/Menu.vue':
    '<template><NuxtLink to="/detail">x</NuxtLink></template>\n',
};

let project: AffectedProject;

beforeAll(() => {
  project = affectedProject({ files: FILES });
}, 120_000);

afterAll(() => {
  project.close();
});

afterEach(() => {
  vi.restoreAllMocks();
  project.reset();
});

describe('layerscope affected, uses by URL', () => {
  it('lists a layer that uses the changed layer only with useFetch()', async () => {
    project.write(ITEMS, 'export default defineEventHandler(() => [1]);\n');
    const { changed, via } = await report(project.root);
    expect(changed).toEqual(['data']);
    expect(via).toEqual({ root: 'app', data: null, web: 'data', menu: 'data' });
  });

  it('keeps the caller of a deleted route file', async () => {
    project.remove(ITEMS);
    project.prepare();
    const { via } = await report(project.root);
    // `web` has no use of the route now; `menu` uses another file of `data`.
    expect(via).toMatchObject({ data: null, web: 'name', menu: 'data' });
  });

  it('keeps the callers of a URL that a new route file takes over', async () => {
    project.write('layers/blog/server/api/items.get.ts', HANDLER);
    project.prepare();
    const { via } = await report(project.root);
    expect(via).toMatchObject({ blog: null, data: 'name', web: 'name' });
  });

  it('keeps the links of a deleted page', async () => {
    project.remove(DETAIL);
    project.prepare();
    const { via } = await report(project.root);
    // `web` is in the list too, because it uses `data`.
    expect(via).toMatchObject({ data: null, menu: 'name', web: 'data' });
  });

  it('finds the caller of a route without the registry', async () => {
    project.write(ITEMS, 'export default defineEventHandler(() => [1]);\n');
    const { via } = await report(project.root, '--source', 'types');
    expect(via).toMatchObject({ data: null, web: 'name' });
  });
});
