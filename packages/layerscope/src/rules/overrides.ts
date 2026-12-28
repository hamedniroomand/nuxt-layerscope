/**
 * The overrides that the config declares with `overrides` and `overridable`: which replaced files
 * are accepted, and which file a use of an accepted override counts for.
 */
import { isAbsolute } from 'pathe';

import type { OwnerLookup } from '#src/nuxt/owner.ts';
import type { Registry, ShadowedFile } from '#src/registry/schema.ts';
import type { Edge, Layer, LayerscopeConfig, ReferenceKind } from '#src/types.ts';
import { isMissing, realPath } from '#src/utils/fs.ts';

import { edgeStatus } from './edge-status.ts';
import { componentName, coversEdge, edgeName, isNameEntry } from './exposure.ts';

export type ReplacedKind =
  | 'component'
  | 'auto-import'
  | 'layout'
  | 'middleware'
  | 'page'
  | 'server-route';

export interface Replaced {
  kind: ReplacedKind;
  name: string;
  /** The file that Nuxt does not use, and the layer that owns it. */
  file: string;
  from: Layer;
  /** The file that Nuxt uses instead, and its layer: `null` for a library. */
  target: string;
  to: Layer | null;
}

export type Verdict = 'accepted' | 'reported' | 'forbidden';

/** Pages and server routes have no name: a glob names them, and a use by URL names no file name. */
function isUnnamed(kind: ReplacedKind): boolean {
  return kind === 'page' || kind === 'server-route';
}

/** Whether the entries of a key cover a file of the layer that has the key. */
function lists(
  entries: string[],
  { kind, name }: Pick<Replaced, 'kind' | 'name'>,
  file: string,
  layer: Layer,
): boolean {
  const unnamed = isUnnamed(kind);
  const reference: ReferenceKind = unnamed ? 'auto-import' : kind;
  const edge: Edge = {
    file: '',
    line: 1,
    column: 1,
    kind: reference,
    symbol: name,
    fromLayer: '',
    to: file,
    toLayer: layer.name,
    external: null,
  };
  const usable = unnamed ? entries.filter(entry => !isNameEntry(entry)) : entries;
  return coversEdge(usable, edge, layer.root);
}

/**
 * What the config says about a replaced file. The owner of the file has the last word: with
 * `overridable`, only that list counts. The keys are about other layers, so they say nothing on two
 * files of one layer, or on a winner that no layer owns.
 */
export function verdictOf(config: LayerscopeConfig, replaced: Replaced): Verdict {
  const { from, to, file, target } = replaced;
  if (to === null || to.name === from.name) {
    return 'reported';
  }
  const overridable = config.layers?.[from.name]?.overridable;
  if (overridable !== undefined) {
    return lists(overridable, replaced, file, from) ? 'accepted' : 'forbidden';
  }
  const overrides = config.layers?.[to.name]?.overrides ?? [];
  return lists(overrides, replaced, target, to) ? 'accepted' : 'reported';
}

interface Winner {
  kind: ReplacedKind;
  name: string;
  target: string;
  layer: Layer;
}

/** The files of the registry that a file of a layer replaces, with the layer of each winner. */
function replacements(
  registry: Registry,
  ownerOf: OwnerLookup,
): { winner: Winner; file: string; from: Layer | null }[] {
  const kinds: [ReplacedKind, ShadowedFile[]][] = [
    ['component', registry.shadowedComponents],
    ['layout', registry.shadowedLayouts],
    ['middleware', registry.shadowedMiddleware],
    ['page', registry.shadowedPages],
    ['server-route', registry.shadowedServerRoutes],
    ['auto-import', registry.shadowedImports],
    ['auto-import', registry.shadowedServerImports],
  ];
  return kinds.flatMap(([kind, entries]) =>
    entries.flatMap(entry => {
      // A file that is gone since the registry was written replaces nothing.
      if (!isAbsolute(entry.shadowedBy) || isMissing(entry.shadowedBy) || isMissing(entry.file)) {
        return [];
      }
      const target = realPath(entry.shadowedBy);
      const file = realPath(entry.file);
      const layer = ownerOf(target);
      const from = ownerOf(file);
      return layer === null || layer.name === from?.name
        ? []
        : [{ winner: { kind, name: entry.name, target, layer }, file, from }];
    }),
  );
}

