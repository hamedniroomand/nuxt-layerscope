import { readFileSync } from 'node:fs';

import { Linter } from 'eslint';
import tseslint from 'typescript-eslint';
import vueParser from 'vue-eslint-parser';

import { REGISTRY_ONLY_RULES } from '#src/config/rules.ts';
import plugin from '#src/eslint/index.ts';

export const parsers: Linter.Config[] = [
  {
    files: ['**/*.vue'],
    languageOptions: { parser: vueParser, parserOptions: { parser: tseslint.parser } },
  },
  { files: ['**/*.{ts,js,mjs}'], languageOptions: { parser: tseslint.parser } },
];

export const SHADOWED_IDS = new Set(REGISTRY_ONLY_RULES.map(rule => `layerscope/${rule}`));

/** The messages of the shadowed rules for a file, with the recommended config. */
export function lint(cwd: string, file: string, extra: Linter.Config[] = []): Linter.LintMessage[] {
  return new Linter({ configType: 'flat', cwd })
    .verify(readFileSync(file, 'utf8'), [...parsers, plugin.configs.recommended, ...extra], file)
    .filter(message => message.fatal === true || SHADOWED_IDS.has(message.ruleId ?? ''));
}
