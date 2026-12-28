/** What a layer may use: the one rule set of the MCP tool `can_use` and of `symbols`. */
import { existsSync } from 'node:fs';

import { contextOf, CONTEXTS } from '#src/analyze/files.ts';
import { fullLayers, scopedEntries } from '#src/config/allow.ts';
import { LayerscopeError } from '#src/errors.ts';
import { createOwnerLookup } from '#src/nuxt/owner.ts';
import type { SymbolTarget } from '#src/nuxt/symbols.ts';
import { edgeStatus } from '#src/rules/edge-status.ts';
import type { EdgeStatus } from '#src/rules/edge-status.ts';
import { componentName } from '#src/rules/exposure.ts';
import type { AllowEntry, AnalyzeResult, Edge, Layer, ScopedAllow } from '#src/types.ts';

/** Every status a result can have; the same words as `why` and the graph use, plus `partial`. */
export const STATUSES = [
  'same-layer',
  'external',
  'unrestricted',
  'allowed',
  'partial',
  'not-allowed',
  'not-exposed',
] as const;

export const SYMBOL_KINDS = ['component', 'auto-import', 'layout', 'middleware'] as const;

export type SymbolKind = (typeof SYMBOL_KINDS)[number];

export interface From {
  layer: Layer;
  /** Absolute; `null` when the caller named the layer. */
  file: string | null;
}

export interface Found {
  kind: SymbolKind;
  /** One file for all but a component, which can have more (see `ComponentMap`). */
  targets: SymbolTarget[];
}

/** A name with a dir or a source extension is a file, also one that is not written yet. */
const PATH_LIKE = /[\\/]|\.(?:vue|[cm]?[jt]sx?)$/u;

export function layerNamed(result: AnalyzeResult, name: string): Layer | undefined {
  return result.layers.find(layer => layer.name === name);
}

/** `resolveFile` makes the path absolute; the CLI and MCP have their own base dir for it. */
export function resolveFrom(
  input: string,
  result: AnalyzeResult,
  resolveFile: (input: string, layers: Layer[]) => string,
): From {
  const named = layerNamed(result, input);
  if (named !== undefined) {
    return { layer: named, file: null };
  }
  const file = input === '' ? '' : resolveFile(input, result.layers);
  // Without the check, a mistyped layer name is a file in the root dir, so it is the root layer.
  const isFile = file !== '' && (PATH_LIKE.test(input) || existsSync(file));
  const layer = isFile ? createOwnerLookup(result.layers)(file) : null;
  if (layer === null) {
    const known = result.layers.map(candidate => candidate.name).join(', ');
    throw new LayerscopeError(`"${input}" is not a layer or a file in a layer. Layers: ${known}`);
  }
  return { layer, file };
}

/**
 * The component or auto-import that a name means. An exact name wins over another spelling of a
 * component, so an auto-import `cartSummary` is not taken for `CartSummary`.
 */
export function findSymbol(name: string, from: From, result: AnalyzeResult): Found | undefined {
  const { components, imports } = result.symbols;
  const exact = components.get(name);
  if (exact !== undefined) {
    return { kind: 'component', targets: exact };
  }
  const contexts = from.file === null ? CONTEXTS : [contextOf(from.file, from.layer)];
  for (const context of contexts) {
    const target = imports[context].get(name);
    if (target !== undefined) {
      return { kind: 'auto-import', targets: [target] };
    }
  }
  const wanted = componentName(name);
  const spelled = [...components].find(([key]) => componentName(key) === wanted);
  return spelled === undefined ? undefined : { kind: 'component', targets: spelled[1] };
}

/** A layout or a named route middleware. Callers try a layer of that name first. */
export function findNamedFile(name: string, result: AnalyzeResult): Found | undefined {
  const layout = result.symbols.layouts?.get(name);
  if (layout !== undefined) {
    return { kind: 'layout', targets: [layout] };
  }
  const middleware = result.symbols.middleware?.get(name);
  return middleware === undefined ? undefined : { kind: 'middleware', targets: [middleware] };
}

export interface SymbolCheck {
  edge: Edge;
  owner: Layer | null;
  status: EdgeStatus;
  allowed: boolean;
}

export interface SymbolAccess extends SymbolCheck {
  /** The use of each file of the symbol. */
  edges: Edge[];
}

