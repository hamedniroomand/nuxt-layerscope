import { existsSync, readdirSync } from 'node:fs';

import { join } from 'pathe';

import type { Layer } from '#src/types.ts';
import { realPath } from '#src/utils/fs.ts';

import { isPackageLayer } from './package-layer.ts';
import { remoteLayerName } from './remote-layer.ts';

/** Where a layer comes from: how the project got it, as far as its root tells. */
export type LayerOrigin = 'project' | 'layers/' | 'extends' | 'package' | 'remote';

/** The real roots of the dirs in `layers/`, which Nuxt registers by itself. */
function autoRoots(rootDir: string): Set<string> {
  const dir = join(rootDir, 'layers');
  const names = existsSync(dir) ? readdirSync(dir) : [];
  // A link in `layers/` has another real path than the dir that holds it.
  return new Set(names.map(name => realPath(join(dir, name))));
}

/** A clone of c12, or a dir inside one, such as a layer that a remote layer extends. */
function isRemoteLayer(layer: Layer): boolean {
  return remoteLayerName(layer.root) !== null || layer.root.includes('/node_modules/.c12/');
}

/** The origin of each layer of the project at `rootDir`, a real path. */
export function originLookup(rootDir: string): (layer: Layer) => LayerOrigin {
  const auto = autoRoots(rootDir);
  return layer => {
    if (layer.root === rootDir) {
      return 'project';
    }
    if (auto.has(layer.root)) {
      return 'layers/';
    }
    if (isRemoteLayer(layer)) {
      return 'remote';
    }
    return isPackageLayer(layer) ? 'package' : 'extends';
  };
}
