import { describe, expect, it } from 'vite-plus/test';

import { analyze } from '#src/analyze/index.ts';
import type { AnalyzeOptions } from '#src/analyze/index.ts';
import { createBaseline, writeBaseline } from '#src/baseline/index.ts';
import { Analyzer } from '#src/devtools/analyzer.ts';
import { loosenings } from '#src/drift/loosened.ts';
import type { AnalyzeResult, LayerscopeConfig } from '#src/types.ts';
import { findUnused } from '#src/unused/index.ts';

import { urlProject, write } from './url-project.ts';
import type { UrlProjectData } from './url-project.ts';

const ORDERS = 'layers/admin/server/api/orders.get.ts';
const ADMIN_PAGE = 'layers/admin/pages/admin.vue';
const CALLER = 'layers/web/components/Hidden.vue';

const HIDDEN = `<script setup lang="ts">
const { data } = await useFetch('/api/orders');
const me = await $fetch('/api/me');
</script>
<template><NuxtLink to="/admin">Admin</NuxtLink></template>
`;

const DATA: UrlProjectData = {
  routes: [
    ['/api/orders', ORDERS, 'GET'],
    ['/api/me', 'layers/admin/server/api/me.ts'],
  ],
  pages: [['/admin', ADMIN_PAGE]],
};

const STRICT: LayerscopeConfig = {
  layers: { web: { allow: ['shared'] } },
  rules: { 'unresolved-reference': 'off' },
};

async function check(
  root: string,
  config: LayerscopeConfig = STRICT,
  options: AnalyzeOptions = {},
): Promise<AnalyzeResult> {
  const result = await analyze({ rootDir: root, config, source: 'registry', ...options });
  return result;
}

const messages = (result: AnalyzeResult): string[] =>
  result.findings.map(finding => `${finding.severity} ${finding.rule}: ${finding.message}`);

const ORDERS_MESSAGE =
  'warn layer-server-route: Server route "GET /api/orders" crosses from layer "web" into "admin"';
const ME_MESSAGE =
  'warn layer-server-route: Server route "GET /api/me" crosses from layer "web" into "admin"';

describe('layer-server-route and layer-page', () => {
  it('reports the routes by default, and the page only when layer-page is on', async () => {
    const root = urlProject({ [CALLER]: HIDDEN }, DATA);

    const found = await check(root);
    expect(messages(found)).toEqual([ORDERS_MESSAGE, ME_MESSAGE]);
    expect(found.findings[0]).toMatchObject({
      line: 2,
      column: 24,
      symbol: '/api/orders',
      target: `${root}/${ORDERS}`,
      allowed: ['shared'],
      suggestion: {
        action: 'allow',
        only: ['server/api/me.ts', 'server/api/orders.get.ts'],
        impact: { fixes: 2, edges: 1 },
      },
    });

    const both = await check(root, {
      ...STRICT,
      rules: { ...STRICT.rules, 'layer-page': 'error' },
    });
    expect(messages(both)).toContain(
      'error layer-page: Page "/admin" crosses from layer "web" into "admin"',
    );
    expect(both.findings).toHaveLength(3);
  });
});

describe('layer-server-route: the uses beside the findings', () => {
  it('keeps the uses by URL out of the edges, the cycles and unused', async () => {
    const root = urlProject({ [CALLER]: HIDDEN }, DATA);

    const result = await check(root);

    expect(result.edges).toEqual([]);
    expect(result.urlEdges.map(edge => [edge.kind, edge.symbol])).toEqual([
      ['server-route', '/api/orders'],
      ['server-route', '/api/me'],
      ['page', '/admin'],
    ]);
    expect(findUnused(result).map(row => row.name)).toEqual([]);
  });

  it('clears the findings with the scoped entry that it suggests', async () => {
    const root = urlProject({ [CALLER]: HIDDEN }, DATA);
    const only = ['server/api/me.ts', 'server/api/orders.get.ts'];

    const result = await check(root, {
      ...STRICT,
      layers: { web: { allow: [{ layer: 'admin', only }] } },
    });

    expect(result.findings).toEqual([]);
  });
});

describe('layer-server-route: what allow and expose give', () => {
  it('reports a route that is allowed and not exposed', async () => {
    const root = urlProject({ [CALLER]: HIDDEN }, DATA);

    const result = await check(root, {
      ...STRICT,
      layers: { web: { allow: ['admin'] }, admin: { expose: ['server/api/me.ts'] } },
    });

    expect(messages(result)).toEqual([
      'warn layer-server-route: Server route "GET /api/orders" is internal to layer "admin"',
    ]);
    expect(result.findings[0].suggestion).toMatchObject({
      action: 'expose',
      expose: 'server/api/orders.get.ts',
    });
  });

  it('matches the params of a route, and names them in the message', async () => {
    const root = urlProject(
      { [CALLER]: '<script setup>\nawait $fetch(`/api/orders/${id}`);\n</script>\n' },
      { routes: [['/api/orders/:id', 'layers/admin/server/api/orders/[id].ts']] },
    );

    const [finding] = (await check(root)).findings;

    expect(finding.symbol).toBe('/api/orders/:id');
    expect(
      (await check(root, { ...STRICT, layers: { web: { allow: ['admin'] } } })).findings,
    ).toEqual([]);
  });
});

