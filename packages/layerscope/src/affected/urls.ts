/** The URLs of the code, and the route files and pages that they can reach. */
import { dirname } from 'pathe';

import { urlRoutes } from '#src/analyze/url-edges.ts';
import type { UrlRoutes } from '#src/analyze/url-edges.ts';
import { readRegistry } from '#src/registry/read.ts';
import { matchPage, matchServer, pageRoute, serverRoute } from '#src/resolve/url-match.ts';
import type { Route } from '#src/resolve/url-match.ts';
import type { UrlUse } from '#src/scan/types.ts';
import type { AnalyzeResult } from '#src/types.ts';
import { realPath } from '#src/utils/fs.ts';

/** The routes of the registry; none with the `.d.ts` files. */
export function registryRoutes({ source, sourceFile }: AnalyzeResult): UrlRoutes {
  // The file is `<buildDir>/layerscope/registry.json`.
  const read = source === 'registry' ? readRegistry(dirname(dirname(sourceFile))) : null;
  return urlRoutes(read?.kind === 'ok' ? read.registry : null);
}

export interface FileRoutes {
  kind: 'server' | 'page';
  routes: Route[];
}

/** `[id]`, `[[id]]` and `[...slug]` as the router of the app or of Nitro writes them. */
function params(path: string, kind: FileRoutes['kind']): string {
  const rest = kind === 'page' ? ':$1(.*)*' : '**';
  return path
    .replaceAll(/\[\.\.\.([^\]]*)\]/gu, rest)
    .replaceAll(/\[\[([^\]]*)\]\]/gu, ':$1?')
    .replaceAll(/\[([^\]]*)\]/gu, ':$1');
}

/**
 * The routes of one file: the ones of the registry, and the one that its path gives, for a file
 * that the registry does not have (any more, or yet). `path` is the route of the path.
 */
export function routesOfFile(
  known: UrlRoutes,
  kind: FileRoutes['kind'],
  path: string,
  file: string,
): FileRoutes {
  const written = `/${params(path, kind)}`;
  const own =
    kind === 'page' ? pageRoute({ path: written, file }) : serverRoute({ route: written, file });
  const all = kind === 'page' ? known.pages : known.server;
  const registered = all.filter(route => route.file !== undefined && realPath(route.file) === file);
  return { kind, routes: [own, ...registered] };
}

/** Every page URL: for a page whose own paths cannot be known. */
export function anyPage(): FileRoutes {
  return { kind: 'page', routes: [pageRoute({ path: '/:all(.*)*' })] };
}

/**
 * Whether a URL of the code can reach one of the routes of a file. Other routes and the method do
 * not count: with the file added or gone, the URL can reach another one.
 */
export function canReach({ kind, routes }: FileRoutes, use: UrlUse): boolean {
  return (
    (use.kind === 'page') === (kind === 'page') &&
    routes.some(route =>
      kind === 'page'
        ? matchPage([route], use.segments).length > 0
        : matchServer([route], use.segments, null).length > 0,
    )
  );
}

/** The files that a URL reaches as the router matches it, also when they are in several layers. */
export function reachedFiles(known: UrlRoutes, use: UrlUse): string[] {
  const routes =
    use.kind === 'page'
      ? matchPage(known.pages, use.segments)
      : matchServer(known.server, use.segments, use.method);
  return routes.flatMap(({ file }) => (file === undefined ? [] : [realPath(file)]));
}
