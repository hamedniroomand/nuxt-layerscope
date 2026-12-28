import { contextOf } from '#src/analyze/files.ts';
import { nuxtScansSrcTypes } from '#src/nuxt/kit.ts';
import { createOwnerLookup } from '#src/nuxt/owner.ts';
import {
  componentName,
  exportedNames,
  isAutoImported,
  namesOfLayer,
  withRealPaths,
} from '#src/suggest/names.ts';
import type { LayerScan } from '#src/suggest/names.ts';
import type { AnalyzeResult, Context, Layer } from '#src/types.ts';

import { inSourceDir } from './place.ts';

/** A name that a file gives Nuxt. Two files with the same key compete. */
export interface FileName {
  kind: string;
  name: string;
  /** Auto-imports of the app and of the server do not meet; shared ones meet both. */
  context: Context | null;
  file: string;
}

const PATH_NAMED: [dir: string, kind: string, root: 'srcDir' | 'serverDir'][] = [
  ['layouts', 'layout', 'srcDir'],
  ['middleware', 'middleware', 'srcDir'],
  ['pages', 'page', 'srcDir'],
  ['api', 'server route', 'serverDir'],
  ['routes', 'server route', 'serverDir'],
  ['middleware', 'server middleware', 'serverDir'],
];

/** A layout, route middleware, page or server route is named by its path. */
function pathName(file: string, layer: Layer): Omit<FileName, 'file' | 'context'> | null {
  const found = inSourceDir(file, layer);
  if (found === null) {
    return null;
  }
  const [dir, ...rest] = found.inside.split('/');
  const row = PATH_NAMED.find(([name, , root]) => name === dir && root === found.kind);
  if (row === undefined || rest.length === 0) {
    return null;
  }
  const path = rest.join('/').replace(/\.\w+$/u, '');
  // Route files of one folder are apart: `api/a.get.ts` and `server/routes/a.get.ts`.
  return { kind: row[1], name: row[1] === 'server route' ? `${dir}/${path}` : path };
}

/** The names of one file as the layer that holds it at `path` would give them. */
export function namesOfFile(
  file: string,
  path: string,
  layer: Layer,
  srcTypes: boolean,
): FileName[] {
  const found = inSourceDir(path, layer);
  if (found === null) {
    return [];
  }
  const names: FileName[] = [];
  if (found.kind === 'srcDir' && /^components\/.+\.(?:vue|jsx|tsx)$/u.test(found.inside)) {
    const name = componentName(found.inside.slice('components/'.length));
    names.push({ kind: 'component', name, context: null, file: path });
  }
  if (isAutoImported(found.kind, found.inside, srcTypes)) {
    const context = contextOf(path, layer);
    names.push(
      ...exportedNames(file).names.map(name => ({
        kind: 'auto-import',
        name,
        context,
        file: path,
      })),
    );
  }
  const named = pathName(path, layer);
  return named === null ? names : [...names, { ...named, context: null, file: path }];
}

function scanOf(result: AnalyzeResult, layer: Layer): LayerScan | undefined {
  if (result.scanned === undefined) {
    return undefined;
  }
  const scanned = withRealPaths(result.scanned);
  const ownerOf = createOwnerLookup(result.layers);
  const held = (file: string): boolean => ownerOf(file)?.name === layer.name;
  return {
    files: scanned.importDirs.flatMap(entry => entry.files).filter(file => held(file)),
    components: scanned.components.filter(component => held(component.file)),
  };
}

/** The names that one layer has, without the files that move. */
export function namesKept(layer: Layer, result: AnalyzeResult, moved: Set<string>): FileName[] {
  const known = namesOfLayer(layer, nuxtScansSrcTypes(result.rootDir), scanOf(result, layer));
  const ownerOf = createOwnerLookup(result.layers);
  const names: FileName[] = [
    ...[...known.components].map(([name, file]) => ({
      kind: 'component',
      name,
      context: null,
      file,
    })),
    ...[...known.imports].map(([name, file]) => ({
      kind: 'auto-import',
      name,
      context: contextOf(file, layer),
      file,
    })),
    ...result.files
      .filter(file => ownerOf(file)?.name === layer.name)
      .flatMap(file => {
        const named = pathName(file, layer);
        return named === null ? [] : [{ ...named, context: null, file }];
      }),
  ];
  return names.filter(name => !moved.has(name.file));
}