describe('layer-server-route: which route a URL reaches', () => {
  it('gives no finding for a route of a module or of the `handlers` option', async () => {
    const root = urlProject(
      {
        [CALLER]: `<script setup>
await $fetch('/api/orders/mine');
await $fetch('/api/orders', { method: 'GET' });
</script>
`,
      },
      {
        routes: [
          ['/api/orders/**:slug', 'layers/admin/server/api/orders/[...slug].ts'],
          // More specific than the route file, and then the same route: each takes its URL.
          ['/api/orders/mine'],
          ['/api/orders', ORDERS, 'GET'],
          ['/api/orders', undefined, 'GET'],
        ],
      },
    );

    expect((await check(root)).findings).toEqual([]);
  });

  it('uses a route with a method that is not fixed only when one layer has all of them', async () => {
    const caller = "<script setup>\nawait $fetch('/api/a', { method });\n</script>\n";
    const routes: UrlProjectData['routes'] = [
      ['/api/a', 'layers/admin/server/api/a.get.ts', 'GET'],
      ['/api/a', 'layers/shared/server/api/a.post.ts', 'POST'],
    ];
    const two = urlProject({ [CALLER]: caller }, { routes });
    const one = urlProject({ [CALLER]: caller }, { routes: [routes[0]] });
    const config = { ...STRICT, layers: { web: { allow: [] } } };

    expect((await check(two, config)).findings).toEqual([]);
    expect(messages(await check(one, config))).toEqual([
      'warn layer-server-route: Server route "/api/a" crosses from layer "web" into "admin"',
    ]);
  });
});

describe('layer-server-route: where a use is read', () => {
  it('gives no finding for a function of a layer with the name of a function of Nuxt', async () => {
    const own = 'layers/shared/composables/useFetch.ts';
    const root = urlProject(
      { [CALLER]: HIDDEN, [own]: 'export const useFetch = () => null;\n' },
      { ...DATA, imports: [['useFetch', own]] },
    );

    const result = await check(root, { ...STRICT, layers: { web: { allow: ['shared'] } } });

    expect(messages(result)).toEqual([ME_MESSAGE]);
  });

  it('reads `event.$fetch` in server files only, and pages in app files only', async () => {
    const server = 'layers/web/server/api/proxy.ts';
    const root = urlProject(
      {
        [server]:
          "export default (event) => [event.$fetch('/api/orders'), navigateTo('/admin')];\n",
        [CALLER]: "<script setup>\nctx.$fetch('/api/me');\n</script>\n",
      },
      DATA,
    );

    const result = await check(root, {
      ...STRICT,
      rules: { ...STRICT.rules, 'layer-page': 'warn' },
    });

    expect(messages(result)).toEqual([ORDERS_MESSAGE]);
  });
});

describe('layer-server-route: runs', () => {
  it('prints a note and reports nothing with an older registry', async () => {
    const root = urlProject({ [CALLER]: HIDDEN }, { ...DATA, old: true });

    const result = await check(root);

    expect(result.findings).toEqual([]);
    expect(result.notes.join('\n')).toContain('layer-server-route reported nothing');
    expect(result.notes.join('\n')).not.toContain('layer-page');
  });

  it('works with a baseline, a file selection and the cache of the watch mode', async () => {
    const root = urlProject({ [CALLER]: HIDDEN }, DATA);
    const all = await check(root);
    writeBaseline(`${root}/base.json`, createBaseline(all.findings.slice(0, 1), root));

    const baselined = await check(root, STRICT, { baseline: 'base.json' });
    expect(messages(baselined)).toEqual([ME_MESSAGE]);
    expect(baselined.baseline?.suppressed).toHaveLength(1);

    const selected = await check(root, STRICT, { only: [`${root}/${CALLER}`] });
    expect(messages(selected)).toEqual([ORDERS_MESSAGE, ME_MESSAGE]);

    let envKey = '1';
    const analyzer = new Analyzer({
      rootDir: root,
      envKey: (): string => envKey,
      run: async (options): Promise<AnalyzeResult> => {
        const result = await analyze({ ...options, config: STRICT });
        return result;
      },
    });
    expect((await analyzer.get()).result.findings).toHaveLength(2);
    // A second run reads the analysis of the file from the cache.
    analyzer.invalidate();
    expect((await analyzer.get()).result.findings).toHaveLength(2);
    write(root, CALLER, "<script setup>\n$fetch('/api/orders');\n</script>\n");
    envKey = '2';
    analyzer.invalidate();
    expect((await analyzer.get()).result.findings).toHaveLength(1);
  });
});

describe('the URL rules in drift', () => {
  it('counts a rule as looser only when the config sets it lower than its default', () => {
    expect(loosenings({}, {}, [])).toEqual([]);
    expect(loosenings({ rules: { 'layer-boundary': 'error' } }, {}, [])).toEqual([]);
    expect(loosenings({}, { rules: { 'layer-server-route': 'off' } }, [])).toEqual([
      { key: 'rules.layer-server-route', layer: null, from: 'warn', to: 'off' },
    ]);
  });
});
