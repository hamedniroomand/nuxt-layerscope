import { realpathSync } from 'node:fs';
import { createRequire } from 'node:module';

import { createApp, createRouter, eventHandler, toWebHandler } from 'h3';
import { createRouter as createRadix } from 'radix3';
import { addRoute, createRouter as createRou, findRoute } from 'rou3';
import { describe, expect, it } from 'vite-plus/test';

import { matchPage, matchServer, pageRoute, serverRoute } from '#src/resolve/url-match.ts';
import { urlSegments } from '#src/scan/url.ts';
import { NUXT4_ROOT } from '#test/fixtures.ts';

const ROUTES = [
  '/api/orders',
  '/api/orders/latest',
  '/api/orders/:id',
  '/api/orders/**:slug',
  '/api/files/**',
  '/api/deep/a/b',
  '/api/deep/:x/c',
  '/api/w/**',
  '/api/w/:id/edit',
  '/api/two/:a/:b',
];

const URLS = [
  '/api/orders',
  '/api/orders/',
  '/api/orders?page=1#top',
  '/api/orders/latest',
  '/api/orders/7',
  '/api/orders/a%2Fb',
  '/api/orders/a%20b',
  '/api/orders/7/8',
  '/api/files/a',
  '/api/files/a/b',
  '/api/deep/a/b',
  '/api/deep/z/c',
  '/api/w/1',
  '/api/w/1/edit',
  '/api/w/1/no',
  '/api/two/1',
  '/api/two/1/2',
  '/api',
  '/api/none',
];

/**
 * The URLs where only `rou3` finds a route: it goes back from a fixed text to a param, and its
 * wildcard can be empty. `radix3`, which Nitro 2 uses, answers 404.
 */
const ONLY_ROU3 = new Map([
  ['/api/deep/a/c', '/api/deep/:x/c'],
  ['/api/files', '/api/files/**'],
]);

const table = ROUTES.map(route => serverRoute({ route, file: route }));

function matched(url: string, method: string | null = 'GET'): string[] {
  return matchServer(table, urlSegments(url) ?? [], method).map(route => route.file ?? '');
}

