import type { AliasMap } from '#src/nuxt/aliases.ts';
import type { OwnerLookup } from '#src/nuxt/owner.ts';
import type { SymbolTable, SymbolTarget } from '#src/nuxt/symbols.ts';
import type { LayerPackages } from '#src/resolve/layer-package.ts';
import { resolveSpecifier } from '#src/resolve/specifier.ts';
import type { Overrides, Use } from '#src/rules/overrides.ts';
import type { ImportRef } from '#src/scan/types.ts';
import type { Context, Edge } from '#src/types.ts';

export interface ImportTarget {
  to: string | null;
  /** Package or virtual module, used when no layer owns `to`. */
  external: string | null;
}

/** The target of an edge to the file of a symbol. */
export function edgeTarget({ file, module }: SymbolTarget): ImportTarget {
  return { to: file, external: module };
}

/**
 * Where a use of `target` goes: the file, its layer, or the package. This is the one place that
 * gives an edge its target, so an accepted override moves the use for every reader of the edges.
 */
export function locateUse(
  env: { ownerOf: OwnerLookup; overrides: Overrides },
  use: Pick<Use, 'kind' | 'symbol' | 'fromLayer'>,
  target: ImportTarget,
): Pick<Edge, 'to' | 'toLayer' | 'external' | 'winner'> {
  // Ownership first: a layer installed from npm owns its files under node_modules.
  const layer = target.to === null ? null : env.ownerOf(target.to);
  if (layer === null) {
    const to = target.external === null ? target.to : null;
    return { to, toLayer: null, external: target.external ?? 'unknown' };
  }
  const found = { to: target.to, toLayer: layer.name };
  return { ...(env.overrides.redirect({ ...use, ...found }) ?? found), external: null };
}

export type ImportOutcome =
  | { resolved: true; symbol: string; target: ImportTarget; names?: string[] }
  | { resolved: false; message: string };

export interface ImportEnv {
  table: SymbolTable;
  aliases: AliasMap;
  buildDir: string;
  /** The package names of the layers, so an import by one of them resolves to a file. */
  layerPackages: LayerPackages;
}

/** The files that a name of a virtual module stands for: one for an auto-import, one or more for a component. */
type VirtualLookup = (name: string) => SymbolTarget[] | undefined;

function virtualModule(
  specifier: string,
  context: Context,
  table: SymbolTable,
): VirtualLookup | null {
  if (specifier === '#imports') {
    return name => {
      const target = table.imports[context].get(name);
      return target === undefined ? undefined : [target];
    };
  }
  return specifier === '#components'
    ? (name): SymbolTarget[] | undefined => table.components.get(name)
    : null;
}

/** `#imports` and `#components` are resolved by name through the symbol table. */
export function resolveImportRef(
  ref: ImportRef,
  file: string,
  context: Context,
  env: ImportEnv,
): ImportOutcome[] {
  const virtual = virtualModule(ref.specifier, context, env.table);
  if (virtual !== null) {
    return ref.names.flatMap((name): ImportOutcome[] => {
      const targets = virtual(name);
      return targets === undefined
        ? [{ resolved: false, message: `"${name}" is not exported by ${ref.specifier}` }]
        : targets.map(target => ({
            resolved: true,
            symbol: `${ref.specifier}:${name}`,
            target: { to: target.file, external: target.module },
          }));
    });
  }
  const resolution = resolveSpecifier(
    ref.specifier,
    file,
    env.aliases,
    env.buildDir,
    env.layerPackages,
    ref,
  );
  if (resolution.kind === 'missing') {
    return [{ resolved: false, message: `Cannot resolve import "${ref.specifier}"` }];
  }
  const target =
    resolution.kind === 'file'
      ? { to: resolution.file, external: resolution.module }
      : { to: null, external: resolution.module };
  return [{ resolved: true, symbol: ref.specifier, target, names: ref.names }];
}

/** The auto-imports that a name stands for in these contexts: one for each different target. */
export function lookupAutoImports(
  table: SymbolTable,
  contexts: Context[],
  name: string,
): SymbolTarget[] {
  const found = new Map<string, SymbolTarget>();
  for (const context of contexts) {
    const target = table.imports[context].get(name);
    if (target !== undefined) {
      found.set(`${target.file}\0${target.module}`, target);
    }
  }
  return [...found.values()];
}

const VIRTUAL_MODULES = new Set(['#imports', '#components']);

/**
 * What an import stands for. A virtual module (`#imports`, `#components`) is looked up in each
 * context of the file, so an extra file that imports a server name gets it; the same target is
 * kept once. A path is resolved once, in the first context: the file's own context.
 */
export function outcomesOf(
  ref: ImportRef,
  file: string,
  contexts: Context[],
  env: ImportEnv,
): ImportOutcome[] {
  const found = new Map<string, ImportOutcome>();
  for (const context of VIRTUAL_MODULES.has(ref.specifier) ? contexts : contexts.slice(0, 1)) {
    for (const outcome of resolveImportRef(ref, file, context, env)) {
      const key = outcome.resolved
        ? `${outcome.symbol}\0${outcome.target.to}\0${outcome.target.external}`
        : `\0${outcome.message}`;
      if (!found.has(key)) {
        found.set(key, outcome);
      }
    }
  }
  return [...found.values()];
}

/**
 * A type-only statement, or for a virtual module such as `#imports` (one outcome for each name,
 * in the symbol as `#imports:Name`) a name that only a `type` keyword brings in.
 */
export function isIgnored(ref: ImportRef, symbol: string): boolean {
  return ref.typeOnly || ref.typeNames.some(name => symbol === `${ref.specifier}:${name}`);
}
