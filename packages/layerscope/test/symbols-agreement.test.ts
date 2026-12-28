import { resolve } from 'pathe';
import { describe, expect, it } from 'vite-plus/test';

import { analyze } from '#src/analyze/index.ts';
import type { ProjectSession } from '#src/mcp/session.ts';
import type { SymbolList, SymbolRow } from '#src/symbol-list.ts';
import { findUses } from '#src/why/index.ts';
import { MATRIX_ROOT, NUXT4_ROOT } from '#test/fixtures.ts';

import type { CanUseData } from './mcp-helpers.ts';
import { callTool, dataOf } from './mcp-helpers.ts';
import { configWith, sessionWith } from './symbols-helpers.ts';

async function symbols(session: ProjectSession, from: string): Promise<SymbolRow[]> {
  const result = await callTool('symbols', { from, limit: 500 }, session);
  return dataOf<SymbolList>(result).symbols;
}

const NUXT4_FROMS = [
  'root',
  'web',
  'shared',
  'auth',
  'admin',
  'ui',
  'layers/admin/app/components/AdminPanel.vue',
  'layers/admin/server/api/stats.get.ts',
];
const MATRIX_FROMS = [
  'root',
  'theme',
  'shop',
  'base',
  'layers/shop/app/pages/checkout.vue',
  'layers/shop/server/api/total.get.ts',
  'shared/utils/formatDate.ts',
];

/** `can_use` answers about one file of a name, so it is compared with the row of that file. */
async function compare(session: ProjectSession, from: string): Promise<void> {
  const rows = await symbols(session, from);
  expect(rows.length, from).toBeGreaterThan(0);
  // A file has one context, so there is one row for each name and kind.
  if (from.includes('/')) {
    expect(new Set(rows.map(row => `${row.kind} ${row.name}`)).size, from).toBe(rows.length);
  }
  await Promise.all(
    [...new Set(rows.map(row => row.name))].map(async name => {
      const answer = await callTool('can_use', { from, to: name }, session);
      const data = dataOf<CanUseData>(answer);
      const row = rows.find(item => item.name === name && item.files.includes(data.to.file ?? ''));
      expect(data, `${from} ${name}`).toMatchObject({
        status: row?.status,
        allowed: row?.allowed,
        to: { layer: row?.layer, kind: row?.kind },
      });
    }),
  );
}

describe('the status of symbols', () => {
  it.each([
    ['nuxt4', NUXT4_ROOT, undefined, NUXT4_FROMS],
    [
      'nuxt4 with expose and a scoped allow',
      NUXT4_ROOT,
      "{ admin: { allow: ['shared', { layer: 'web', only: ['useCart'] }] }, shared: { expose: ['formatPrice'] }, web: {} }",
      NUXT4_FROMS,
    ],
    ['matrix', MATRIX_ROOT, undefined, MATRIX_FROMS],
  ])(
    'is what can_use answers, for every symbol of %s',
    async (_name, root, layers, froms) => {
      const session = sessionWith(root, layers === undefined ? undefined : configWith(layers));
      await Promise.all(
        froms.map(async from => {
          await compare(session, from);
        }),
      );
    },
    120_000,
  );
});

describe('the uses of symbols', () => {
  it.each([
    ['nuxt4', NUXT4_ROOT],
    ['matrix', MATRIX_ROOT],
  ])('are the places that why lists, in %s', async (_name, root) => {
    const result = await analyze({ rootDir: root });
    const list = await callTool('symbols', { limit: 500 }, sessionWith(root));
    const rows = dataOf<SymbolList>(list).symbols;
    expect(rows.some(row => row.uses > 0)).toBe(true);
    for (const row of rows) {
      const places = findUses(result, row.name, result.config)
        .filter(target => row.files.some(file => resolve(result.rootDir, file) === target.file))
        .flatMap(target => target.uses)
        .map(({ edge }) => `${edge.file}:${edge.line}:${edge.column}:${edge.symbol}`);
      expect(row.uses, row.name).toBe(new Set(places).size);
    }
  });
});
