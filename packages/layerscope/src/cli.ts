import { cac } from 'cac';

import { registerCheck } from '#src/commands/check.ts';
import { registerDrift } from '#src/commands/drift.ts';
import { registerFix } from '#src/commands/fix.ts';
import { registerGraph } from '#src/commands/graph.ts';
import { registerInit } from '#src/commands/init.ts';
import { registerMcp } from '#src/commands/mcp.ts';
import {
  EXIT_CLEAN,
  EXIT_ERROR,
  acceptDashedBooleans,
  assertConfigOption,
} from '#src/commands/shared.ts';
import { registerUnused } from '#src/commands/unused.ts';
import { registerWhy } from '#src/commands/why.ts';

export { EXIT_CLEAN, EXIT_ERROR, EXIT_VIOLATIONS } from '#src/commands/shared.ts';

function createCli(outputClosed?: AbortSignal): ReturnType<typeof cac> {
  const cli = cac('layerscope');
  registerInit(cli);
  registerCheck(cli, outputClosed);
  registerDrift(cli);
  registerFix(cli);
  registerWhy(cli);
  registerGraph(cli);
  registerUnused(cli);
  registerMcp(cli, outputClosed);
  acceptDashedBooleans(cli);
  cli.help();
  return cli;
}

/** Runs the CLI and resolves to its exit code. */
export async function run(
  argv: string[] = process.argv,
  outputClosed?: AbortSignal,
): Promise<number> {
  const cli = createCli(outputClosed);
  try {
    cli.parse(argv, { run: false });
    // cac keeps the arguments after `--` apart. They are positional arguments, also when they
    // start with `-`, so cac gives them to the command and stops on an argument it does not take.
    cli.args = [...cli.args, ...(cli.options['--'] as string[])];
    if (cli.matchedCommand === undefined) {
      if (cli.options.help === true) {
        return EXIT_CLEAN;
      }
      cli.outputHelp();
      return EXIT_ERROR;
    }
    assertConfigOption(cli.options.config);
    return await (cli.runMatchedCommand() as Promise<number>);
  } catch (error) {
    process.stderr.write(`layerscope: ${(error as Error).message}\n`);
    return EXIT_ERROR;
  }
}