function pathOf(url: string): string {
  return url.split(/[?#]/u)[0].replace(/\/$/u, '');
}

describe('the matcher of server routes', () => {
  it('picks the route that radix3 picks', () => {
    const radix = createRadix<{ route: string }>();
    for (const route of ROUTES) {
      radix.insert(route, { route });
    }
    for (const url of [...URLS, ...ONLY_ROU3.keys()]) {
      const expected = radix.lookup(pathOf(url))?.route;
      expect([url, matched(url)]).toEqual([url, expected === undefined ? [] : [expected]]);
    }
  });

  it('picks the route that rou3 picks, or nothing where radix3 has none', () => {
    const rou = createRou<string>();
    for (const route of ROUTES) {
      addRoute(rou, 'GET', route, route);
    }
    for (const url of URLS) {
      const expected = findRoute(rou, 'GET', pathOf(url))?.data;
      expect([url, matched(url)]).toEqual([url, expected === undefined ? [] : [expected]]);
    }
    for (const [url, route] of ONLY_ROU3) {
      expect(findRoute(rou, 'GET', url)?.data).toBe(route);
      expect(matched(url)).toEqual([]);
    }
  });

  it('takes a `${}` only for a param or a wildcard', () => {
    expect(matchServer(table, ['api', 'orders', null], 'GET').map(route => route.file)).toEqual([
      '/api/orders/:id',
    ]);
    const fixed = [serverRoute({ route: '/api/orders/latest', file: 'latest' })];
    expect(matchServer(fixed, ['api', 'orders', null], 'GET')).toEqual([]);
  });
});

const METHODS: [route: string, method: string | undefined][] = [
  ['/api/a/:id', 'GET'],
  ['/api/a/:id', undefined],
  ['/api/a/:id', 'DELETE'],
  ['/api/b', 'POST'],
  ['/api/c/x', 'POST'],
  ['/api/c/:id', 'GET'],
  ['/api/d/**', undefined],
  ['/api/d/x', 'PUT'],
];

const REQUESTS = ['/api/a/1', '/api/b', '/api/c/x', '/api/c/y', '/api/d/x', '/api/d/y'];

function nameOf(route: string, method: string | undefined): string {
  return `${method ?? 'all'} ${route}`;
}

describe('the matcher of server routes and methods', () => {
  const routes = METHODS.map(([route, method]) =>
    serverRoute({ route, method, file: nameOf(route, method) }),
  );
  const found = (url: string, method: string): string | null =>
    matchServer(routes, urlSegments(url) ?? [], method)[0]?.file ?? null;

  it('picks what the router of h3 runs for each method', async () => {
    const router = createRouter();
    for (const [route, method] of METHODS) {
      router.use(
        route,
        eventHandler(() => nameOf(route, method)),
        method?.toLowerCase() as 'get' | undefined,
      );
    }
    const handle = toWebHandler(createApp().use(router));
    for (const url of REQUESTS) {
      for (const method of ['GET', 'POST', 'PUT', 'DELETE']) {
        // eslint-disable-next-line no-await-in-loop -- one request at a time
        const response = await handle(new Request(`http://localhost${url}`, { method }));
        // eslint-disable-next-line no-await-in-loop -- one request at a time
        const expected = response.ok ? await response.text() : null;
        expect([method, url, found(url, method)]).toEqual([method, url, expected]);
      }
    }
  });

  it('picks what rou3 picks for each method', () => {
    const rou = createRou<string>();
    for (const [route, method] of METHODS) {
      addRoute(rou, method ?? '', route, nameOf(route, method));
    }
    for (const url of REQUESTS) {
      for (const method of ['GET', 'POST', 'PUT', 'DELETE']) {
        const expected = findRoute(rou, method, url)?.data ?? null;
        expect([method, url, found(url, method)]).toEqual([method, url, expected]);
      }
    }
  });

  it('gives each route of the path when the method is not fixed', () => {
    const files = matchServer(routes, ['api', 'a', '1'], null).map(route => route.file);
    expect(files).toEqual(['GET /api/a/:id', 'all /api/a/:id', 'DELETE /api/a/:id']);
  });
});

describe('the matcher of pages', () => {
  const paths = [
    '/',
    '/admin',
    '/shop',
    '/shop/new',
    '/shop/:id()',
    '/shop/:id()/edit',
    '/docs/:slug(.*)*',
    '/opt/:page?',
    '/num/:n(\\d+)',
    '/user-:name()',
    '/:all(.*)*',
  ];
  const pages = paths.map(path => pageRoute({ path, file: path }));
  const found = (url: string): string | undefined =>
    matchPage(pages, urlSegments(url) ?? [])[0]?.file;

  it.each([
    ['/', '/'],
    ['/Admin/', '/admin'],
    ['/shop/new', '/shop/new'],
    ['/shop/7', '/shop/:id()'],
    ['/shop/7/edit', '/shop/:id()/edit'],
    ['/docs', '/docs/:slug(.*)*'],
    ['/docs/a/b', '/docs/:slug(.*)*'],
    ['/opt', '/opt/:page?'],
    ['/opt/2', '/opt/:page?'],
    ['/num/2', '/num/:n(\\d+)'],
    ['/num/x', '/:all(.*)*'],
    ['/user-ann', '/user-:name()'],
    ['/other/page', '/:all(.*)*'],
  ])('shows %s with %s', (url, path) => {
    expect(found(url)).toBe(path);
  });
});

interface VueRouter {
  createMemoryHistory: () => unknown;
  createRouter: (options: object) => {
    resolve: (url: string) => { matched: { path: string }[] };
  };
}

/** The `vue-router` that the Nuxt of the nuxt4 fixture uses. */
function vueRouter(): VueRouter {
  const nuxt = realpathSync(`${NUXT4_ROOT}/node_modules/nuxt/package.json`);
  return createRequire(nuxt)('vue-router') as VueRouter;
}

describe('the patterns of page paths', () => {
  it.each([
    ['/:lang(en|fr)/about', '/EN/about'],
    ['/:lang(en|fr)/about', '/fr/About'],
    ['/:lang(en|fr)/about', '/de/about'],
    [String.raw`/:id(\d+\-x)`, '/1-x'],
    [String.raw`/:id(\d+\-x)`, '/1-y'],
    [String.raw`/a-:id(\d+\-)`, '/A-1-'],
    [String.raw`/a-:id(\d+\-)`, '/a-1'],
  ])('takes what vue-router takes for %s and %s', (path, url) => {
    const { createMemoryHistory, createRouter } = vueRouter();
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path, component: {} }],
    });
    const route = pageRoute({ path, file: path });

    expect(matchPage([route], urlSegments(url) ?? []).length).toBe(
      router.resolve(url).matched.length,
    );
  });

  it.each(['/shop/:id([)', '/shop/a-:id([)', String.raw`/shop/:id(\d+)+`])(
    'does not throw for %s, and gives no page for a URL that it could take',
    path => {
      const routes = [path, '/:all(.*)*', '/admin'].map(entry =>
        pageRoute({ path: entry, file: entry }),
      );

      expect(matchPage(routes, ['shop', 'a-1'])).toEqual([]);
      expect(matchPage(routes, ['admin']).map(route => route.file)).toEqual(['/admin']);
    },
  );
});
