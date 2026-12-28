import { analyze } from '#src/analyze/index.ts';
import type { AnalyzeOptions } from '#src/analyze/index.ts';
import { createBaseline, diffBaselines, keyOf } from '#src/baseline/index.ts';
import type { Baseline } from '#src/baseline/index.ts';
import { ruleSeverity } from '#src/config/rules.ts';
import type { AnalyzeResult, BaselineEntry, LayerscopeConfig } from '#src/types.ts';

import type { Rename } from './git.ts';
import { mapToBase } from './renames.ts';

export interface Comparison {
  options: AnalyzeOptions & { rootDir: string };
  base: string;
  /** The config file of the working tree, without the options of nuxt.config. */
  fileConfig: LayerscopeConfig;
  /** The analysis with the current config. */
  result: AnalyzeResult;
  renames: Map<string, Rename>;
  /** The errors with the current config, with their paths at the base. */
  current: Baseline;
  /** The baseline of the base. */
  committed: Baseline;
}

/**
 * Keeps only the entries of rules that `config` sets to `error`. `drift` uses the current config
 * for the base baseline and for the findings now. So a rule that a change moves from `warn` to
 * `error` counts on both sides.
 */
export function errorsOnly(baseline: Baseline, config: LayerscopeConfig): Baseline {
  return {
    ...baseline,
    entries: baseline.entries.filter(entry => ruleSeverity(config, entry.rule) === 'error'),
  };
}

/** The errors with `config` that neither the config now nor the baseline of the base covers. */
export async function hiddenBy(
  config: LayerscopeConfig,
  input: Comparison,
): Promise<BaselineEntry[]> {
  const { options, renames, current, committed } = input;
  const result = await analyze({ ...options, config, prepare: false, baseline: undefined });
  const mapped = mapToBase(result.findings, renames, options.rootDir, result.layers);
  const before = errorsOnly(createBaseline(mapped.findings, options.rootDir), config);
  const notBase = new Map(
    diffBaselines(committed, before).added.map(entry => [keyOf(entry), entry.count ?? 1]),
  );
  return diffBaselines(current, before).added.flatMap(entry => {
    const count = Math.min(entry.count ?? 1, notBase.get(keyOf(entry)) ?? 0);
    return count === 0 ? [] : [mapped.today({ ...entry, count })];
  });
}
