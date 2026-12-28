import { relative } from 'pathe';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

import { EXIT_CLEAN, EXIT_ERROR } from '#src/cli.ts';
import type { SymbolList, SymbolRow } from '#src/symbol-list.ts';
import { MATRIX_ROOT, NUXT4_ROOT } from '#test/fixtures.ts';

import { callTool, dataOf, request } from './mcp-helpers.ts';
import { cli, configWith, json, sessionWith } from './symbols-helpers.ts';

const names = (list: SymbolList): string[] => list.symbols.map(row => row.name);

const find = (list: SymbolList, name: string): SymbolRow[] =>
  list.symbols.filter(row => row.name === name);

afterEach(() => {
  vi.restoreAllMocks();
});

describe('layerscope symbols', () => {
  it('prints the matches with a status and says what may be used', async () => {
    const { code, stdout } = await cli(NUXT4_ROOT, '--search', 'cart', '--from', 'admin');
    expect(code).toBe(EXIT_CLEAN);
    expect(stdout).toBe(
      [
        '  CartSummary   component    web  not-allowed  2 uses  layers/web/app/components/CartSummary.vue',
        '  useCart       auto-import  web  not-allowed  2 uses  layers/web/app/composables/useCart.ts',
        '  getCartStore  auto-import  web  not-allowed  1 use   layers/web/server/utils/cartStore.ts',
        '  CartBadge     component    web  not-allowed  0 uses  layers/web/app/components/CartBadge.vue',
        '',
        '4 symbols match. "admin" may use none of them.',
        '',
      ].join('\n'),
    );
  });

  it('lists only symbols that a layer owns, without a status and without Lazy names', async () => {
    const list = await json(NUXT4_ROOT, '--limit', '500');
    expect(list.from).toBeNull();
    expect(list.mayUse).toBeNull();
    expect(names(list)).not.toContain('ref');
    expect(names(list)).not.toContain('NuxtLink');
    expect(names(list).filter(name => name.startsWith('Lazy'))).toEqual([]);
    expect(find(list, 'useCart')[0]).not.toHaveProperty('status');
  });

  it('lists each kind, and one row for a component with two files', async () => {
    const list = await json(MATRIX_ROOT);
    const kinds = new Set(list.symbols.map(row => row.kind));
    expect(kinds).toEqual(new Set(['component', 'auto-import', 'layout', 'middleware']));
    const [clock] = find(list, 'Clock');
    expect(clock.files.toSorted()).toEqual([
      'layers/theme/app/components/Clock.client.vue',
      'layers/theme/app/components/Clock.server.vue',
    ]);
    expect(find(list, 'Clock')).toHaveLength(1);
    expect(find(list, 'Pair')).toHaveLength(1);
    const middleware = await json(MATRIX_ROOT, '--kind', 'middleware');
    expect(names(middleware).toSorted()).toEqual(['auth', 'guard']);
  });
});

describe('the symbols of layers that define a name twice', () => {
  it('lists an overridden symbol once, with the file that Nuxt uses', async () => {
    const list = await json(MATRIX_ROOT);
    expect(find(list, 'useTheme').map(row => row.files)).toEqual([['app/composables/useTheme.ts']]);
    expect(find(list, 'default').map(row => row.files)).toEqual([['app/layouts/default.vue']]);
    expect(find(list, 'auth').map(row => row.files)).toEqual([['app/middleware/auth.ts']]);
  });

  it('has no layouts or middleware with the .d.ts files', async () => {
    const list = await json(MATRIX_ROOT, '--source', 'types');
    expect(new Set(list.symbols.map(row => row.kind))).toEqual(
      new Set(['component', 'auto-import']),
    );
  });
});

describe('layerscope symbols --from', () => {
  it('has each status of a symbol, allowed ones first', async () => {
    const config = configWith(
      "{ admin: { allow: ['shared', 'web'] }, web: { expose: ['useCart'] }, shared: {} }",
    );
    const list = await json(NUXT4_ROOT, '--from', 'admin', '--config', config);
    const status = (name: string): string | undefined => find(list, name)[0].status;
    expect(status('useAdminStats')).toBe('same-layer');
    expect(status('formatPrice')).toBe('allowed');
    expect(status('useCart')).toBe('allowed');
    expect(status('CartSummary')).toBe('not-exposed');
    expect(status('useAuth')).toBe('not-allowed');
    const flags = list.symbols.map(row => row.allowed);
    expect(flags).toEqual(flags.toSorted((a, b) => Number(b) - Number(a)));
    const open = await json(NUXT4_ROOT, '--from', 'web', '--config', config);
    expect(find(open, 'formatPrice')[0].status).toBe('unrestricted');
  });

  it('takes a path from the current dir, also of a file that is not written yet', async () => {
    const file = relative(process.cwd(), `${NUXT4_ROOT}/layers/web/app/pages/new.vue`);
    const list = await json(NUXT4_ROOT, '--from', file);
    expect(list.from).toEqual({ layer: 'web', file: 'layers/web/app/pages/new.vue' });
  });

  it.each([
    ['an app file', 'layers/admin/app/components/AdminPanel.vue', true, false],
    ['a server file', 'layers/admin/server/api/stats.get.ts', false, true],
  ])('lists for %s only what its context has', async (_name, file, app, server) => {
    const list = await json(`${NUXT4_ROOT}`, '--from', `${NUXT4_ROOT}/${file}`, '--limit', '500');
    expect(names(list).includes('CartSummary')).toBe(app);
    expect(names(list).includes('useCart')).toBe(app);
    expect(names(list).includes('useDb')).toBe(server);
    expect(names(list).includes('getCartStore')).toBe(server);
  });
});

