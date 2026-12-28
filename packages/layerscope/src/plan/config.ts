import { relative } from 'pathe';

import { allowedLayers } from '#src/config/allow.ts';
import { applyPreset } from '#src/config/presets.ts';
import { componentName, isNameEntry, namesOf } from '#src/rules/exposure.ts';
import { isAllowed } from '#src/rules/layer-boundary.ts';
import { isExposed } from '#src/rules/layer-internal.ts';
import type { AllowEntry, AnalyzeResult, Edge, Layer, LayerscopeConfig } from '#src/types.ts';
import { compareStrings } from '#src/utils/strings.ts';

import type { LayerEntry, LayerPlan } from './types.ts';

interface Input {
  result: AnalyzeResult;
  target: Layer;
  /** The checked uses, before and after the move, in the same order. */
  before: Edge[];
  after: Edge[];
}

/** Drops each entry that the uses pass without, so that each one left is needed. */
function smallest(entries: string[], covers: (entries: string[]) => boolean): string[] {
  let kept = entries;
  for (const entry of entries) {
    const without = kept.filter(other => other !== entry);
    if (covers(without)) {
      kept = without;
    }
  }
  return kept;
}

/** The names of a use as `expose` entries. A use that no name covers gets the path of the file. */
function entriesFor(edge: Edge, layer: Layer): string[] {
  const names = namesOf(edge).map(name => (edge.kind === 'component' ? componentName(name) : name));
  return names.length > 0 && names.every(name => isNameEntry(name))
    ? names
    : [relative(layer.root, edge.to ?? '')];
}

/** The entries that `expose` of the layer needs, on top of `known`, for these uses. */
function exposeFor(edges: Edge[], layer: Layer, known: string[], layers: Layer[]): string[] {
  const covers = (entries: string[]): boolean =>
    edges.every(edge =>
      isExposed(edge, { layers: { [layer.name]: { expose: [...known, ...entries] } } }, layers),
    );
  const added = new Set(edges.flatMap(edge => entriesFor(edge, layer)));
  return smallest([...added].toSorted(compareStrings), covers);
}

/** The edges from one layer into another. */
function crossing(edges: Edge[]): Edge[] {
  return edges.filter(edge => edge.toLayer !== null && edge.toLayer !== edge.fromLayer);
}

function newEntry(input: Input, layers: Layer[]): LayerEntry {
  const { target, after } = input;
  const cross = crossing(after);
  const needed = new Set(
    cross.flatMap(edge => (edge.fromLayer === target.name ? [edge.toLayer] : [])),
  );
  const into = cross.filter(edge => edge.toLayer === target.name);
  const declaresPaths = Object.values(input.result.config.layers ?? {}).some(
    rule => rule.path !== undefined,
  );
  return {
    ...(declaresPaths ? { path: `layers/${target.name}` } : {}),
    allow: layers.map(layer => layer.name).filter(name => needed.has(name)),
    expose: exposeFor(into, target, [], layers),
  };
}

/** The `allow` entries that layer `name` needs for its uses of the new layer and of moved files. */
function missingAllow(input: Input, name: string, layers: Layer[]): AllowEntry[] {
  const allow = input.result.config.layers?.[name]?.allow;
  if (allow === undefined) {
    return [];
  }
  const touched = input.after.filter(
    edge =>
      edge.fromLayer === name &&
      edge.toLayer === input.target.name &&
      !isAllowed(edge, allow, layers),
  );
  return [...new Set(touched.map(edge => edge.toLayer ?? ''))];
}

/** Existing layers that must expose more: what the new layer uses from them. */
function exposeEntries(input: Input, layers: Layer[]): Record<string, LayerEntry> {
  const entries: Record<string, LayerEntry> = {};
  for (const layer of input.result.layers) {
    const expose = input.result.config.layers?.[layer.name]?.expose;
    if (expose === undefined) {
      continue;
    }
    const hidden = input.after.filter(
      edge =>
        edge.fromLayer === input.target.name &&
        edge.toLayer === layer.name &&
        !isExposed(edge, input.result.config, layers),
    );
    const added = exposeFor(hidden, layer, expose, layers);
    if (added.length > 0) {
      entries[layer.name] = { expose: [...expose, ...added] };
    }
  }
  return entries;
}

/**
 * The layers whose `allow` must be written: a preset fills the others again after the move, so
 * what it gives then counts.
 */
function allowEntries(
  input: Input,
  layers: Layer[],
  entries: Record<string, LayerEntry>,
): Record<string, LayerEntry> {
  const declared: LayerscopeConfig = { ...input.result.declaredConfig };
  const merged = { ...declared.layers };
  for (const [name, entry] of Object.entries(entries)) {
    merged[name] = { ...merged[name], ...entry };
  }
  const applied = applyPreset({ ...declared, layers: merged }, layers);
  const result: Record<string, LayerEntry> = {};
  for (const { name } of input.result.layers) {
    const current = input.result.config.layers?.[name]?.allow;
    if (current === undefined) {
      continue;
    }
    const required = [...current, ...missingAllow(input, name, layers)];
    const given = applied.layers?.[name]?.allow;
    const kept = new Set(given === undefined ? [] : given.map(entry => JSON.stringify(entry)));
    if (given !== undefined && required.some(entry => !kept.has(JSON.stringify(entry)))) {
      result[name] = { allow: required };
    }
  }
  return result;
}

/** Dependencies that the config accepts although `check` reports them now. */
function acceptedOf(input: Input, config: Record<string, LayerEntry>): LayerPlan['accepted'] {
  const pairs = new Map<string, LayerPlan['accepted'][number]>();
  for (const [index, edge] of input.after.entries()) {
    const old = input.before[index];
    const allow = input.result.config.layers?.[old.fromLayer]?.allow;
    const listed = config[edge.fromLayer]?.allow;
    if (
      allow === undefined ||
      isAllowed(old, allow, input.result.layers) ||
      listed === undefined ||
      !allowedLayers(listed).includes(edge.toLayer ?? '')
    ) {
      continue;
    }
    const pair = { fromLayer: edge.fromLayer, toLayer: edge.toLayer ?? '' };
    pairs.set(`${pair.fromLayer}\0${pair.toLayer}`, pair);
  }
  return [...pairs.values()];
}

/** The smallest `allow` and `expose` that make `check` pass after the move. */
export function planConfig(input: Input): Pick<LayerPlan, 'config' | 'accepted'> {
  const layers = [...input.result.layers, input.target];
  const exposed = exposeEntries(input, layers);
  const own = { [input.target.name]: newEntry(input, layers) };
  const allowed = allowEntries(input, layers, { ...exposed, ...own });
  const config: Record<string, LayerEntry> = { ...own };
  for (const { name } of input.result.layers) {
    const entry = { ...allowed[name], ...exposed[name] };
    if (Object.keys(entry).length > 0) {
      config[name] = entry;
    }
  }
  return { config, accepted: acceptedOf(input, config) };
}
