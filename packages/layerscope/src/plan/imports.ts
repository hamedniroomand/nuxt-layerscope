import { dirname, extname, relative } from 'pathe';

import { pathPart } from '#src/fix/specifier.ts';
import { collectUpdates } from '#src/fix/updates.ts';
import { nuxtVersion } from '#src/nuxt/kit.ts';
import { isExplicitImport } from '#src/suggest/scoped.ts';
import type { AnalyzeResult, Edge, Layer } from '#src/types.ts';
import { compareStrings } from '#src/utils/strings.ts';

import type { Placement } from './place.ts';
import type { PlanImport } from './types.ts';

/** `~`, `@`, `~~` and `@@` mean the dirs of the layer that the importing file is in. */
const LAYER_RELATIVE = /^(?:~~|@@|~|@)(?:\/|$)/u;

/** The `#layers/<name>` alias of a local layer came with Nuxt 3.16. */
function hasLayerAlias(rootDir: string): boolean {
  const [major, minor] = nuxtVersion(rootDir) ?? [4, 0];
  return major > 3 || minor >= 16;
}

/** The path as the user wrote the old one: with or without the extension and `/index`. */
function styled(specifier: string, oldFile: string, path: string): string {
  const written = pathPart(specifier);
  const extension = extname(oldFile);
  let result = path;
  if (!written.endsWith(extension)) {
    result = path.slice(0, -extname(path).length || undefined);
    if (result.endsWith('/index') && !written.endsWith('/index')) {
      result = result.slice(0, -'/index'.length);
    }
  }
  return `${result}${specifier.slice(written.length)}`;
}

interface Writer {
  target: Layer;
  alias: boolean;
  places: Map<string, Placement>;
}

/** The new specifier of an alias import, or `null` when the imported file has no place. */
function rewrite(edge: Edge, writer: Writer): string | null {
  const to = edge.to ?? '';
  const imported = writer.places.get(to);
  if (imported?.to === null) {
    return null;
  }
  const dest = imported?.to ?? to;
  if (imported !== undefined && writer.alias) {
    const inLayer = relative(writer.target.root, dest);
    return styled(edge.symbol, to, `#layers/${writer.target.name}/${inLayer}`);
  }
  const importer = writer.places.get(edge.file);
  if (importer?.to === null) {
    return null;
  }
  const path = relative(dirname(importer?.to ?? edge.file), dest);
  return styled(edge.symbol, to, path.startsWith('.') ? path : `./${path}`);
}

/** Whether a moved file has an alias import that means another file in the new layer. */
function changesMeaning(edge: Edge, places: Map<string, Placement>): boolean {
  return (
    places.has(edge.file) &&
    edge.to !== null &&
    isExplicitImport(edge) &&
    LAYER_RELATIVE.test(edge.symbol)
  );
}

/**
 * The import edits of the plan: what `fix` would change, with a new specifier for each alias, and
 * the layer-relative aliases of the moved files.
 */
export function planImports(
  edges: Edge[],
  placements: Placement[],
  result: AnalyzeResult,
  target: Layer,
): PlanImport[] {
  const places = new Map(placements.filter(p => p.virtual !== null).map(p => [p.from, p]));
  const writer: Writer = { target, places, alias: hasLayerAlias(result.rootDir) };
  const moves = new Map([...places.values()].map(p => [p.from, p.virtual ?? p.from]));
  const rows = new Map<string, PlanImport>();
  const add = (edge: Edge, site: { line: number; column: number }, to: string | null): void => {
    rows.set([edge.file, site.line, site.column].join('\0'), {
      file: edge.file,
      line: site.line,
      column: site.column,
      from: edge.symbol,
      to,
    });
  };
  // A file with no place gets no rewritten relative path: its new dir is not known.
  const byHand = (edge: Edge): boolean =>
    places.get(edge.file)?.to === null || places.get(edge.to ?? '')?.to === null;
  for (const edge of edges) {
    if (edge.kind !== 'import' || edge.to === null) {
      continue;
    }
    const sites = [edge, ...(edge.sites ?? [])];
    if (changesMeaning(edge, places)) {
      for (const site of sites) {
        add(edge, site, rewrite(edge, writer));
      }
      continue;
    }
    for (const update of [...collectUpdates([edge], moves).values()].flat()) {
      const relativeTo = byHand(edge) ? null : update.updated;
      add(edge, update, update.updated === null ? rewrite(edge, writer) : relativeTo);
    }
  }
  return [...rows.values()].toSorted(
    (a, b) => compareStrings(a.file, b.file) || a.line - b.line || a.column - b.column,
  );
}
