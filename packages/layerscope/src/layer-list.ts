import { isScoped } from '#src/config/allow.ts';
import { describePreset } from '#src/config/presets.ts';
import { DEFAULT_SEVERITY, ruleSeverity } from '#src/config/rules.ts';
import { layerStats } from '#src/devtools/stats.ts';
import { originLookup } from '#src/nuxt/layer-origin.ts';
import type { LayerOrigin } from '#src/nuxt/layer-origin.ts';
import type { AnalyzeResult, PresetName, RuleName, ScopedAllow, Severity } from '#src/types.ts';

export interface LayerRow {
  /** From 1, the highest. */
  priority: number;
  name: string;
  /** Relative to the project root. */
  root: string;
  from: LayerOrigin;
  files: number;
  refsIn: number;
  refsOut: number;
  /** `null`: the layer may use every layer. */
  allow: ({ layer: string } | ScopedAllow)[] | null;
  /** `null`: all of the layer is public. */
  expose: string[] | null;
  /** Files of other layers that this layer overrides; `null` without the registry. */
  replaces: number | null;
}

export interface LayerList {
  /** Highest priority first, in the order of Nuxt. */
  layers: LayerRow[];
  preset: { name: PresetName; base: string[] } | null;
  rules: Record<RuleName, Severity>;
}

/** The layers of a project, for `layerscope layers` and the MCP tool `layers`. */
export function layerList(result: AnalyzeResult): LayerList {
  const { config, replacedFiles } = result;
  const originOf = originLookup(result.rootDir);
  const layers = layerStats(result).map((stat, index): LayerRow => {
    const rule = config.layers?.[stat.name];
    return {
      priority: index + 1,
      name: stat.name,
      root: stat.root,
      // `layerStats` keeps the order of `result.layers`.
      from: originOf(result.layers[index]),
      files: stat.files,
      refsIn: stat.refsIn,
      refsOut: stat.refsOut,
      allow: rule?.allow?.map(entry => (isScoped(entry) ? entry : { layer: entry })) ?? null,
      expose: rule?.expose ?? null,
      replaces: replacedFiles === undefined ? null : (replacedFiles.get(stat.name) ?? 0),
    };
  });
  const rules = Object.fromEntries(
    (Object.keys(DEFAULT_SEVERITY) as RuleName[]).map(rule => [rule, ruleSeverity(config, rule)]),
  ) as LayerList['rules'];
  return { layers, preset: describePreset(config, result.layers), rules };
}
