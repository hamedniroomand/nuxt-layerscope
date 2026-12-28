import { relative } from 'pathe';

import { checkSymbol, SYMBOL_KINDS } from '#src/access.ts';
import type { Found, From, SymbolKind } from '#src/access.ts';
import { contextOf, CONTEXTS } from '#src/analyze/files.ts';
import { createOwnerLookup } from '#src/nuxt/owner.ts';
import type { OwnerLookup } from '#src/nuxt/owner.ts';
import type { SymbolMap } from '#src/nuxt/symbols.ts';
import type { EdgeStatus } from '#src/rules/edge-status.ts';
import type { AnalyzeResult, Context, Edge } from '#src/types.ts';
import { compareStrings } from '#src/utils/strings.ts';
import { usesName } from '#src/why/index.ts';

export const DEFAULT_SYMBOL_LIMIT = 50;
export const MAX_SYMBOL_LIMIT = 500;

export interface SymbolQuery {
  search?: string;
  from?: From;
  kind?: SymbolKind;
  /** Leave out what `from` may not use. */
  allowed?: boolean;
  limit?: number;
}

export interface SymbolRow {
  name: string;
  kind: SymbolKind;
  layer: string;
  /** Relative to the project root. A component can have more than one file. */
  files: string[];
  /**
   * Set with `from` when the use counts for files that an accepted override replaces, which are
   * then in `files`: the files that Nuxt runs.
   */
  winners?: string[];
  /** Places that use it, as `why` counts them. */
  uses: number;
  /** Set with `from`: the answer of `can_use`. */
  status?: EdgeStatus;
  allowed?: boolean;
}

export interface SymbolList {
  from: { layer: string; file?: string } | null;
  /** Allowed first, then by uses, then by name. */
  symbols: SymbolRow[];
  /** How many symbols match, the ones over the limit too. */
  total: number;
  /** How many of them `from` may use; `null` without `from`. */
  mayUse: number | null;
  /** Matches that the limit leaves out. */
  omitted: number;
}

interface Candidate extends Found {
  name: string;
}

interface Lookups {
  result: AnalyzeResult;
  from: From | undefined;
  ownerOf: OwnerLookup;
  edges: Map<string, Edge[]>;
}

function namedCandidates(kind: SymbolKind, map: SymbolMap | undefined): Candidate[] {
  return [...(map ?? [])].map(([name, target]) => ({ name, kind, targets: [target] }));
}

/** One per name and file: a `shared/utils` symbol is registered in every context. */
function importCandidates(result: AnalyzeResult, contexts: Context[]): Candidate[] {
  const byKey = new Map<string, Candidate>();
  for (const context of contexts) {
    for (const [name, target] of result.symbols.imports[context]) {
      const key = `${name}\0${target.file}`;
      if (!byKey.has(key)) {
        byKey.set(key, { name, kind: 'auto-import', targets: [target] });
      }
    }
  }
  return [...byKey.values()];
}

/** `LazyFoo` is in the table as a second name of `Foo`. */
function componentCandidates({ symbols }: AnalyzeResult): Candidate[] {
  return [...symbols.components].flatMap(([name, targets]) => {
    const eager = name.startsWith('Lazy') ? symbols.components.get(name.slice(4)) : undefined;
    const isLazy = eager !== undefined && eager[0].file === targets[0].file;
    return isLazy ? [] : [{ name, kind: 'component' as const, targets }];
  });
}

/** For a file, only what its context has: a page does not get server utils. */
function candidates(result: AnalyzeResult, from: From | undefined): Candidate[] {
  const file = from?.file ?? null;
  const own = from === undefined || file === null ? null : contextOf(file, from.layer);
  const imports = importCandidates(result, own === null ? CONTEXTS : [own]);
  if (own !== null && own !== 'app') {
    return imports;
  }
  return [
    ...componentCandidates(result),
    ...imports,
    ...namedCandidates('layout', result.symbols.layouts),
    ...namedCandidates('middleware', result.symbols.middleware),
  ];
}

/** The uses of each file. A use of an accepted override is a use of two: Nuxt runs the winner. */
function edgesByTarget(edges: Edge[]): Map<string, Edge[]> {
  const byTarget = new Map<string, Edge[]>();
  for (const edge of edges) {
    for (const file of [edge.to, edge.winner ?? null]) {
      if (file === null) {
        continue;
      }
      const list = byTarget.get(file);
      if (list === undefined) {
        byTarget.set(file, [edge]);
      } else {
        list.push(edge);
      }
    }
  }
  return byTarget;
}

