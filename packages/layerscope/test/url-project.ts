import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';

import { dirname, join } from 'pathe';
import { onTestFinished } from 'vite-plus/test';

import type { Registry, RegistryPage, RegistryServerRoute } from '#src/registry/schema.ts';

import { makeLayer, makeRegistry } from './factories.ts';

/** `admin` owns the routes and a page, `web` and `shared` are the other layers. */
const LAYERS = ['web', 'admin', 'shared'];

export function write(root: string, path: string, content: string): void {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), content);
}

export interface UrlProjectData {
  /** `route`, the file relative to the root (none: a route of a module), and the method. */
  routes?: [route: string, file?: string, method?: string][];
  pages?: [path: string, file?: string][];
  /** The auto-imports of the app that a layer has, as name and file. */
  imports?: [name: string, file: string][];
  /** The registry of an older release, with no `serverRoutes` and no `pages`. */
  old?: boolean;
}

/** A project with a registry as the Nuxt module writes it. */
export function urlProject(files: Record<string, string>, data: UrlProjectData = {}): string {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'layerscope-url-')));
  onTestFinished(() => {
    rmSync(root, { recursive: true, force: true });
  });
  const routes: RegistryServerRoute[] = (data.routes ?? []).map(([route, file, method]) =>
    Object.assign(
      { route },
      method === undefined ? {} : { method },
      file === undefined ? {} : { file: join(root, file) },
    ),
  );
  const pages: RegistryPage[] = (data.pages ?? []).map(([path, file]) =>
    Object.assign({ path }, file === undefined ? {} : { file: join(root, file) }),
  );
  const targets = [...routes, ...pages].flatMap(entry => entry.file ?? []);
  for (const file of targets) {
    write(root, file.slice(root.length + 1), '<template><div /></template>\n');
  }
  for (const [path, content] of Object.entries(files)) {
    write(root, path, content);
  }
  const registry: Registry = {
    ...makeRegistry(),
    layers: LAYERS.map(name => makeLayer(name, join(root, 'layers', name))),
    imports: {
      app: (data.imports ?? []).map(([name, file]) => ({ name, from: join(root, file) })),
      server: [],
      shared: [],
    },
    ...(data.old === true ? {} : { serverRoutes: routes, pages }),
  };
  write(root, '.nuxt/layerscope/registry.json', JSON.stringify(registry));
  return root;
}
