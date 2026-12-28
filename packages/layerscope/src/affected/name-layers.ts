/**
 * A file that is added or deleted can change which file wins for a name. This gives the layers
 * that use such a name or have it, also when they use no changed layer.
 */
import { dirname, resolve } from 'pathe';

import type { Change, Changes } from '#src/git/changes.ts';
import type { Layer } from '#src/types.ts';

import { changedExports, changedPageMeta } from './exports.ts';
import { holdersOf } from './holders.ts';
import { canMean, isAppWide, pathName } from './names.ts';
import type { Name } from './names.ts';
import type { Project } from './project.ts';
import type { References } from './references.ts';
import { runtimeRenderers } from './runtime.ts';
import { anyPage, canReach, registryRoutes, routesOfFile } from './urls.ts';
import type { FileRoutes } from './urls.ts';

export interface NameEffect {
  /** `true`: every layer is affected, because the names cannot be known or wrap every page. */
  all: boolean;
  layers: Set<string>;
}

interface Touched {
  /** The names that can have another winner now. */
  replaced: Name[];
  /** The layouts and middleware whose content changed: layerscope may not see their uses. */
  edited: Name[];
  /** The server routes and pages whose URLs can reach another file, or no file, now. */
  routes: FileRoutes[];
  /** Deleted files: an import of one resolves to nothing now, so it makes no use. */
  gone: string[];
}

/**
 * The URLs that a changed file answers. A changed route or page file that is not new keeps its
 * URLs, so the graph has its users; without the registry it has none.
 */
function routesOfChange(
  project: Project,
  change: Change,
  named: Name,
  top: string | null,
): FileRoutes[] {
  const { kind, path } = named;
  if (path === undefined) {
    return [];
  }
  const { result } = project;
  const own = changedPageMeta(change, top) ? [anyPage()] : [];
  if (change.status === 'modified' && result.source === 'registry') {
    return own;
  }
  const known = registryRoutes(result);
  return [...own, routesOfFile(known, kind === 'page' ? 'page' : 'server', path, change.file)];
}

/** The names of one change, or `null` when they can reach every layer. */
function namesOfChange(
  project: Project,
  change: Change,
  layer: Layer,
  top: string | null,
): Touched | null {
  const { file, status } = change;
  const exported = changedExports(change, top);
  if (exported === null || isAppWide(file, layer)) {
    return null;
  }
  const named = pathName(file, layer);
  const own = named === null ? [] : [named];
  const imports = exported.map(name => ({ kind: 'import' as const, name }));
  const byName = own.filter(name => name.kind === 'layout' || name.kind === 'middleware');
  const routes = named === null ? [] : routesOfChange(project, change, named, top);
  return status === 'modified'
    ? { replaced: imports, edited: byName, routes, gone: [] }
    : {
        replaced: [...own, ...imports],
        edited: [],
        routes,
        gone: status === 'deleted' ? [file] : [],
      };
}

function touchedBy(project: Project, { changes, top }: Changes): Touched | null {
  const all: Touched = { replaced: [], edited: [], routes: [], gone: [] };
  for (const change of changes) {
    const layer = project.ownerOf(change.file);
    if (layer === null) {
      continue;
    }
    const touched = namesOfChange(project, change, layer, top);
    if (touched === null) {
      return null;
    }
    all.replaced.push(...touched.replaced);
    all.edited.push(...touched.edited);
    all.routes.push(...touched.routes);
    all.gone.push(...touched.gone);
  }
  return all;
}

function usesName(references: References, name: Name): boolean {
  const { kind } = name;
  if (kind === 'page' || kind === 'route' || kind === 'public') {
    return false;
  }
  if (kind === 'import') {
    return references.names.import.has(name.name);
  }
  if (kind === 'layout' && references.anyLayout) {
    return true;
  }
  return [...references.names[kind]].some(used => used === name.name || canMean(used, name));
}

/** A relative specifier names one file. For an alias, the last part of the path must fit. */
function canImport({ file, specifier }: References['imports'][number], gone: string): boolean {
  const strip = (path: string): string => path.replace(/\.\w+$/u, '').replace(/\/index$/u, '');
  const target = strip(gone);
  if (specifier.startsWith('.')) {
    return strip(resolve(dirname(file), specifier)) === target;
  }
  return (
    specifier.includes('/') &&
    strip(specifier).split('/').at(-1) === target.slice(target.lastIndexOf('/') + 1)
  );
}

/** Whether the code of a layer uses a name, a URL or a path that changed. */
function isUser(references: References, { replaced, edited, routes, gone }: Touched): boolean {
  return (
    [...replaced, ...edited].some(name => usesName(references, name)) ||
    routes.some(file => references.urls.some(use => canReach(file, use))) ||
    references.imports.some(used => gone.some(file => canImport(used, file)))
  );
}

export function nameEffect(
  project: Project,
  changes: Changes,
  all: Map<string, References>,
): NameEffect {
  const touched = touchedBy(project, changes);
  if (touched === null) {
    return { all: true, layers: new Set() };
  }
  const { replaced } = touched;
  const layers = holdersOf(project, replaced);
  for (const [layer, references] of all) {
    if (isUser(references, touched)) {
      layers.add(layer);
    }
  }
  if (replaced.some(name => name.kind === 'component')) {
    for (const layer of runtimeRenderers(project)) {
      layers.add(layer);
    }
  }
  return { all: false, layers };
}
