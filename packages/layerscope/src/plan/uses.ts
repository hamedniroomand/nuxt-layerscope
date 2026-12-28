import { ruleSeverity } from '#src/config/rules.ts';
import { createOwnerLookup } from '#src/nuxt/owner.ts';
import { componentName, namesOf } from '#src/rules/exposure.ts';
import { afterMoves } from '#src/suggest/plan.ts';
import type { Moved } from '#src/suggest/plan.ts';
import type { AnalyzeResult, Edge } from '#src/types.ts';
import { compareStrings } from '#src/utils/strings.ts';

import type { CrossUse, LayerUses } from './types.ts';

export interface ProjectUses {
  /** The uses that the rules of `check` see: they decide the config. */
  checked: Edge[];
  /** Uses that only `unused` sees: `nuxt.config`, modules, `typeof x`. */
  unchecked: Edge[];
  /** The checked uses as the analysis found them, in the same order. */
  found: Edge[];
  /**
   * Uses by URL that reach a file that moves and a file that stays. After the move the URL reaches
   * two layers, so no rule sees it. Only "take these too" reads them.
   */
  split: Edge[];
}

/** Whether the files that a use by URL reaches do not move together. */
function isSplit({ to, otherFiles, winner }: Edge, moved: Set<string>): boolean {
  if (otherFiles === undefined) {
    return false;
  }
  // With an override, the other winners are not known.
  return (
    (winner !== undefined && moved.has(winner)) ||
    new Set([to ?? '', ...otherFiles].map(file => moved.has(file))).size > 1
  );
}

/**
 * Every use of one file by another. A new kind of use (such as by URL) is added here.
 *
 * A use of an accepted override counts for the replaced file, because of the `overrides` of the
 * layer that wins. When the winner moves, that layer is another one, so the use counts for the
 * winner again.
 */
export function projectUses(result: AnalyzeResult, moved: Set<string>): ProjectUses {
  const ownerOf = createOwnerLookup(result.layers);
  const onWinner = (edges: Edge[]): Edge[] =>
    edges.map(edge => {
      const { winner, ...use } = edge;
      return winner !== undefined && moved.has(winner)
        ? { ...use, to: winner, toLayer: ownerOf(winner)?.name ?? null }
        : edge;
    });
  const together = result.urlEdges.filter(edge => !isSplit(edge, moved));
  const isChecked = (edge: Edge): boolean =>
    ruleSeverity(result.config, edge.kind === 'page' ? 'layer-page' : 'layer-server-route') !==
    'off';
  const found = [...result.edges, ...together.filter(edge => isChecked(edge))];
  const unread = together.filter(edge => !isChecked(edge));
  return {
    found,
    checked: onWinner(found),
    unchecked: onWinner([...result.extraEdges, ...result.typeEdges, ...unread]),
    split: result.urlEdges.filter(edge => isSplit(edge, moved)),
  };
}

export function allUses({
  checked,
  unchecked,
}: Pick<ProjectUses, 'checked' | 'unchecked'>): Edge[] {
  return [...checked, ...unchecked];
}

export function afterAll(edges: Edge[], moves: Map<string, Moved>): Edge[] {
  return edges.map(edge => afterMoves(edge, moves));
}

/** How many places the edge stands for. */
function places(edge: Edge): number {
  return 1 + (edge.sites?.length ?? 0);
}

/** The names that a use is known by, for the report. */
function labels(edge: Edge): string[] {
  if (edge.kind === 'component') {
    return [componentName(edge.symbol)];
  }
  if (edge.kind === 'server-route') {
    return [`${edge.method ?? ''} ${edge.symbol}`.trim()];
  }
  const names = namesOf(edge);
  return names.length > 0 ? names : [edge.symbol];
}

interface Crossing {
  edge: Edge;
  /** The layer on the far side of the new one. */
  other: string;
}

function byLayer(crossings: Crossing[], order: string[]): LayerUses[] {
  const layers = new Map<string, Map<string, number>>();
  for (const { edge, other } of crossings) {
    const symbols = layers.get(other) ?? new Map<string, number>();
    for (const name of labels(edge)) {
      symbols.set(name, (symbols.get(name) ?? 0) + places(edge));
    }
    layers.set(other, symbols);
  }
  return order.flatMap(layer => {
    const symbols = layers.get(layer);
    return symbols === undefined
      ? []
      : [
          {
            layer,
            symbols: [...symbols]
              .map(([name, uses]) => ({ name, uses }))
              .toSorted((a, b) => b.uses - a.uses || compareStrings(a.name, b.name)),
          },
        ];
  });
}

/** `before` and `after` are the same edges, so the report can name the files where they are now. */
function crossUses(before: Edge[], after: Edge[], name: string, both: Set<string>): CrossUse[] {
  const rows = new Map<string, CrossUse>();
  for (const [index, edge] of after.entries()) {
    const { fromLayer, toLayer } = edge;
    const other = fromLayer === name ? toLayer : toLayer === name ? fromLayer : null;
    if (toLayer === null || fromLayer === toLayer || other === null || !both.has(other)) {
      continue;
    }
    for (const symbol of labels(edge)) {
      const { file } = before[index];
      rows.set([fromLayer, toLayer, symbol, file].join('\0'), {
        fromLayer,
        toLayer,
        symbol,
        file,
      });
    }
  }
  // The new layer's side comes first: it is the one to cut.
  return [...rows.values()].toSorted(
    (a, b) =>
      Number(a.fromLayer !== name) - Number(b.fromLayer !== name) ||
      compareStrings(
        a.fromLayer === name ? a.toLayer : a.fromLayer,
        b.fromLayer === name ? b.toLayer : b.fromLayer,
      ) ||
      compareStrings(a.symbol, b.symbol) ||
      compareStrings(a.file, b.file),
  );
}

export interface Crossings {
  uses: LayerUses[];
  usedBy: LayerUses[];
  bothWays: CrossUse[];
}

export function crossingsOf(
  uses: ProjectUses,
  moves: Map<string, Moved>,
  name: string,
  order: string[],
): Crossings {
  const before = allUses(uses);
  const after = afterAll(before, moves);
  const out = after.flatMap(edge =>
    edge.fromLayer === name && edge.toLayer !== null && edge.toLayer !== name
      ? [{ edge, other: edge.toLayer }]
      : [],
  );
  const into = after.flatMap(edge =>
    edge.toLayer === name && edge.fromLayer !== name ? [{ edge, other: edge.fromLayer }] : [],
  );
  const users = new Set(into.map(crossing => crossing.other));
  const both = new Set(out.map(crossing => crossing.other).filter(layer => users.has(layer)));
  return {
    uses: byLayer(out, order),
    usedBy: byLayer(into, order),
    bothWays: crossUses(before, after, name, both),
  };
}
