import { existsSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import type { Jiti } from 'jiti';
import { createJiti } from 'jiti';
import { resolve } from 'pathe';

import { cannotRead } from '#src/baseline/input.ts';
import { LayerscopeError } from '#src/errors.ts';
import type { LayerscopeConfig } from '#src/types.ts';
import { realPath } from '#src/utils/fs.ts';

import { forgetCommonJs, importNative, isNodeModule } from './native.ts';
import { validateConfig } from './validate.ts';

export const CONFIG_NAMES = [
  'layerscope.config.ts',
  'layerscope.config.mts',
  'layerscope.config.js',
  'layerscope.config.mjs',
];

/**
 * Config files import `defineConfig` from this package. Aliasing it to our own module lets
 * them load even when layerscope runs through npx without being a project dependency.
 */
function defineConfigModule(): string {
  const candidates = ['./define.ts', './define.mjs'].map(path =>
    fileURLToPath(new URL(path, import.meta.url)),
  );
  return candidates.find(path => existsSync(path)) ?? candidates[0];
}

/**
 * Whether the config file is there. Only a missing file, or a missing folder or a file in place of
 * a folder on its path, means "not there". Any other error, for example no permission on a
 * folder, stops the run: without it, the run would go on with no config.
 */
export function isConfigThere(file: string): boolean {
  try {
    statSync(file);
    return true;
  } catch (error) {
    const { code } = error as NodeJS.ErrnoException;
    if (code === 'ENOENT' || code === 'ENOTDIR') {
      return false;
    }
    throw cannotRead(file, error);
  }
}

function findConfigFile(rootDir: string, configFile?: string): string | null {
  if (configFile !== undefined) {
    const file = realPath(resolve(rootDir, configFile));
    if (!isConfigThere(file)) {
      throw new LayerscopeError(`Config file not found: ${file}`);
    }
    return file;
  }
  return CONFIG_NAMES.map(name => resolve(rootDir, name)).find(path => isConfigThere(path)) ?? null;
}

function createLoader(): Jiti {
  const self = defineConfigModule();
  return createJiti(import.meta.url, {
    alias: { 'nuxt-layerscope': self, layerscope: self },
    moduleCache: false,
  });
}

function toConfig(value: unknown, file: string): LayerscopeConfig {
  if (typeof value !== 'object' || value === null) {
    throw new LayerscopeError(`${file} must default-export a config object`);
  }
  validateConfig(value, file);
  return value;
}

function loadFailed(file: string, error: unknown): LayerscopeError {
  return new LayerscopeError(`Failed to load ${file}: ${(error as Error).message}`);
}

export async function loadConfig(rootDir: string, configFile?: string): Promise<LayerscopeConfig> {
  const file = findConfigFile(rootDir, configFile);
  if (file === null) {
    return {};
  }
  const native = isNodeModule(file) ? await importNative(file) : undefined;
  if (native !== undefined && 'value' in native) {
    return toConfig(native.value, file);
  }
  // A config that jiti loads but Node does not, or one that throws, is run a second time here. When
  // both fail, the error of Node is the one to show: it says what is wrong with the file itself.
  const config = await createLoader()
    .import(file, { default: true })
    .catch((error: unknown) => {
      throw loadFailed(file, native === undefined ? error : native.error);
    });
  return toConfig(config, file);
}

function requireConfig(file: string): unknown {
  forgetCommonJs(file);
  try {
    return createLoader()(file);
  } catch (error) {
    throw loadFailed(file, error);
  }
}

/**
 * A config from its text, with no file written. `file` is the name it has in the project, so its
 * imports resolve from there. `label` names it in messages. `drift` reads the config at a git ref.
 */
export async function evalConfig(
  source: string,
  file: string,
  label: string,
): Promise<LayerscopeConfig> {
  const module = (await createLoader().evalModule(source, {
    filename: file,
    id: file,
    async: true,
    forceTranspile: true,
  })) as { default?: unknown } | null;
  return toConfig(module?.default ?? module, label);
}

/** For callers that cannot await, such as lint rules. */
export function loadConfigSync(rootDir: string): LayerscopeConfig {
  const file = findConfigFile(rootDir);
  if (file === null) {
    return {};
  }
  const module = requireConfig(file) as { default?: unknown } | null;
  return toConfig(module?.default ?? module, file);
}

export { findConfigFile };
