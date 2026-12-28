/** The names that a file gives Nuxt by its path, for the files where another one can win. */
import { relative } from 'pathe';

import { inSourceDir } from '#src/plan/place.ts';
import { componentName as pascalName } from '#src/rules/exposure.ts';
import { componentName } from '#src/suggest/names.ts';
import type { Layer } from '#src/types.ts';

export type NameKind =
  | 'component'
  | 'import'
  | 'layout'
  | 'middleware'
  | 'page'
  | 'route'
  | 'public';

export interface Name {
  kind: NameKind;
  name: string;
  /** Component, layout and middleware: the end of each name that Nuxt can give the file. */
  base?: string;
  /** The dirs of the file as one name: a prefix of them can come before `base`. */
  dirs?: string;
  /** The dir can have a prefix of its own, so any name that ends in `base` can be this file. */
  loose?: boolean;
  /** Page and route: the path of the route as the file names it. */
  path?: string;
}

/** The `extensions` of Nuxt 4. Nuxt 3 has fewer. */
const COMPONENT = /\.(?:vue|[jt]sx|[cm]?[jt]s)$/u;
const SUFFIX = /(?:\.(?:client|server|global|island))+$/u;
/** Components that wrap every page of the app, by the names and the extensions that Nuxt looks for. */
const APP_COMPONENT = /^(?:[Aa]pp(?:\.root)?|error)\.(?:vue|[jt]sx|[cm]?[jt]s)$/u;
/** Files that set up every page. Nuxt 4 reads them from the source dir, Nuxt 3 from `app/` in it. */
const APP_FILE = /^(?:app\/)?(?:spa-loading-template\.html|router\.options\.\w+)$/u;

/** `api/cart/index.get.ts` and `api/cart.ts` are one route; `[id]` and `[slug]` are one param. */
function routePath(inside: string): string {
  return inside
    .replace(/\.\w+$/u, '')
    .replace(
      /(?:\.(?:get|head|patch|post|put|delete|connect|options|trace|dev|prod|prerender))+$/u,
      '',
    )
    .replaceAll(/\([^/)]*\)\/?/gu, '')
    .replace(/(?:^|\/)index$/u, '');
}

/** The name of a route: `[id]` and `[slug]` are one param. */
function routeName(kind: 'page' | 'route', inside: string): Name {
  const path = routePath(inside);
  return { kind, name: path.replaceAll(/\[[^\]]*\]/gu, '[]'), path };
}

/** A name from a path in a components, layouts or middleware dir. */
function dirName(kind: NameKind, inside: string, loose: boolean): Name {
  const parts = inside.replace(/\.\w+$/u, '').split('/');
  let stem = (parts.pop() ?? '').replace(SUFFIX, '');
  if (stem === 'index' && parts.length > 0) {
    stem = parts.pop() ?? '';
  }
  return {
    kind,
    name: pascalName(componentName(inside)),
    base: pascalName(stem),
    dirs: parts.map(part => pascalName(part)).join(''),
    loose,
  };
}

/** Whether a name that code uses can mean the file. */
export function canMean(used: string, { base, dirs = '', loose }: Name): boolean {
  const low = used.toLowerCase();
  const end = (base ?? '').toLowerCase();
  return (
    low.endsWith(end) &&
    (loose === true || dirs.toLowerCase().startsWith(low.slice(0, -end.length)))
  );
}

function appName(layer: Layer, inside: string): Name | null {
  const [dir, ...rest] = inside.split('/');
  const path = rest.join('/');
  if (dir === 'pages' && rest.length > 0) {
    return routeName('page', path);
  }
  if ((dir === 'layouts' || dir === 'middleware') && COMPONENT.test(path)) {
    return dirName(dir === 'layouts' ? 'layout' : 'middleware', path, false);
  }
  if (dir === 'components' && COMPONENT.test(path)) {
    return dirName('component', path, !layer.defaultComponents);
  }
  // A `.vue` file elsewhere can be in a component dir of the config, with any prefix.
  return inside.endsWith('.vue') ? dirName('component', inside, true) : null;
}

/** The name that the path gives the file, or `null`. Auto-imports come from the exports. */
export function pathName(file: string, layer: Layer): Name | null {
  if (file.startsWith(`${layer.publicDir}/`)) {
    return { kind: 'public', name: relative(layer.publicDir, file) };
  }
  const found = inSourceDir(file, layer);
  if (found === null || found.kind === 'sharedDir') {
    return null;
  }
  if (found.kind === 'serverDir') {
    const [dir] = found.inside.split('/');
    return dir === 'api' || dir === 'routes'
      ? routeName('route', found.inside.replace(/^routes\//u, ''))
      : null;
  }
  return appName(layer, found.inside);
}

/** Whether a change of this file, added or not, changes what every page does. */
export function isAppWide(file: string, layer: Layer): boolean {
  const found = inSourceDir(file, layer);
  if (found?.kind !== 'srcDir') {
    return false;
  }
  const name = pathName(file, layer);
  return (
    APP_COMPONENT.test(found.inside) ||
    APP_FILE.test(found.inside) ||
    (name?.kind === 'layout' && name.name === 'Default') ||
    (name?.kind === 'middleware' && /\.global\.\w+$/u.test(found.inside))
  );
}