/** A note for each `overrides` entry that replaces nothing, for example after a rename. */
export function overrideNotes(
  config: LayerscopeConfig,
  registry: Registry,
  ownerOf: OwnerLookup,
): string[] {
  const winners = replacements(registry, ownerOf).map(({ winner }) => winner);
  return Object.entries(config.layers ?? {}).flatMap(([name, rule]) =>
    (rule.overrides ?? [])
      .filter(
        entry =>
          !winners.some(
            winner =>
              winner.layer.name === name && lists([entry], winner, winner.target, winner.layer),
          ),
      )
      .map(
        entry =>
          `layers.${name}.overrides: "${entry}" replaces nothing, because no file of layer "${name}" that it matches overrides a file of another layer.`,
      ),
  );
}

interface Candidate {
  file: string;
  layer: string;
}

/** Where a use of a file that wins an accepted override goes. */
export interface UseTarget {
  to: string;
  toLayer: string;
  /** The file that Nuxt uses for the use. */
  winner: string;
}

/** A use as far as its target goes: no place in a file. */
export type Use = Pick<Edge, 'kind' | 'symbol' | 'fromLayer' | 'to' | 'toLayer'>;

export interface Overrides {
  /** Changes when a use can get another target, so cached file analyses are dropped. */
  key: string;
  redirect: (use: Use) => UseTarget | null;
}

function keyOf(kind: ReplacedKind, winner: string, name: string): string {
  if (isUnnamed(kind)) {
    return `${kind}\0${winner}`;
  }
  return `${kind}\0${winner}\0${kind === 'component' ? componentName(name) : name}`;
}

/** How code uses the name. A path import names a file, so it has no kind. */
function usedKind({ kind, symbol }: Use): ReplacedKind | null {
  if (kind === 'component' || symbol.startsWith('#components:')) {
    return 'component';
  }
  if (kind === 'import') {
    return symbol.startsWith('#imports:') ? 'auto-import' : null;
  }
  return kind;
}

/** The accepted replaced files of each winner and name, in the priority order of their layers. */
function acceptedFiles(
  config: LayerscopeConfig,
  registry: Registry,
  ownerOf: OwnerLookup,
  layers: Layer[],
): Map<string, Candidate[]> {
  const order = new Map(layers.map((layer, index) => [layer.name, index]));
  const accepted = replacements(registry, ownerOf)
    .flatMap(({ winner, file, from }) => {
      if (from === null) {
        return [];
      }
      const { kind, name, target, layer: to } = winner;
      const verdict = verdictOf(config, { kind, name, file, from, target, to });
      return verdict === 'accepted' ? [{ key: keyOf(kind, target, name), file, from }] : [];
    })
    .toSorted((a, b) => (order.get(a.from.name) ?? 0) - (order.get(b.from.name) ?? 0));
  const files = new Map<string, Candidate[]>();
  for (const { key, file, from } of accepted) {
    files.set(key, [...(files.get(key) ?? []), { file, layer: from.name }]);
  }
  return files;
}

/**
 * A use of the winner of an accepted override counts for the replaced file: of the layer of the use
 * when it has one, else of the layer with the highest priority that may be used. With no such
 * file, and in the layer of the winner, the use stays on the winner. `config` has the preset.
 */
export function createOverrides(
  config: LayerscopeConfig,
  registry: Registry | null,
  ownerOf: OwnerLookup,
  layers: Layer[],
): Overrides {
  const files =
    registry === null
      ? new Map<string, Candidate[]>()
      : acceptedFiles(config, registry, ownerOf, layers);
  const mayUse = (use: Use, { file, layer }: Candidate): boolean => {
    const edge = { file: '', line: 1, column: 1, external: null, ...use };
    const status = edgeStatus({ ...edge, to: file, toLayer: layer }, config, layers);
    return status !== 'not-allowed' && status !== 'not-exposed';
  };
  return {
    key: files.size === 0 ? '' : JSON.stringify([[...files], config.layers]),
    redirect: (use): UseTarget | null => {
      const kind = usedKind(use);
      if (kind === null || use.to === null || use.toLayer === use.fromLayer) {
        return null;
      }
      const candidates = files.get(keyOf(kind, use.to, edgeName(use))) ?? [];
      const picked =
        candidates.find(candidate => candidate.layer === use.fromLayer) ??
        candidates.find(candidate => mayUse(use, candidate));
      return picked === undefined
        ? null
        : { to: picked.file, toLayer: picked.layer, winner: use.to };
    },
  };
}
