import { existsSync } from 'node:fs';

import { resolve } from 'pathe';

import { CONFIG_NAMES } from '#src/config/load.ts';
import { currentDir, isDirectory } from '#src/utils/fs.ts';

const NUXT_CONFIGS = ['ts', 'js', 'mjs', 'mts'].map(ext => `nuxt.config.${ext}`);

function holds(dir: string, names: string[]): boolean {
  return names.some(name => existsSync(resolve(dir, name)));
}

/**
 * Whether the first argument of `[root] [...files]` is the root and not the first file. A layer
 * folder also has a `nuxt.config`, so that counts only when the current dir is not a Nuxt project.
 */
export function isProject(input: string): boolean {
  const dir = resolve(currentDir(), input);
  if (!isDirectory(dir)) {
    return false;
  }
  if (dir === resolve(currentDir()) || holds(dir, ['.nuxt', ...CONFIG_NAMES])) {
    return true;
  }
  return holds(dir, NUXT_CONFIGS) && !holds(currentDir(), ['.nuxt', ...NUXT_CONFIGS]);
}
