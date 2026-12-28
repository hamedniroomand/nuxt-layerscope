import { describe, expect, it } from 'vite-plus/test';

import { loosenings } from '#src/drift/loosened.ts';
import type { LayerRule, LayerscopeConfig } from '#src/types.ts';

const LAYERS = ['shop', 'admin', 'shared'];
const compare = (before: LayerscopeConfig, now: LayerscopeConfig): unknown[] =>
  loosenings(before, now, LAYERS);
const shop = (rule: LayerRule): LayerscopeConfig => ({ layers: { shop: rule } });
const change = (
  key: string,
  from: unknown,
  to: unknown,
  layer: string | null = 'shop',
): object => ({
  key,
  layer,
  from,
  to,
});
const only = (...names: string[]): { layer: string; only: string[] } => ({
  layer: 'admin',
  only: names,
});

describe('loosenings, allow', () => {
  it.each<[string, LayerRule, LayerRule, object[]]>([
    ['a new layer', { allow: [] }, { allow: ['admin'] }, [change('allow', null, 'admin')]],
    [
      'not allowed to only',
      { allow: [] },
      { allow: [only('a')] },
      [change('allow', null, only('a'))],
    ],
    [
      'only to allowed',
      { allow: [only('a')] },
      { allow: ['admin'] },
      [change('allow', only('a'), 'admin')],
    ],
    [
      'a longer only list',
      { allow: [only('a')] },
      { allow: [only('a', 'b')] },
      [change('allow', only('a'), only('a', 'b'))],
    ],
    ['a lost list', { allow: [] }, {}, [change('allow', [], null)]],
  ])('lists %s', (_name, before, now, expected) => {
    expect(compare(shop(before), shop(now))).toEqual(expected);
  });

  it.each<[string, LayerRule, LayerRule]>([
    ['no list at the base', {}, { allow: ['admin'] }],
    ['a new list', {}, { allow: [] }],
    [
      'another order and a duplicate',
      { allow: ['admin', 'shared'] },
      { allow: ['shared', 'admin', 'admin'] },
    ],
    ['allowed to only', { allow: ['admin'] }, { allow: [only('a')] }],
    ['a shorter only list', { allow: [only('a', 'b')] }, { allow: [only('b')] }],
    ['the layer itself and a layer that is gone', { allow: [] }, { allow: ['shop', 'gone'] }],
  ])('lists nothing for %s', (_name, before, now) => {
    expect(compare(shop(before), shop(now))).toEqual([]);
  });

  it('skips a layer that is not in the project', () => {
    expect(compare({ layers: { gone: { allow: [] } } }, {})).toEqual([]);
  });
});

describe('loosenings, expose', () => {
  it('lists a new entry and a lost list', () => {
    expect(compare(shop({ expose: ['a'] }), shop({ expose: ['b', 'a'] }))).toEqual([
      change('expose', null, 'b'),
    ]);
    expect(compare(shop({ expose: [] }), shop({}))).toEqual([change('expose', [], null)]);
  });

  it('lists nothing for a new or a shorter list', () => {
    expect(compare(shop({}), shop({ expose: ['a'] }))).toEqual([]);
    expect(compare(shop({ expose: ['a', 'b'] }), shop({ expose: ['b'] }))).toEqual([]);
  });
});

describe('loosenings, the keys of the project', () => {
  it.each([
    ['error', 'warn'],
    ['error', 'off'],
    ['warn', 'off'],
  ] as const)('lists a rule that goes from %s to %s, and not the way back', (from, to) => {
    const at = (severity: typeof from | typeof to): LayerscopeConfig => ({
      rules: { 'layer-cycle': severity },
    });
    expect(compare(at(from), at(to))).toEqual([change('rules.layer-cycle', from, to, null)]);
    expect(compare(at(to), at(from))).toEqual([]);
  });

  it('uses the default severity of a rule that is not set', () => {
    expect(compare({}, { rules: { 'layer-boundary': 'off' } })).toEqual([
      change('rules.layer-boundary', 'error', 'off', null),
    ]);
    expect(compare({ rules: { 'layer-cycle': 'off' } }, {})).toEqual([]);
  });

  it('lists a new global, a new ignore glob and ignored type imports', () => {
    const before: LayerscopeConfig = { globals: ['a'] };
    const now: LayerscopeConfig = { globals: ['b', 'a'], ignore: ['**/x'], typeImports: 'ignore' };
    expect(compare(before, now)).toEqual([
      change('globals', null, 'b', null),
      change('ignore', null, '**/x', null),
      change('typeImports', 'check', 'ignore', null),
    ]);
    expect(compare(now, before)).toEqual([]);
  });
});
