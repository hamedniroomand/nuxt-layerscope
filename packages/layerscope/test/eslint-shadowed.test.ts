import { rmSync, writeFileSync } from 'node:fs';

import { Linter } from 'eslint';
import { join } from 'pathe';
import { describe, expect, it, vi } from 'vite-plus/test';

import plugin from '#src/eslint/index.ts';
import { shadowedFindings } from '#src/rules/shadowed.ts';
import { lint, parsers } from '#test/eslint-shadowed-lint.ts';
import { createShadowedEslintProject, LOSERS } from '#test/eslint-shadowed-project.ts';

vi.mock('#src/rules/shadowed.ts', async importOriginal => {
  const actual = await importOriginal<Record<string, typeof shadowedFindings>>();
  return { ...actual, shadowedFindings: vi.fn(actual.shadowedFindings) };
});

function brief(messages: Linter.LintMessage[]): string[] {
  return messages.map(m => `${m.line}:${m.column} ${m.severity} ${m.ruleId}`);
}

describe('the shadowed rules of the eslint plugin', () => {
  it.each(LOSERS)('%s reports at the start of the file that loses', (rule, path) => {
    const { dir, link } = createShadowedEslintProject();
    const expected = [`1:1 1 layerscope/${rule}`];
    expect(brief(lint(dir, join(dir, 'layers/base', path)))).toEqual(expected);
    expect(brief(lint(link, join(link, 'layers/base', path)))).toEqual(expected);
    expect(lint(dir, join(dir, 'layers/web', path))).toEqual([]);
  });

  it('is quiet for a file that no override involves', () => {
    const { dir } = createShadowedEslintProject();
    expect(lint(dir, join(dir, 'layers/base/utils/other.ts'))).toEqual([]);
  });

  it('reports a rule that the layerscope config turns off, as ESLint sets severities', () => {
    const { dir } = createShadowedEslintProject();
    writeFileSync(
      join(dir, 'layerscope.config.mjs'),
      "export default { rules: { 'shadowed-layout': 'off' } };\n",
    );
    const file = join(dir, 'layers/base/layouts/default.vue');
    expect(brief(lint(dir, file))).toEqual(['1:1 1 layerscope/shadowed-layout']);
    expect(lint(dir, file, [{ rules: { 'layerscope/shadowed-layout': 'off' } }])).toEqual([]);
  });

  it('does not report when the winner or the file is gone since the registry was written', () => {
    const { dir } = createShadowedEslintProject();
    const component = join(dir, 'layers/base/components/AppButton.vue');
    const layout = join(dir, 'layers/base/layouts/default.vue');
    // Loads the project while all files are there.
    expect(lint(dir, component)).toHaveLength(1);
    rmSync(join(dir, 'layers/web/components/AppButton.vue'));
    rmSync(join(dir, 'layers/web/layouts/default.vue'));
    expect(lint(dir, component)).toEqual([]);
    expect(lint(dir, layout)).toEqual([]);
    const middleware = join(dir, 'layers/base/middleware/auth.ts');
    const unsaved = new Linter({ configType: 'flat', cwd: dir });
    rmSync(middleware);
    expect(unsaved.verify('', [...parsers, plugin.configs.recommended], middleware)).toEqual([]);
  });

  it('computes the findings once for each loaded project', () => {
    const { dir } = createShadowedEslintProject();
    vi.mocked(shadowedFindings).mockClear();
    for (const [, path] of LOSERS) {
      lint(dir, join(dir, 'layers/base', path));
    }
    expect(shadowedFindings).toHaveBeenCalledOnce();
  });
});

describe('the shadowed rules with an accepted override', () => {
  it('are quiet for an override that the config accepts', () => {
    const { dir } = createShadowedEslintProject();
    writeFileSync(
      join(dir, 'layerscope.config.mjs'),
      "export default { layers: { web: { overrides: ['components/**', 'layouts/**'] } } };\n",
    );
    const reported = LOSERS.flatMap(([, path]) => lint(dir, join(dir, 'layers/base', path)));
    expect(reported.map(m => m.ruleId)).toEqual(
      LOSERS.slice(2).map(([rule]) => `layerscope/${rule}`),
    );
  });
});
