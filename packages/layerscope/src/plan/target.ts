import { existsSync, readdirSync } from 'node:fs';

import { join, relative } from 'pathe';

import { LayerscopeError } from '#src/errors.ts';
import { nuxtVersion } from '#src/nuxt/kit.ts';
import type { AnalyzeResult, Layer } from '#src/types.ts';

const NAME = /^[A-Za-z0-9][\w-]*$/u;

/**
 * Nuxt 4 reads the app files of a layer in `app/`, Nuxt 3 in the layer root. Without a `nuxt`
 * package, the layout of the root layer tells.
 */
function usesAppDir(result: AnalyzeResult, root: Layer): boolean {
  const version = nuxtVersion(result.rootDir);
  return version === null ? root.srcDir === join(root.root, 'app') : version[0] >= 4;
}

function assertNewName(name: string, result: AnalyzeResult): void {
  if (!NAME.test(name)) {
    throw new LayerscopeError(
      `"${name}" cannot name a layer. Use letters, digits, "-" and "_"; it is a folder in layers/.`,
    );
  }
  const dir = join(result.rootDir, 'layers', name);
  const taken =
    result.layers.some(layer => layer.name === name) ||
    Object.hasOwn(result.config.layers ?? {}, name) ||
    (existsSync(dir) && readdirSync(dir).length > 0);
  if (taken) {
    throw new LayerscopeError(`A layer "${name}" exists already. Give the new layer another name.`);
  }
}

/** The layer that `layers/<name>` will be. */
export function newLayer(name: string, result: AnalyzeResult): Layer {
  assertNewName(name, result);
  const project = result.layers.find(layer => layer.root === result.rootDir) ?? result.layers[0];
  const root = join(result.rootDir, 'layers', name);
  const shared = relative(project.root, project.sharedDir);
  const srcDir = usesAppDir(result, project) ? join(root, 'app') : root;
  return {
    name,
    root,
    srcDir,
    serverDir: join(root, 'server'),
    sharedDir: join(root, shared.startsWith('..') ? 'shared' : shared),
    modulesDir: join(root, 'modules'),
    publicDir: join(root, 'public'),
    defaultComponents: true,
    defaultImports: true,
  };
}
