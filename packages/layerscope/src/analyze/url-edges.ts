import type { OwnerLookup } from '#src/nuxt/owner.ts';
import type { SymbolTable } from '#src/nuxt/symbols.ts';
import type { Registry } from '#src/registry/schema.ts';
import type { Route } from '#src/resolve/url-match.ts';
import { matchPage, matchServer, pageRoute, serverRoute } from '#src/resolve/url-match.ts';
import type { Overrides } from '#src/rules/overrides.ts';
import type { FileScan, UrlUse } from '#src/scan/types.ts';
import type { Context, Edge, Reference } from '#src/types.ts';
import { realPath } from '#src/utils/fs.ts';
import { compareStrings } from '#src/utils/strings.ts';

import { locateUse } from './import-refs.ts';

/** The routes of the registry that a URL is matched against. */
export interface UrlRoutes {
  server: Route[];
  pages: Route[];
}

export function urlRoutes(registry: Registry | null): UrlRoutes {
  return {
    server: registry?.serverRoutes?.map(entry => serverRoute(entry)) ?? [],
    pages: registry?.pages?.map(entry => pageRoute(entry)) ?? [],
  };
}

export interface UrlEnv {
  urls: UrlRoutes;
  table: SymbolTable;
  ownerOf: OwnerLookup;
  overrides: Overrides;
}

/**
 * Whether a layer of the project has its own function or component of this name, which then is
 * used and not the one of Nuxt.
 */
function isReplaced(callee: string, env: UrlEnv, context: Context): boolean {
  const own =
    callee === 'NuxtLink'
      ? (env.table.components.get(callee) ?? [])
      : [env.table.imports[context].get(callee)];
  return own.some(
    target => (target?.file ?? null) !== null && env.ownerOf(target?.file ?? '') !== null,
  );
}

/** `event.$fetch` is in server code only, and pages are used in app code only. */
function inContext(use: UrlUse, context: Context): boolean {
  if (use.kind === 'page') {
    return context !== 'server';
  }
  return use.callee !== 'event.$fetch' || context === 'server';
}

/** The path as a message shows it; a `${}` shows as the param of the route that takes it. */
function pathOf(use: UrlUse, route: Route): string {
  const path = use.segments.map((part, index) => part ?? `:${route.names?.[index] ?? 'param'}`);
  return `/${path.join('/')}`;
}

type Target = Pick<Edge, 'to' | 'toLayer' | 'otherFiles' | 'symbol' | 'winner'>;

/**
 * The edge of one use. A URL that can reach more than one file is used only when all of them are
 * in one layer.
 */
function edgeOf(use: UrlUse, env: UrlEnv): Target | null {
  const routes =
    use.kind === 'page'
      ? matchPage(env.urls.pages, use.segments)
      : matchServer(env.urls.server, use.segments, use.method);
  const files = routes.map(route => (route.file === undefined ? null : realPath(route.file)));
  const owners = new Set(files.map(file => (file === null ? null : env.ownerOf(file)?.name)));
  const [owner] = owners;
  if (owners.size !== 1 || owner === null || owner === undefined) {
    return null;
  }
  const [to, ...others] = [...new Set(files as string[])].toSorted();
  return {
    to,
    toLayer: owner,
    symbol: pathOf(use, routes[0]),
    ...(others.length > 0 ? { otherFiles: others } : {}),
  };
}

/**
 * A use of a route or a page that wins an accepted override counts for the replaced file, as a
 * use by name does. With several files, each one must lead to the same layer.
 */
function overridden(
  env: UrlEnv,
  use: Pick<Edge, 'kind' | 'symbol' | 'fromLayer'>,
  found: Target,
): Target {
  const located = [found.to ?? '', ...(found.otherFiles ?? [])].map(file =>
    locateUse(env, use, { to: file, external: null }),
  );
  const [first] = located;
  const moved = located.every(
    target => target.winner !== undefined && target.toLayer === first.toLayer,
  );
  if (!moved) {
    return found;
  }
  const [main, ...others] = located.toSorted((a, b) => compareStrings(a.to ?? '', b.to ?? ''));
  return {
    symbol: found.symbol,
    to: main.to,
    toLayer: main.toLayer,
    winner: main.winner,
    ...(others.length > 0 ? { otherFiles: [...new Set(others.map(other => other.to ?? ''))] } : {}),
  };
}

export interface UrlFile {
  layer: string;
  context: Context;
  reference: (kind: Edge['kind'], symbol: string, offset: number) => Reference;
}

/** The uses of a server route or a page by URL in one file; the first use of each only. */
export function urlEdges(scan: FileScan, env: UrlEnv, file: UrlFile): Edge[] {
  const found = new Map<string, Edge>();
  for (const use of scan.urlUses) {
    const target =
      inContext(use, file.context) && !isReplaced(use.callee, env, file.context)
        ? edgeOf(use, env)
        : null;
    if (target === null) {
      continue;
    }
    const kind = use.kind === 'page' ? 'page' : 'server-route';
    const by = { kind, symbol: target.symbol, fromLayer: file.layer } as const;
    const used = overridden(env, by, target);
    const key = `${kind}\0${use.method}\0${used.symbol}\0${used.to}`;
    if (!found.has(key)) {
      found.set(key, {
        ...file.reference(kind, used.symbol, use.offset),
        fromLayer: file.layer,
        ...used,
        external: null,
        ...(kind === 'server-route' ? { method: use.method } : {}),
      });
    }
  }
  return [...found.values()];
}
