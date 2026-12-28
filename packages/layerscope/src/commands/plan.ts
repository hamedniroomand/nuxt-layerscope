import { analyze } from '#src/analyze/index.ts';
import { LayerscopeError } from '#src/errors.ts';
import { newLayer, planLayer, selectFiles } from '#src/plan/index.ts';
import { formatPlan, isPlanFormat, PLAN_FORMATS } from '#src/report/plan.ts';
import { currentDir, projectRoot } from '#src/utils/fs.ts';

import { isProject } from './project-arg.ts';
import type { Cli, CommonFlags } from './shared.ts';
import { EXIT_CLEAN, toSource, withCommonOptions, writeNotes } from './shared.ts';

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
