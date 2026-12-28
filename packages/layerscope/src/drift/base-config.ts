import { join, relative, resolve } from 'pathe';

import { hasProjectConfig, pickProjectConfig } from '#src/config/effective.ts';
import { CONFIG_NAMES, evalConfig } from '#src/config/load.ts';
import type { LayerscopeConfig } from '#src/types.ts';
import { realPath } from '#src/utils/fs.ts';

import { fileAt } from './git-files.ts';
import type { Rename } from './git.ts';

const NUXT_CONFIGS = ['nuxt.config.ts', 'nuxt.config.mts', 'nuxt.config.js', 'nuxt.config.mjs'];
/** The `layerscope` key of an object. A comment line does not match. */
const NUXT_KEY = /(?:^|[{,])\s*(['"]?)layerscope\1\s*:/mu;
/** An import of a file of the project: a relative path, or an alias of Nuxt. */
const PROJECT_IMPORT =
  /(?:\bfrom|\bimport|\brequire\s*\(|\bimport\s*\()\s*(['"])(?:\.|\/|~|@@?\/|#)[^'"]*\1/u;

export type BaseConfig =
  /** The base has no config, so there is nothing to compare. */
  | { kind: 'none' }
  | { kind: 'config'; config: LayerscopeConfig; notes: string[] }
  /** The base may have a config, but drift cannot read it. */
  | { kind: 'unchecked'; reason: string };

export interface BaseConfigQuery {
  rootDir: string;
  ref: string;
  /** The `--config` option. */
  configFile?: string;
  renames: Map<string, Rename>;
}

/**
 * The names that the config can have on the base, relative to the root. The default names come after
 * the file of `--config`: a change can add this file and the option, and must not lose the config
 * that the base used before.
 */
function configNames({ rootDir, configFile, renames }: BaseConfigQuery): string[] {
  if (configFile === undefined) {
    return CONFIG_NAMES;
  }
  const root = realPath(rootDir);
  const name = relative(root, realPath(resolve(root, configFile)));
  const rename = renames.get(name);
  return [rename !== undefined && rename.score >= 50 ? rename.from : name, ...CONFIG_NAMES];
}

/** The first of `names` that the base has, with its text. */
function firstAt(query: BaseConfigQuery, names: string[]): { name: string; text: string } | null {
  for (const name of names) {
    const text = fileAt(query.rootDir, query.ref, name);
    if (text !== null) {
      return { name, text };
    }
  }
  return null;
}

function inNuxtConfig(query: BaseConfigQuery): boolean {
  return NUXT_KEY.test(firstAt(query, NUXT_CONFIGS)?.text ?? '');
}

async function evaluate(query: BaseConfigQuery): Promise<BaseConfig> {
  const found = firstAt(query, configNames(query));
  const label = `${found?.name} at ${query.ref}`;
  const config =
    found === null
      ? {}
      : await evalConfig(found.text, join(realPath(query.rootDir), found.name), label);
  // Git has no evaluated value of nuxt.config, so options there cannot be compared.
  if (!hasProjectConfig(pickProjectConfig(config)) && inNuxtConfig(query)) {
    return {
      kind: 'unchecked',
      reason: `nuxt.config at ${query.ref} has a "layerscope" key, and git has no evaluated value for it.`,
    };
  }
  if (found === null) {
    return { kind: 'none' };
  }
  const notes = PROJECT_IMPORT.test(found.text)
    ? [
        `${found.name} at ${query.ref} imports a file of the project. That file is read from the working tree, so the comparison of the config may not be exact.`,
      ]
    : [];
  return { kind: 'config', config, notes };
}

/** The config that the project had at `ref`. No file is written. */
export async function baseConfig(query: BaseConfigQuery): Promise<BaseConfig> {
  try {
    return await evaluate(query);
  } catch (error) {
    return {
      kind: 'unchecked',
      reason: `Could not load the config at ${query.ref}: ${(error as Error).message}`,
    };
  }
}