/** What the rules of `check` say about a use of the symbol from `from`. */
export function checkSymbol(
  name: string,
  { kind, targets }: Found,
  from: From,
  result: AnalyzeResult,
): SymbolAccess {
  const ownerOf = createOwnerLookup(result.layers);
  const checks = targets.map(target => {
    const owner = target.file === null ? null : ownerOf(target.file);
    const direct: Edge = {
      file: from.file ?? '',
      line: 1,
      column: 1,
      kind,
      symbol: name,
      fromLayer: from.layer.name,
      to: owner === null ? null : target.file,
      toLayer: owner?.name ?? null,
      external: owner === null ? (target.module ?? 'unknown') : null,
    };
    // As for an edge of `check`: a use of an accepted override counts for the replaced layer.
    const moved = result.redirect?.(direct);
    const edge: Edge = { ...direct, ...moved };
    const status = edgeStatus(edge, result.config, result.layers);
    const allowed = status !== 'not-allowed' && status !== 'not-exposed';
    const used = moved ? (layerNamed(result, moved.toLayer) ?? owner) : owner;
    return { edge, owner: used, status, allowed };
  });
  // A use of a component depends on each of its files, so the first file that is not allowed decides.
  const decides = checks.find(check => !check.allowed) ?? checks[0];
  return { ...decides, edges: checks.map(check => check.edge) };
}

export function reasonOf({ status, edge }: SymbolCheck, result: AnalyzeResult): string {
  const word: string = status;
  const { fromLayer, toLayer } = edge;
  const allow = result.config.layers?.[fromLayer]?.allow;
  const expose = result.config.layers?.[toLayer ?? '']?.expose;
  switch (word) {
    case 'same-layer':
      return 'Same layer: always allowed.';
    case 'external':
      return 'A package or a virtual module: always allowed.';
    case 'unrestricted':
      return `Layer "${fromLayer}" has no allow list, so it may use every layer.`;
    case 'allowed':
      return `Layer "${fromLayer}" may use layer "${toLayer}".`;
    case 'not-exposed':
      return `Layer "${toLayer}" keeps "${edge.symbol}" internal: it exposes only ${(expose ?? []).join(', ') || 'nothing'}. Use one of those, or ask the owner of the layer. Do not widen expose or allow unless the user says the dependency is intended.`;
    default:
      return `Layer "${fromLayer}" may not use layer "${toLayer}": its allow list is ${
        allow?.length === 0 ? 'empty' : JSON.stringify(allow)
      }. Move the symbol to a layer both may use, or ask the user before changing allow.`;
  }
}

type LayerStatus = 'same-layer' | 'unrestricted' | 'allowed' | 'partial' | 'not-allowed';

function layerStatus(
  same: boolean,
  allow: AllowEntry[] | undefined,
  toName: string,
  scoped: ScopedAllow | undefined,
): LayerStatus {
  if (same) {
    return 'same-layer';
  }
  if (allow === undefined) {
    return 'unrestricted';
  }
  if (fullLayers(allow).includes(toName)) {
    return 'allowed';
  }
  return scoped === undefined ? 'not-allowed' : 'partial';
}

function layerReason(
  status: LayerStatus,
  from: string,
  toName: string,
  scoped: ScopedAllow | undefined,
  exposed: string[] | null,
): string {
  const only = exposed === null ? '' : `, but only what it exposes: ${exposed.join(', ')}`;
  const reasons: Record<LayerStatus, string> = {
    'same-layer': 'Same layer: always allowed.',
    unrestricted: `Layer "${from}" has no allow list, so it may use every layer${only}.`,
    allowed: `Layer "${from}" may use layer "${toName}"${only}.`,
    partial: `Layer "${from}" may use only ${scoped?.only.join(', ') ?? ''} from layer "${toName}".`,
    'not-allowed': `Layer "${from}" may not use layer "${toName}". Ask the user before changing allow.`,
  };
  return reasons[status];
}

/** What `from` may use of a whole layer. */
export function checkLayer(from: From, toName: string, result: AnalyzeResult): object {
  const allow = result.config.layers?.[from.layer.name]?.allow;
  const scoped = scopedEntries(allow ?? []).find(entry => entry.layer === toName);
  const exposed = result.config.layers?.[toName]?.expose ?? null;
  const status = layerStatus(from.layer.name === toName, allow, toName, scoped);
  return {
    allowed: status === 'same-layer' || status === 'unrestricted' || status === 'allowed',
    status,
    reason: layerReason(status, from.layer.name, toName, scoped, exposed),
    from: { layer: from.layer.name, ...(from.file === null ? {} : { file: from.file }) },
    to: { layer: toName, kind: 'layer' },
    only: scoped?.only ?? null,
    exposed,
  };
}
