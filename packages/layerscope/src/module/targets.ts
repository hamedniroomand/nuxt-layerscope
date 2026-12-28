import { resolve } from 'pathe';

import type { Registry, RegistryPage, RegistryServerRoute } from '#src/registry/schema.ts';

import type { Nitro, NitroHandler, Nuxt } from './nuxt.ts';
import {
  joinRoute,
  recordNamedFiles,
  recordShadowedFiles,
  shadowedServerRoutes,
} from './shadowed-files.ts';

type NuxtPage = NonNullable<Nuxt['apps'][string]['pages']>[number];

function routeOf(handler: NitroHandler, scanned: boolean): RegistryServerRoute[] {
  const { route, method, middleware } = handler;
  if (middleware === true || route === undefined || route === '') {
    return [];
  }
  return [
    {
      route,
      ...(method === undefined ? {} : { method: method.toUpperCase() }),
      ...(scanned ? { file: resolve(handler.handler) } : {}),
    },
  ];
}

/**
 * The server routes of Nitro. A route of the `handlers` option, which modules also use, has no
 * file: it takes its URL from a route file, as in Nitro, and its use is not reported.
 */
function recordServerRoutes(nitro: Nitro | null): RegistryServerRoute[] | undefined {
  const scanned = nitro?.scannedHandlers;
  if (scanned === undefined) {
    return undefined;
  }
  return [
    ...scanned.flatMap(handler => routeOf(handler, true)),
    ...(nitro?.options.handlers ?? []).flatMap(handler => routeOf(handler, false)),
  ];
}

/** The paths of a page: its path and its aliases, each below each path of the parent. */
function pathsOf(page: NuxtPage, parents: string[]): string[] {
  const own = [page.path, ...[page.alias ?? []].flat()];
  return parents.flatMap(parent => own.map(path => joinRoute(parent, path)));
}

/** The pages with their nested routes. A child comes before its parent: it wins the same path. */
function flatten(
  pages: NuxtPage[],
  toFile: (path: string) => string,
  parents: string[] = ['/'],
): RegistryPage[] {
  return pages.flatMap(page => {
    const paths = pathsOf(page, parents);
    const file = page.file === undefined ? {} : { file: toFile(page.file) };
    return [
      ...flatten(page.children ?? [], toFile, paths),
      ...paths.map(path => Object.assign({ path }, file)),
    ];
  });
}

/**
 * The paths of the pages of the app, after the `pages:extend` and `pages:resolved` hooks. Missing
 * before Nuxt resolves the app.
 */
function recordPages(nuxt: Nuxt, toFile: (path: string) => string): RegistryPage[] | undefined {
  // Nuxt adds the app when the build starts, and its layouts when it resolves it.
  if (!Object.hasOwn(nuxt.apps, 'default')) {
    return undefined;
  }
  const app = nuxt.apps.default as Partial<Nuxt['apps'][string]>;
  if (app.layouts === undefined) {
    return undefined;
  }
  const seen = new Set<string>();
  return flatten(app.pages ?? [], toFile).filter(({ path }) => {
    const first = !seen.has(path);
    seen.add(path);
    return first;
  });
}

type AppTargets = Pick<
  Registry,
  'shadowedLayouts' | 'shadowedMiddleware' | 'shadowedPages' | 'layouts' | 'middleware' | 'pages'
>;

/** The layouts, the route middleware and the pages of the app. */
export async function recordAppTargets(
  nuxt: Nuxt,
  toFile: (path: string) => string,
): Promise<AppTargets> {
  const shadowed = await recordShadowedFiles(nuxt, toFile);
  return {
    shadowedLayouts: shadowed.layouts,
    shadowedMiddleware: shadowed.middleware,
    shadowedPages: shadowed.pages,
    pages: recordPages(nuxt, toFile),
    ...recordNamedFiles(nuxt, toFile),
  };
}

/** The server routes of Nitro, and the route files that it does not use. */
export async function recordRouteTargets(
  nitro: Nitro | null,
): Promise<Pick<Registry, 'shadowedServerRoutes' | 'serverRoutes'>> {
  return {
    shadowedServerRoutes: await shadowedServerRoutes(nitro),
    serverRoutes: recordServerRoutes(nitro),
  };
}
