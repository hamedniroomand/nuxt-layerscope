import { join, relative } from 'pathe';

import { LayerscopeError } from '#src/errors.ts';
import { nuxtScansSrcTypes } from '#src/nuxt/kit.ts';
import { createOwnerLookup } from '#src/nuxt/owner.ts';
import { isLocal } from '#src/suggest/context.ts';
import type { DirKind } from '#src/suggest/names.ts';
import { isAutoImported } from '#src/suggest/names.ts';
import type { AnalyzeResult, Edge, Layer } from '#src/types.ts';

import type { PlannedFile } from './types.ts';

const DIR_KINDS: DirKind[] = ['srcDir', 'serverDir', 'sharedDir'];
const SOURCE = /\.(?:vue|ts|tsx|mts|cts|js|jsx|mjs|cjs)$/u;
const VIRTUAL_IMPORT = /^#imports(?::|$)/u;
const VIRTUAL_COMPONENT = /^#components(?::|$)/u;

export interface Placement extends PlannedFile {
  /** Whether the file is part of the new layer in the simulation; `to` may still be `null`. */
  virtual: string | null;
}

interface Lookups {
  result: AnalyzeResult;
  target: Layer;
  ownerOf: (file: string) => Layer | null;
  collected: Set<string>;
  /** Read once: it reads the package.json of Nuxt. */
  srcTypes: boolean;
  autoImported: Set<string>;
  components: Set<string>;
}

function filesWhere(edges: Edge[], test: (edge: Edge) => boolean): string[] {
  return edges.flatMap(edge => (edge.to !== null && test(edge) ? [edge.to] : []));
}

function lookups(result: AnalyzeResult, target: Layer): Lookups {
  const { symbols, edges } = result;
  const targetFiles = (maps: Iterable<{ file: string | null }>): string[] =>
    [...maps].flatMap(({ file }) => (file === null ? [] : [file]));
  return {
    result,
    target,
    ownerOf: createOwnerLookup(result.layers),
    collected: new Set(result.files),
    srcTypes: nuxtScansSrcTypes(result.rootDir),
    autoImported: new Set([
      ...Object.values(symbols.imports).flatMap(map => targetFiles(map.values())),
      ...filesWhere(edges, edge => edge.kind === 'auto-import' || VIRTUAL_IMPORT.test(edge.symbol)),
    ]),
    components: new Set([
      ...targetFiles([...symbols.components.values()].flat()),
      ...filesWhere(
        edges,
        edge => edge.kind === 'component' || VIRTUAL_COMPONENT.test(edge.symbol),
      ),
    ]),
  };
}

/** The kind of source dir that holds the file, and the path in it. The deepest dir wins. */
export function inSourceDir(file: string, layer: Layer): { kind: DirKind; inside: string } | null {
  const found = DIR_KINDS.filter(kind => file.startsWith(`${layer[kind]}/`))
    .toSorted((a, b) => layer[b].length - layer[a].length)
    .at(0);
  return found === undefined ? null : { kind: found, inside: relative(layer[found], file) };
}

/** Why the new layer would not load the file as the project does now; `null` when it does. */
function lostByMove(
  file: string,
  owner: Layer,
  { kind, inside }: { kind: DirKind; inside: string },
  at: Lookups,
): string | null {
  if (at.autoImported.has(file) && !isAutoImported(kind, inside, at.srcTypes)) {
    return 'an auto-import from a folder that the new layer does not scan by default';
  }
  if (at.components.has(file) && (!owner.defaultComponents || !inside.startsWith('components/'))) {
    return 'a component from a folder other than the default "components/"';
  }
  return null;
}

function placeOf(file: string, at: Lookups): Placement {
  const hand = (byHand: string, virtual: string | null = null): Placement => ({
    from: file,
    to: null,
    byHand,
    virtual,
  });
  const owner = at.ownerOf(file);
  if (owner === null) {
    if (file.startsWith(`${at.result.rootDir}/`)) {
      return hand('in no layer');
    }
    throw new LayerscopeError(`${file} is outside the project.`);
  }
  if (owner.root !== at.result.rootDir && !isLocal(owner, at.result.rootDir)) {
    return hand(`in layer "${owner.name}", which is a package or outside the project`);
  }
  if (!SOURCE.test(file)) {
    return hand('not a source file: layerscope does not read it, so check who uses it');
  }
  const found = inSourceDir(file, owner);
  if (
    found === null ||
    file.startsWith(`${owner.modulesDir}/`) ||
    file.startsWith(`${owner.publicDir}/`)
  ) {
    return hand('not in a source folder of its layer');
  }
  if (!at.collected.has(file)) {
    return hand('layerscope does not read it: a test, an ignored file, types or a config');
  }
  const dest = join(at.target[found.kind], found.inside);
  const reason = lostByMove(file, owner, found, at);
  return reason === null
    ? { from: file, to: dest, byHand: null, virtual: dest }
    : hand(reason, dest);
}

/** Where one file goes. The lookups are built once, for many files. */
export function placer(result: AnalyzeResult, target: Layer): (file: string) => Placement {
  const at = lookups(result, target);
  return file => placeOf(file, at);
}

/** Where each selected file goes. Two files cannot land on one path. */
export function placeFiles(files: string[], result: AnalyzeResult, target: Layer): Placement[] {
  const place = placer(result, target);
  const taken = new Set<string>();
  return files.map(file => {
    const placed = place(file);
    if (placed.to !== null && taken.has(placed.to)) {
      return { ...placed, to: null, byHand: 'another selected file lands on the same path' };
    }
    taken.add(placed.to ?? '');
    return placed;
  });
}
