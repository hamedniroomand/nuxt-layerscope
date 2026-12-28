import type { ProjectConfig } from '#src/config/effective.ts';
import type { Context, Layer } from '#src/types.ts';

import type { NuxtIgnore } from './nuxt-ignore.ts';

/** Bumped on breaking changes to `registry.json`; readers fall back to the `.d.ts` files. */
export const REGISTRY_VERSION = 1;

/** Relative to the Nuxt build dir. */
export const REGISTRY_FILE = 'layerscope/registry.json';

export type ComponentMode = 'all' | 'client' | 'server';

export interface RegistryComponent {
  /** PascalCase name, without the `Lazy` prefix. */
  name: string;
  /** Absolute path, or a bare module specifier for virtual components. */
  file: string;
  mode: ComponentMode;
  island: boolean;
  /** Registered with `app.component()`, so Vue can render it by a name chosen at runtime. */
  global: boolean;
  priority: number;
}

/** A component that lost to a higher-priority one with the same name. */
export interface ShadowedComponent extends RegistryComponent {
  /** File of the component Nuxt registered instead. */
  shadowedBy: string;
}

/**
 * A layout, a route middleware, a server route or an auto-import that lost to a file of the same
 * name in another layer (an auto-import: to any auto-import of the same name). A page adds
 * `routes`.
 */
export interface ShadowedFile {
  /**
   * The name that Nuxt gives the layout, the middleware or the auto-import. For a server route, the
   * route, with the method and the env when the name of the file sets them: `GET /api/hello (dev)`.
   */
  name: string;
  /** Absolute path of the file that Nuxt does not use. */
  file: string;
  /** The file that Nuxt uses instead. For an auto-import it can also be a package or an import path. */
  shadowedBy: string;
}

/** A layout or a named route middleware that Nuxt uses, with its name. */
export interface NamedFile {
  name: string;
  /** Absolute path once aliases are resolved, or a bare module specifier. */
  file: string;
}

/** A page that lost to a page with the same path in the pages dir of another layer. */
export interface ShadowedPage extends ShadowedFile {
  /** The path of the file relative to the pages dir, without the extension. */
  name: string;
  /** The full paths of the routes that Nuxt makes from the file that it uses. */
  routes: string[];
}

/** A server route that Nitro uses. */
export interface RegistryServerRoute {
  /** The route as Nitro has it, such as `/api/orders/:id`. */
  route: string;
  /** Missing when the route answers each method. */
  method?: string;
  /**
   * The route file that the scan of Nitro found. Missing for a route of the `handlers` option or of
   * a module: such a route takes a URL, but no rule reports its use.
   */
  file?: string;
}

/** A path of a page of the app. */
export interface RegistryPage {
  /** The full path as the router of Vue has it, such as `/shop/:id()`. */
  path: string;
  /** Missing for a route with no page file. */
  file?: string;
}

export interface RegistryComponentDir {
  path: string;
  /** Glob Nuxt scans the dir with, relative to `path`. */
  pattern: string | string[];
  ignore: string[];
  /** Files matched when the registry was written, for the stale check. */
  files: string[];
}

export interface RegistryImportDir {
  /** The dir that Nuxt or Nitro scans for auto-imports, or the glob when the user gave one. */
  dir: string;
  /** The absolute globs that the scan used for the dir. */
  globs: string[];
  /**
   * The scan of the dir: `nuxt` for the app, `nitro` for the auto-import scan of Nitro. Only the
   * scan of the app uses the ignore rules of Nuxt.
   */
  scanner: 'nuxt' | 'nitro';
  /** Files that the globs matched when the registry was written, before Nuxt's ignore rules. */
  files: string[];
}

export interface RegistryImport {
  /** Name the symbol is auto-imported as. */
  name: string;
  /** Absolute path once aliases are resolved, or a bare module specifier. */
  from: string;
}

export interface Registry {
  version: typeof REGISTRY_VERSION;
  generator: { name: string; version: string; nuxt: string };
  /** Highest priority first, as Nuxt orders `_layers`. Older releases wrote no `modulesDir` or `publicDir`. */
  layers: Layer[];
  components: RegistryComponent[];
  shadowedComponents: ShadowedComponent[];
  shadowedLayouts: ShadowedFile[];
  shadowedMiddleware: ShadowedFile[];
  shadowedPages: ShadowedPage[];
  /** The auto-imports of the app that Nuxt does not use. */
  shadowedImports: ShadowedFile[];
  /** The route files that Nitro does not use, because the same path in another layer wins. */
  shadowedServerRoutes: ShadowedFile[];
  /** The auto-imports of Nitro from a file in a server dir that Nitro does not use. */
  shadowedServerImports: ShadowedFile[];
  componentDirs: RegistryComponentDir[];
  /**
   * Every dir that Nuxt or Nitro scans for auto-imports, for the stale check. `null` when the
   * module could not read them (it printed the reason): the check is off for this file.
   */
  importDirs: RegistryImportDir[] | null;
  /** The ignore rules of Nuxt. The stale check skips the new files that they match. */
  nuxtIgnore: NuxtIgnore;
  /** The project uses Nuxt Content, which can render any component by its name from a content file. */
  nuxtContent: boolean;
  imports: Record<Context, RegistryImport[]>;
  /** The layouts that Nuxt uses. Code uses a layout by its name. */
  layouts: NamedFile[];
  /** The named route middleware that Nuxt uses. A page cannot use global middleware by its name. */
  middleware: NamedFile[];
  /** The server routes of Nitro, for `layer-server-route`. Older releases wrote none. */
  serverRoutes?: RegistryServerRoute[];
  /** The paths of the pages of the app, for `layer-page`. Older releases wrote none. */
  pages?: RegistryPage[];
  /** The `layerscope` key of `nuxt.config`, when it sets layers or rules. Added in 0.1.0. */
  config?: ProjectConfig;
}
