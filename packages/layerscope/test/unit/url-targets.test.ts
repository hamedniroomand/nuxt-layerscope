import { writeFileSync } from 'node:fs';

import { join } from 'pathe';
import { describe, expect, it } from 'vite-plus/test';

import type { Nitro, Nuxt } from '#src/module/nuxt.ts';
import { recordAppTargets, recordRouteTargets } from '#src/module/targets.ts';
import { readRegistry } from '#src/registry/read.ts';
import { MATRIX_ROOT } from '#test/fixtures.ts';
import { urlProject } from '#test/url-project.ts';

describe('the server routes that the module records', () => {
  it('keeps the file of a scanned route only, and no middleware', async () => {
    const nitro: Nitro = {
      scannedHandlers: [
        { handler: '/p/server/middleware/log.ts', middleware: true },
        { handler: '/p/server/api/a.get.ts', route: '/api/a', method: 'get' },
        { handler: '/p/server/routes/b.ts', route: '/b' },
      ],
      options: {
        handlers: [
          { handler: '/p/node_modules/m/c.js', route: '/api/c' },
          { handler: '/p/server/x.ts', route: '/api/x', middleware: true },
        ],
      },
    };

    expect((await recordRouteTargets(nitro)).serverRoutes).toEqual([
      { route: '/api/a', method: 'GET', file: '/p/server/api/a.get.ts' },
      { route: '/b', file: '/p/server/routes/b.ts' },
      { route: '/api/c' },
    ]);
    expect((await recordRouteTargets(null)).serverRoutes).toBeUndefined();
  });
});

describe('the pages that the module records', () => {
  it('flattens the nested pages and the aliases, and a child wins its parent', async () => {
    const pages = [
      {
        path: '/shop',
        file: '/p/pages/shop.vue',
        alias: '/store',
        children: [
          { path: '', file: '/p/pages/shop/index.vue' },
          { path: ':id()', file: '/p/pages/shop/[id].vue' },
        ],
      },
    ];
    const nuxt = {
      options: { extensions: ['.vue'], pages: false, _layers: [] },
      apps: { default: { layouts: {}, middleware: [], pages } },
    } as unknown as Nuxt;

    const found = (await recordAppTargets(nuxt, path => path).catch(() => null))?.pages;

    expect(found?.map(page => [page.path, page.file?.slice('/p/pages/'.length)])).toEqual([
      ['/shop', 'shop/index.vue'],
      ['/store', 'shop/index.vue'],
      ['/shop/:id()', 'shop/[id].vue'],
      ['/store/:id()', 'shop/[id].vue'],
    ]);
  });
});

describe('the registry that Nuxt writes', () => {
  const read = readRegistry(join(MATRIX_ROOT, '.nuxt'));
  const registry = read.kind === 'ok' ? read.registry : undefined;

  it('has the route file that Nitro uses for a route that two layers have', () => {
    const ping = registry?.serverRoutes?.filter(route => route.route === '/api/ping');

    expect(ping?.map(route => [route.method, route.file])).toEqual([
      ['GET', join(MATRIX_ROOT, 'server/api/ping.get.ts')],
    ]);
  });

  it('has the pages of the app', () => {
    const checkout = registry?.pages?.find(page => page.path === '/checkout');

    expect(checkout?.file).toBe(join(MATRIX_ROOT, 'layers/shop/app/pages/checkout.vue'));
  });

  it('is stale with a damaged entry', () => {
    const root = urlProject({});
    const file = join(root, '.nuxt/layerscope/registry.json');
    const stored = JSON.parse(JSON.stringify(registry)) as Record<string, unknown>;
    writeFileSync(file, JSON.stringify({ ...stored, pages: [{ file: 'x' }] }));

    expect(readRegistry(join(root, '.nuxt')).kind).toBe('stale');
  });
});
