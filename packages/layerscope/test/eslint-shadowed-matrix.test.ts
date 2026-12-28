import type { Linter } from 'eslint';
import { describe, expect, it } from 'vite-plus/test';

import { analyze } from '#src/analyze/index.ts';
import { REGISTRY_ONLY_RULES } from '#src/config/rules.ts';
import { lint, SHADOWED_IDS } from '#test/eslint-shadowed-lint.ts';
import { MATRIX_ROOT } from '#test/fixtures.ts';

describe('the eslint plugin and check on the matrix fixture', () => {
  it('report the same shadowed findings', async () => {
    const result = await analyze({ rootDir: MATRIX_ROOT, source: 'registry' });
    const found = result.findings.filter(f => REGISTRY_ONLY_RULES.includes(f.rule));
    const checked = found.map(f => `${f.rule} ${f.file} ${f.message}`);
    // The winners are linted too, and the files of layers outside the root need `root`.
    const files = new Set([...result.files, ...found.flatMap(f => [f.file, f.target ?? f.file])]);
    const root: Linter.Config = {
      rules: Object.fromEntries(
        [...SHADOWED_IDS].map(id => [id, ['warn', { root: MATRIX_ROOT }] as const]),
      ) as Linter.RulesRecord,
    };
    // ESLint ignores node_modules by default, and one component of the fixture loses there.
    const unignore: Linter.Config = { ignores: ['!**/node_modules/'] };
    const linted = [...files]
      .filter(file => /\.(?:vue|ts|js|mjs)$/u.test(file))
      .flatMap(file =>
        lint('/', file, [unignore, root]).map(m => `${m.ruleId?.slice(11)} ${file} ${m.message}`),
      );
    expect(new Set(found.map(f => f.rule))).toEqual(new Set(REGISTRY_ONLY_RULES));
    expect(linted.toSorted()).toEqual(checked.toSorted());
  });
});
