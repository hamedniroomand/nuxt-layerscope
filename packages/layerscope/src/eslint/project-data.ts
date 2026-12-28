import { createAnalysisEnv } from '#src/analyze/analysis-env.ts';
import type { AnalysisEnv } from '#src/analyze/file-analysis.ts';
import { applyPreset } from '#src/config/effective.ts';
import { REGISTRY_ONLY_RULES } from '#src/config/rules.ts';
import { createOwnerLookup } from '#src/nuxt/owner.ts';
import { tableFromRegistry } from '#src/registry/read.ts';
import type { Registry } from '#src/registry/schema.ts';
import type { Layer, LayerscopeConfig } from '#src/types.ts';

import type { ShadowedByFile } from './shadowed.ts';
import { shadowedByFile } from './shadowed.ts';

/** What the rules read, made once for each loaded project. */
export interface ProjectData {
  config: LayerscopeConfig;
  env: AnalysisEnv;
  layers: Layer[];
  shadowed: ShadowedByFile;
}

export function projectData(
  registry: Registry,
  config: LayerscopeConfig,
  layers: Layer[],
  buildDir: string,
): ProjectData {
  const table = tableFromRegistry(registry, buildDir);
  // Every finding is computed; ESLint's own rule severities decide what is reported.
  const lintConfig: LayerscopeConfig = {
    ...config,
    rules: {
      ...config.rules,
      'layer-boundary': 'error',
      'layer-internal': 'error',
      'unresolved-reference': 'warn',
      ...Object.fromEntries(REGISTRY_ONLY_RULES.map(rule => [rule, 'warn'])),
    },
  };
  const env = createAnalysisEnv({
    table,
    registry,
    ownerOf: createOwnerLookup(layers),
    buildDir,
    config: lintConfig,
    layers,
    // `check` picks the replaced file of a use with the preset, so the lint rules do too.
    overrideConfig: applyPreset(lintConfig, layers),
  });
  const shadowed = shadowedByFile(registry, env.ownerOf, lintConfig);
  return { config: lintConfig, env, layers, shadowed };
}