describe('what layerscope symbols --from lists', () => {
  it('lists for a shared file only the shared auto-imports', async () => {
    const list = await json(MATRIX_ROOT, '--from', `${MATRIX_ROOT}/shared/utils/new.ts`);
    expect(names(list)).toContain('formatMoney');
    expect(names(list)).not.toContain('useTheme');
    expect(names(list)).not.toContain('BaseCard');
  });

  it('leaves out what may not be used with --allowed', async () => {
    const all = await json(NUXT4_ROOT, '--from', 'admin');
    const list = await json(NUXT4_ROOT, '--from', 'admin', '--allowed');
    expect(list.total).toBe(all.mayUse);
    expect(list.symbols.every(row => row.allowed === true)).toBe(true);
    const { stdout } = await cli(NUXT4_ROOT, '--from', 'admin', '--search', 'cart', '--allowed');
    expect(stdout).toBe('No symbol that "admin" may use matches.\n');
  });
});

describe('the search, order and limit of layerscope symbols', () => {
  it('wants each word in the name or in the path, without case', async () => {
    expect(names(await json(NUXT4_ROOT, '--search', 'PRICE format'))).toEqual(['formatPrice']);
    expect(names(await json(NUXT4_ROOT, '--search', 'web composables'))).toEqual(['useCart']);
    expect((await json(NUXT4_ROOT, '--search', '')).total).toBe((await json(NUXT4_ROOT)).total);
  });

  it('reads a number-like search as written', async () => {
    expect((await json(NUXT4_ROOT, '--search', '404')).total).toBe(0);
    // As a number, `007` would be `7`.
    expect((await json(NUXT4_ROOT, '--search=007')).total).toBe(0);
    const { code, stdout } = await cli(NUXT4_ROOT, '--search', '404');
    expect(code).toBe(EXIT_CLEAN);
    expect(stdout).toBe('No symbol matches.\n');
  });

  it('orders by uses and then by name', async () => {
    const { symbols } = await json(NUXT4_ROOT);
    const sorted = symbols.toSorted((a, b) => b.uses - a.uses || (a.name < b.name ? -1 : 1));
    expect(names({ symbols } as SymbolList)).toEqual(sorted.map(row => row.name));
  });

  it('cuts at the limit and says how many are left out', async () => {
    const list = await json(NUXT4_ROOT, '--limit', '2');
    expect(list.symbols).toHaveLength(2);
    expect(list.omitted).toBe(list.total - 2);
    const { stdout } = await cli(NUXT4_ROOT, '--limit', '2');
    expect(stdout).toContain(`${list.omitted} of them are not shown. --limit takes up to 500.`);
  });
});

describe('the input of layerscope symbols', () => {
  it.each([
    [['--from', 'admni'], 'is not a layer or a file in a layer'],
    [['--from', ''], 'is not a layer or a file in a layer'],
    [['--limit', '0'], '--limit needs a whole number from 1 to 500'],
    [['--limit', '501'], '--limit needs a whole number'],
    [['--limit', '1.5'], '--limit needs a whole number'],
    [['--limit', 'all'], '--limit needs a whole number'],
    [['--kind', 'page'], 'Unknown kind "page"'],
    [['--kind', 'layout', '--kind', 'component'], '--kind was given more than once'],
    [['--search', 'a', '--search', 'b'], '--search was given more than once'],
    [['--allowed'], '--allowed needs --from'],
    [['--format', 'xml'], 'Unknown format "xml"'],
    [['--search'], 'value is missing'],
  ])('exits 2 for %s', async (args, message) => {
    const { code, stderr, stdout } = await cli(NUXT4_ROOT, ...args);
    expect(code).toBe(EXIT_ERROR);
    expect(stderr).toContain(message);
    expect(stdout).toBe('');
  });
});

describe('the MCP tool symbols', () => {
  it.each([
    [{}, []],
    [{ search: 'cart', from: 'admin' }, ['--search', 'cart', '--from', 'admin']],
    [
      { from: 'admin', allowed: true, kind: 'component', limit: 1 },
      ['--from', 'admin', '--allowed', '--kind', 'component', '--limit', '1'],
    ],
  ])('gives the same data as the CLI for %o', async (input, args) => {
    const result = await callTool('symbols', input);
    expect(dataOf<SymbolList>(result)).toEqual(await json(NUXT4_ROOT, ...args));
  });

  it.each([{ limit: 0 }, { limit: 501 }, { kind: 'page' }, { allowed: true }, { from: 'admni' }])(
    'refuses %o',
    async input => {
      expect((await callTool('symbols', input)).isError).toBe(true);
    },
  );

  it('is named in the instructions of the server', async () => {
    const reply = await request('initialize', { protocolVersion: '2025-06-18' });
    expect(reply.result?.instructions).toContain('Call symbols before you write');
  });

  it('takes a path from the project root', async () => {
    const session = sessionWith(NUXT4_ROOT);
    const from = 'layers/admin/server/api/stats.get.ts';
    const result = await callTool('symbols', { from }, session);
    expect(dataOf<SymbolList>(result).from).toEqual({ layer: 'admin', file: from });
  });
});
