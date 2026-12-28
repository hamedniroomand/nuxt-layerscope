import { describe, expect, it } from 'vite-plus/test';

import type { Loosened } from '#src/drift/loosened.ts';
import { loosenedBlock } from '#src/report/loosened.ts';

const block = (loosened: Loosened[], markdown = false): string[] =>
  loosenedBlock(
    {
      base: 'main',
      added: [],
      fixed: [],
      baselineSize: { base: 0, current: 0 },
      loosened,
      hidden: [],
    },
    markdown,
  );

const item = (key: string, layer: string | null, from: unknown, to: unknown): Loosened =>
  ({ key, layer, from, to }) as Loosened;

describe('loosenedBlock', () => {
  it('is empty when nothing is looser', () => {
    expect(block([])).toEqual([]);
  });

  it('writes one row for each kind of change', () => {
    const rows = block([
      item('allow', 'shop', { layer: 'admin', only: ['a'] }, 'admin'),
      item('allow', 'shop', ['shared'], null),
      item('expose', 'shop', null, 'useX'),
      item('expose', 'shop', ['a'], null),
      item('overrides', 'brand', null, 'AppHeader'),
      item('overridable', 'base', ['a'], null),
      item('globals', null, null, 'useY'),
      item('typeImports', null, 'check', 'ignore'),
    ]);
    expect(rows).toEqual([
      '',
      'Config is looser, and hides no errors:',
      '  allow      shop → admin: was admin (only a), is admin',
      '  allow      shop: no "allow" list, was [shared]',
      '  expose     shop → useX',
      '  expose     shop: no "expose" list, was [a]',
      '  overrides  brand → AppHeader',
      '  overridable base: no "overridable" list, was [a]',
      '  globals    useY',
      '  typeImports check → ignore',
    ]);
  });

  it('keeps a name from the config inside the code block of markdown', () => {
    const rows = block([item('globals', null, null, 'a\n```\n@someone')], true);
    expect(rows[1]).toBe('````text');
    expect(rows[3]).toBe('  globals    a ``` @someone');
    expect(rows.at(-1)).toBe('````');
  });
});
