import { ruleSeverity } from '#src/config/rules.ts';
import { loadAliases } from '#src/nuxt/aliases.ts';
import type { Registry } from '#src/registry/schema.ts';
import { layerPackageNames } from '#src/resolve/layer-package.ts';
import { createOverrides } from '#src/rules/overrides.ts';
import type { Layer, LayerscopeConfig, Severity, TypeImports } from '#src/types.ts';

import type { ImportEnv } from './import-refs.ts';
import { knownComponents, knownIdentifiers } from './known-globals.ts';
import { urlRoutes } from './url-edges.ts';
import type { UrlEnv } from './url-edges.ts';

export interface AnalysisEnv extends ImportEnv, UrlEnv {
  identifiers: Set<string>;
  components: Set<string>;
  typeImports: TypeImports;
  unresolvedSeverity: Severity;
}

export interface AnalysisEnvInput {
  table: UrlEnv['table'];
  registry: Registry | null;
  ownerOf: UrlEnv['ownerOf'];
  buildDir: string;
  config: LayerscopeConfig;
  layers: Layer[];
  /** The config that decides which replaced file a use counts for, when it is not `config`. */
  overrideConfig?: LayerscopeConfig;
}

/**
 * What every file analysis needs: symbols, routes, aliases, layer package names, ownership, known
 * globals and the accepted overrides.
 */
export function createAnalysisEnv(input: AnalysisEnvInput): AnalysisEnv {
  const { table, registry, ownerOf, buildDir, config, layers } = input;
  return {
    table,
    urls: urlRoutes(registry),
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
