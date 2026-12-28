import { prepareNuxt } from '#src/analyze/prepare.ts';
import { assertBaselineOption } from '#src/baseline/index.ts';
import { redirectStdout } from '#src/mcp/stdio.ts';
import { projectRoot } from '#src/utils/fs.ts';
import { packageVersion } from '#src/version.ts';

import type { Cli, CommonFlags } from './shared.ts';
import { toSource, withCommonOptions } from './shared.ts';

export interface McpFlags extends CommonFlags {
  baseline?: string;
}

function prepareForMcp(rootDir: string, prepare: boolean): string | undefined {
  if (!prepare) {
    return undefined;
  }
  try {
    // Its output goes to stderr (prepare.ts), so stdout stays JSON-RPC.
    prepareNuxt(rootDir);
    return undefined;
  } catch (error) {
    // A project that cannot be prepared does not stop the server: the first call reports it.
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(`layerscope: ${message}\n`);
    return message;
  }
}

export async function mcp(
  root: string | undefined,
  flags: McpFlags,
  outputClosed?: AbortSignal,
): Promise<number> {
  assertBaselineOption(flags.baseline);
  const rootDir = projectRoot(root);
  const startupError = prepareForMcp(rootDir, flags.prepare === true);
  // Loaded here, so the other commands do not load the server.
  const { runMcp } = await import('#src/mcp/index.ts');
  const stop = (): void => {
    process.stdin.destroy();
  };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
  outputClosed?.addEventListener('abort', stop, { once: true });
  if (outputClosed?.aborted === true) {
    stop();
  }
  const stdout = redirectStdout(process.stdout, process.stderr);
  try {
    return await runMcp({
      rootDir,
      configFile: flags.config,
      source: toSource(flags.source),
      baseline: flags.baseline,
      version: packageVersion(),
      input: process.stdin,
      write: stdout.rpc,
      outputClosed,
      ...(startupError === undefined ? {} : { startupError }),
    });
  } catch (error) {
    // Destroying an input stream while its async iterator waits can reject the iterator.
    // A disconnected client is a normal shutdown; other stream failures still propagate.
    if (
      outputClosed?.aborted === true &&
      (error as NodeJS.ErrnoException | null)?.code === 'ERR_STREAM_PREMATURE_CLOSE'
    ) {
      return 0;
    }
    throw error;
  } finally {
    outputClosed?.removeEventListener('abort', stop);
    stdout.restore();
    process.off('SIGINT', stop);
    process.off('SIGTERM', stop);
  }
}

export function registerMcp(cli: Cli, outputClosed?: AbortSignal): void {
  withCommonOptions(
    cli
      .command('mcp [root]', 'Start an MCP server over stdio for coding assistants')
      .option(
        '--baseline <file>',
        'Findings to accept, relative to the root. Default: the "baseline" key of the config, else layerscope-baseline.json',
      ),
  ).action(async (root: string | undefined, flags: McpFlags) => {
    const code = await mcp(root, flags, outputClosed);
    return code;
  });
}
