import { runAffected } from '#src/affected/run.ts';
import { analyze } from '#src/analyze/index.ts';
import { LayerscopeError } from '#src/errors.ts';
import { givenChanges, stagedChanges, workingChanges } from '#src/git/changes.ts';
import type { Changes } from '#src/git/changes.ts';
import { AFFECTED_FORMATS, formatAffected, isAffectedFormat } from '#src/report/affected.ts';
import { projectRoot } from '#src/utils/fs.ts';

import { isProject } from './project-arg.ts';
import type { Cli, CommonFlags } from './shared.ts';
import { EXIT_CLEAN, textOption, toSource, withCommonOptions, writeNotes } from './shared.ts';

export interface AffectedFlags extends CommonFlags {
  staged?: boolean;
  changed?: boolean;
  since?: unknown;
}

/** The changes of the flags and the files, as `check` selects them. */
function selectChanges(
  rootDir: string,
  files: string[],
  { staged, changed }: AffectedFlags,
  since: string | undefined,
): Changes {
  const diff = changed === true || since !== undefined;
  if ([staged === true, diff, files.length > 0].filter(Boolean).length > 1) {
    throw new LayerscopeError('Use one of --staged, --changed (or --since) and file arguments.');
  }
  if (staged === true) {
    return stagedChanges(rootDir);
  }
  return files.length > 0 ? givenChanges(rootDir, files) : workingChanges(rootDir, since);
}

export async function affected(
  root: string | undefined,
  files: string[],
  flags: AffectedFlags,
  rawArgs: string[],
): Promise<number> {
  const { format } = flags;
  if (!isAffectedFormat(format)) {
    throw new LayerscopeError(`Unknown format "${format}". Use ${AFFECTED_FORMATS.join(', ')}.`);
  }
  const rooted = root !== undefined && isProject(root);
  const inputs = root === undefined || rooted ? files : [root, ...files];
  const rootDir = projectRoot(rooted ? root : undefined);
  const since = textOption('--since', flags.since, rawArgs);
  const changes = selectChanges(rootDir, inputs, flags, since);
  const { report, notes, result } = await runAffected(changes, async () => {
    const analysis = await analyze({
      rootDir,
      configFile: flags.config,
      prepare: flags.prepare,
      source: toSource(flags.source),
      extraFiles: true,
    });
    return analysis;
  });
  process.stdout.write(formatAffected(report, format));
  for (const note of notes) {
    process.stderr.write(`layerscope: ${note}\n`);
  }
  if (result !== null) {
    writeNotes(result, flags.verbose === true);
  }
  return EXIT_CLEAN;
}

export function registerAffected(cli: Cli): void {
  withCommonOptions(
    cli
      .command('affected [root] [...files]', 'List the layers that a change touches')
      .option('--changed', 'The files that changed since the default branch (default)')
      .option('--since <ref>', 'The files that changed since the merge base with a git ref')
      .option('--staged', 'The files staged for commit')
      .option('--format <format>', `Output format: ${AFFECTED_FORMATS.join(', ')}`, {
        default: 'text',
      }),
  ).action(async (root: string | undefined, files: string[], flags: AffectedFlags) => {
    const code = await affected(root, files, flags, cli.rawArgs);
    return code;
  });
}
