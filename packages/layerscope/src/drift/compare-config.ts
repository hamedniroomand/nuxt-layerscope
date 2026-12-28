import { hasProjectConfig, pickProjectConfig } from '#src/config/effective.ts';
import type { BaselineEntry } from '#src/types.ts';

import { baseConfig } from './base-config.ts';
import { isAbsentAt } from './git-files.ts';
import { hiddenBy } from './hidden.ts';
import type { Comparison } from './hidden.ts';
import { loosenings } from './loosened.ts';
import type { Loosened } from './loosened.ts';
import { baseOnProject } from './project-config.ts';

export interface ConfigDrift {
  loosened: Loosened[];
  /** The errors that the looser config hides. */
  hidden: BaselineEntry[];
  /** Why the config could not be compared. `--fail-on-loosening` must not pass then. */
  unchecked?: string;
  notes: string[];
}

const NONE: ConfigDrift = { loosened: [], hidden: [], notes: [] };

function unchecked(reason: string): ConfigDrift {
  return { ...NONE, unchecked: reason, notes: [`The config is not compared. ${reason}`] };
}

/** How the config is looser than at the base, and the errors that this hides. */
export async function compareConfig(input: Comparison): Promise<ConfigDrift> {
  const { options, base, fileConfig, result, renames } = input;
  const { rootDir } = options;
  // The file config has no project options, but some applied: they are from nuxt.config.
  if (
    !hasProjectConfig(pickProjectConfig(fileConfig)) &&
    hasProjectConfig(result.declaredConfig ?? {})
  ) {
    return unchecked(
      'The options are in the "layerscope" key of nuxt.config, and git has no evaluated value for them at the base. Move the options to layerscope.config.ts.',
    );
  }
  const found = await baseConfig({
    rootDir,
    ref: base,
    configFile: options.configFile,
    renames,
  });
  if (found.kind !== 'config') {
    return found.kind === 'none' ? NONE : unchecked(found.reason);
  }
  try {
    const config = baseOnProject(found.config, result.config, result.layers, layer =>
      isAbsentAt(rootDir, base, layer.root),
    );
    const names = result.layers.map(layer => layer.name);
    const loosened = loosenings(config, result.config, names);
    const hidden = loosened.length === 0 ? [] : await hiddenBy(config, input);
    return { loosened, hidden, notes: found.notes };
  } catch (error) {
    return unchecked(
      `Could not apply the config of ${base} to the project: ${(error as Error).message}`,
    );
  }
}
