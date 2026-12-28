import { ruleSeverity } from '#src/config/rules.ts';
import { loadAliases } from '#src/nuxt/aliases.ts';
import type { OwnerLookup } from '#src/nuxt/owner.ts';
import type { SymbolTable } from '#src/nuxt/symbols.ts';
import type { Registry } from '#src/registry/schema.ts';
import { layerPackageNames } from '#src/resolve/layer-package.ts';
import { createOverrides } from '#src/rules/overrides.ts';
import type { Layer, LayerscopeConfig } from '#src/types.ts';

import type { AnalysisEnv } from './file-analysis.ts';
import { knownComponents, knownIdentifiers } from './known-globals.ts';

export interface AnalysisEnvInput {
  table: SymbolTable;
  registry: Registry | null;
  ownerOf: OwnerLookup;
  buildDir: string;
  config: LayerscopeConfig;
  layers: Layer[];
  /** The config that decides which replaced file a use counts for, when it is not `config`. */
  overrideConfig?: LayerscopeConfig;
}

/**
 * What every file analysis needs: symbols, aliases, layer package names, ownership, known globals
 * and the accepted overrides.
 */
export function createAnalysisEnv(input: AnalysisEnvInput): AnalysisEnv {
  const { table, registry, ownerOf, buildDir, config, layers } = input;
  return {
    table,
    overrides: createOverrides(input.overrideConfig ?? config, registry, ownerOf, layers),
    aliases: loadAliases(buildDir),
    buildDir,
    layerPackages: layerPackageNames(layers),
    ownerOf,
    identifiers: knownIdentifiers(config.globals ?? []),
    components: knownComponents(config.globals ?? []),
    typeImports: config.typeImports ?? 'check',
    unresolvedSeverity: ruleSeverity(config, 'unresolved-reference'),
  };
}