/** A place counts once, also when it uses each file of a component. */
function countUses(name: string, files: string[], edges: Map<string, Edge[]>): number {
  const places = new Set(
    files
      .flatMap(file => edges.get(file) ?? [])
      .filter(edge => usesName(edge, name))
      .map(edge => `${edge.file}:${edge.line}:${edge.column}:${edge.symbol}`),
  );
  return places.size;
}

/** `null` for a symbol that no layer owns: Nuxt, Vue and libraries have their own lists. */
function toRow(candidate: Candidate, { result, from, ownerOf, edges }: Lookups): SymbolRow | null {
  const { name, kind } = candidate;
  const owned = candidate.targets.flatMap(({ file }) =>
    file === null || ownerOf(file) === null ? [] : [file],
  );
  if (owned.length === 0) {
    return null;
  }
  const check = from === undefined ? undefined : checkSymbol(name, candidate, from, result);
  const layer = check?.owner ?? ownerOf(owned[0]);
  // The files that the use of `from` counts for, which an accepted override can change.
  const used =
    check === undefined ? owned : [...new Set(check.edges.flatMap(edge => edge.to ?? []))];
  const winners = check?.edges.flatMap(edge => edge.winner ?? []) ?? [];
  const shown = (files: string[]): string[] => files.map(file => relative(result.rootDir, file));
  return {
    name,
    kind,
    layer: layer?.name ?? '',
    files: shown(used),
    ...(winners.length === 0 ? {} : { winners: shown([...new Set(winners)]) }),
    uses: countUses(name, used, edges),
    ...(check === undefined ? {} : { status: check.status, allowed: check.allowed }),
  };
}

/** Each word must be in the name or in a path; without case. */
function matcher(search: string): (row: SymbolRow) => boolean {
  const words = search.toLowerCase().split(/\s+/u);
  return row => {
    const paths = [...row.files, ...(row.winners ?? [])];
    const texts = [row.name, ...paths].map(text => text.toLowerCase());
    return words.every(word => texts.some(text => text.includes(word)));
  };
}

function compareRows(a: SymbolRow, b: SymbolRow): number {
  return (
    Number(b.allowed ?? true) - Number(a.allowed ?? true) ||
    b.uses - a.uses ||
    compareStrings(a.name, b.name) ||
    SYMBOL_KINDS.indexOf(a.kind) - SYMBOL_KINDS.indexOf(b.kind) ||
    compareStrings(a.files[0], b.files[0])
  );
}

function fromData(
  rootDir: string,
  from: From | undefined,
): { layer: string; file?: string } | null {
  if (from === undefined) {
    return null;
  }
  const file = from.file === null ? {} : { file: relative(rootDir, from.file) };
  return { layer: from.layer.name, ...file };
}

/** The symbols of the layers, for `layerscope symbols` and the MCP tool `symbols`. */
export function symbolList(result: AnalyzeResult, query: SymbolQuery = {}): SymbolList {
  const { from, kind, limit = DEFAULT_SYMBOL_LIMIT } = query;
  const lookups: Lookups = {
    result,
    from,
    ownerOf: createOwnerLookup(result.layers),
    edges: edgesByTarget(result.edges),
  };
  const matches = matcher(query.search ?? '');
  const rows = candidates(result, from)
    .filter(candidate => kind === undefined || candidate.kind === kind)
    .flatMap(candidate => toRow(candidate, lookups) ?? [])
    .filter(row => matches(row) && (query.allowed !== true || row.allowed === true))
    .toSorted(compareRows);
  return {
    from: fromData(result.rootDir, from),
    symbols: rows.slice(0, limit),
    total: rows.length,
    mayUse: from === undefined ? null : rows.filter(row => row.allowed === true).length,
    omitted: Math.max(0, rows.length - limit),
  };
}

/** Up to 3 names that have the words of an unknown name: `priceFormat` finds `formatPrice`. */
export function similarNames(result: AnalyzeResult, name: string, from: From): string[] {
  const words = name
    .replaceAll(/(\p{Ll}|\p{N})(\p{Lu})/gu, '$1 $2')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(word => word !== '');
  if (words.length === 0) {
    return [];
  }
  const found = symbolList(result, { search: words.join(' '), from, limit: MAX_SYMBOL_LIMIT });
  return [...new Set(found.symbols.map(row => row.name))].slice(0, 3);
}
