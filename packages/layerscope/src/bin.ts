#!/usr/bin/env node
import { hideWasiWarning } from '#src/hide-wasi-warning.ts';

const outputClosed = new AbortController();

function ignoreBrokenPipe(error: NodeJS.ErrnoException): void {
  if (error.code !== 'EPIPE') {
    throw error;
  }
}

// One-shot commands still finish and report their own exit code. A watcher or MCP server
// stops when stdout can no longer be read; a closed diagnostic stream alone is not a stop.
process.stdout.on('error', (error: NodeJS.ErrnoException): void => {
  ignoreBrokenPipe(error);
  outputClosed.abort();
});
process.stderr.on('error', ignoreBrokenPipe);

// The filter must exist before oxc-parser loads, so the CLI loads after it. A static import would
// let the bundler load oxc-parser first.
hideWasiWarning();
const { run } = await import('#src/cli.ts');

process.exitCode = await run(process.argv, outputClosed.signal);
