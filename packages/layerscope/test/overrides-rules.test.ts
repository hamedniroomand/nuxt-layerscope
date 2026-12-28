import { rmSync } from 'node:fs';

import { describe, expect, it } from 'vite-plus/test';

import type { AnalyzeResult, LayerRule, RuleName } from '#src/types.ts';

import { overridesProject, SHOP } from './overrides-project.ts';

const KINDS: [RuleName, string, string[]][] = [
  ['shadowed-component', 'AppHeader', ['AppHeader']],
  ['shadowed-layout', 'default', ['default', 'app/layouts/**']],
  ['shadowed-middleware', 'auth', ['auth', 'app/middleware/*.ts']],
  ['shadowed-page', 'cart/index', ['app/pages/cart/index.vue']],
  ['shadowed-server-route', 'GET /api/hello', ['server/api/hello.get.ts']],
  ['shadowed-auto-import', 'useTheme', ['useTheme', 'app/composables/**']],
  ['shadowed-auto-import', 'useDb', ['useDb', 'server/utils/**']],
];

const REFUSAL = 'does not let other layers replace it';

async function reported(
  layers: Record<string, LayerRule>,
  rule: RuleName,
  symbol: string,
): Promise<string[]> {
  const result: AnalyzeResult = await overridesProject(layers).analyze();
  return result.findings
    .filter(finding => finding.rule === rule && finding.symbol === symbol)
    .map(finding => `${finding.fromLayer}${finding.message.includes(REFUSAL) ? ' refused' : ''}`)
    .toSorted();
}

describe.each(KINDS)('%s of %s', (rule, symbol, entries) => {
  const other = ['somethingElse'];

  it('is reported without the keys', async () => {
    await expect(reported({}, rule, symbol)).resolves.toStrictEqual(['base', 'core']);
  });

  it.each(entries)('is accepted when the winner lists "%s" in overrides', async entry => {
    const layers = { brand: { overrides: [entry] } };
    await expect(reported(layers, rule, symbol)).resolves.toStrictEqual([]);
  });

  it.each(entries)('is accepted when the owner lists "%s" in overridable', async entry => {
    const layers = { base: { overridable: [entry] } };
    await expect(reported(layers, rule, symbol)).resolves.toStrictEqual(['core']);
  });

  it('is accepted when the owner lists it and the winner lists it too', async () => {
    const layers = { base: { overridable: entries }, brand: { overrides: entries } };
    await expect(reported(layers, rule, symbol)).resolves.toStrictEqual([]);
  });

  it.each([
    ['another entry', other],
    ['nothing', []],
  ])('is refused when overridable of the owner lists %s', async (_, overridable) => {
    const without = { base: { overridable } };
    await expect(reported(without, rule, symbol)).resolves.toStrictEqual(['base refused', 'core']);
    const listed = { base: { overridable }, brand: { overrides: entries } };
    await expect(reported(listed, rule, symbol)).resolves.toStrictEqual(['base refused']);
  });
});

describe('the keys and other winners', () => {
  it('does not take a name entry for a page', async () => {
    const layers = { brand: { overrides: ['index', 'cart'] } };
    await expect(reported(layers, 'shadowed-page', 'cart/index')).resolves.toStrictEqual([
      'base',
      'core',
    ]);
  });

  it('matches the Lazy and the kebab form of a component name', async () => {
    const layers = { brand: { overrides: ['LazyAppHeader'] } };
    await expect(reported(layers, 'shadowed-component', 'AppHeader')).resolves.toStrictEqual([]);
  });
});

describe('an overrides entry that replaces nothing', () => {
  const layers = {
    brand: { overrides: ['AppHeader', 'AppFooter'] },
    base: { overrides: ['auth'] },
  };
  const notes = (result: AnalyzeResult): string[] =>
    result.notes.filter(note => note.includes('replaces nothing'));

  it('gives a note in a full check, and no finding', async () => {
    const result = await overridesProject(layers).analyze();
    expect(notes(result)).toStrictEqual([
      expect.stringContaining('layers.brand.overrides: "AppFooter"'),
      expect.stringContaining('layers.base.overrides: "auth"'),
    ]);
  });

  it('gives no note in a check of some files', async () => {
    const project = overridesProject(layers);
    const result = await project.analyze({ only: [project.at('base', 'app/middleware/auth.ts')] });
    expect(notes(result)).toStrictEqual([]);
  });

  it('gives a note after the replaced file is gone', async () => {
    const project = overridesProject({ brand: { overrides: ['AppHeader'] } });
    for (const layer of ['base', 'core']) {
      rmSync(project.at(layer, 'app/components/AppHeader.vue'));
    }
    expect(notes(await project.analyze())).toHaveLength(1);
  });

  it('says nothing about an entry that overridable refuses', async () => {
    const result = await overridesProject({
      brand: { overrides: ['AppHeader'] },
      base: { overridable: [] },
      core: { overridable: [] },
      shop: SHOP,
    }).analyze();
    expect(notes(result)).toStrictEqual([]);
  });
});
