import { existsSync, statSync } from 'node:fs';

import { resolve } from 'pathe';

import { analyze } from '#src/analyze/index.ts';
import { CONFIG_NAMES } from '#src/config/load.ts';
import { LayerscopeError } from '#src/errors.ts';
import { newLayer, planLayer, selectFiles } from '#src/plan/index.ts';
import { formatPlan, isPlanFormat, PLAN_FORMATS } from '#src/report/plan.ts';
import { currentDir, projectRoot } from '#src/utils/fs.ts';

import type { Cli, CommonFlags } from './shared.ts';
import { EXIT_CLEAN, toSource, withCommonOptions, writeNotes } from './shared.ts';

const NUXT_CONFIGS = ['ts', 'js', 'mjs', 'mts'].map(ext => `nuxt.config.${ext}`);

function holds(dir: string, names: string[]): boolean {
  return names.some(name => existsSync(resolve(dir, name)));
}

/**
 * Whether the first argument is the root and not the first file. A layer folder also has a
 * `nuxt.config`, so that counts only when the current dir is not a Nuxt project itself.
 */
function isProject(input: string): boolean {
  const dir = resolve(currentDir(), input);
  if (!existsSync(dir) || !statSync(dir).isDirectory()) {
    return false;
  }
  if (dir === resolve(currentDir()) || holds(dir, ['.nuxt', ...CONFIG_NAMES])) {
    return true;
  }
  return holds(dir, NUXT_CONFIGS) && !holds(currentDir(), ['.nuxt', ...NUXT_CONFIGS]);
}

export async function plan(
  layer: string,
  root: string | undefined,
  files: string[],
  flags: CommonFlags,
): Promise<number> {
  const { format } = flags;
  if (!isPlanFormat(format)) {
    throw new LayerscopeError(`Unknown format "${format}". Use ${PLAN_FORMATS.join(', ')}.`);
  }
  const rooted = root !== undefined && isProject(root);
  const inputs = root === undefined || rooted ? files : [root, ...files];
  // Before the analysis: a path that matches nothing needs no wait.
  const selected = await selectFiles(inputs, currentDir());
  const result = await analyze({
    rootDir: projectRoot(rooted ? root : undefined),
    configFile: flags.config,
    prepare: flags.prepare,
    source: toSource(flags.source),
    extraFiles: true,
  });
  const report = planLayer(result, newLayer(layer, result), selected);
  process.stdout.write(formatPlan(report, format, result.rootDir));
  writeNotes(result, flags.verbose === true);
  return EXIT_CLEAN;
}

export function registerPlan(cli: Cli): void {
  withCommonOptions(
    cli
      .command('plan <layer> [root] [...files]', 'Show what happens if files become a new layer')
      .option('--format <format>', `Output format: ${PLAN_FORMATS.join(', ')}`, {
        default: 'text',
      }),
  ).action(plan);
}
