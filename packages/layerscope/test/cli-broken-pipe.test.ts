import { spawn, spawnSync } from 'node:child_process';
import { closeSync, existsSync, openSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { afterEach, describe, expect, it } from 'vite-plus/test';

import { project, page, write } from './watch-project.ts';

const BIN = fileURLToPath(new URL('../src/bin.ts', import.meta.url));
const dirs: string[] = [];

function fixture(count = 1): string {
  const root = project(count);
  dirs.push(root);
  return root;
}

afterEach(() => {
  for (const root of dirs.splice(0)) {
    rmSync(root, { recursive: true, force: true });
  }
});

interface Result {
  code: number | null;
  stdout: string;
  stderr: string;
}

/** Close the actual CLI's output before it writes. Keep MCP stdin open until it exits. */
async function closedReader(
  args: string[],
  input?: string,
  stream: 'stdout' | 'stderr' = 'stdout',
): Promise<Result> {
  const child = spawn(process.execPath, [BIN, ...args], { stdio: ['pipe', 'pipe', 'pipe'] });
  child[stream].destroy();
  // A baseline crash can close the input pipe before the test writes its request.
  child.stdin.on('error', () => {
    // The process may already be closed.
  });
  if (input === undefined) {
    child.stdin.end();
  } else {
    child.stdin.write(input);
  }
  let stdout = '';
  child.stdout.setEncoding('utf8').on('data', (text: string) => {
    stdout += text;
  });
  let stderr = '';
  child.stderr.setEncoding('utf8').on('data', (text: string) => {
    stderr += text;
  });
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    child.kill('SIGKILL');
  }, 30_000);
  try {
    const code = await new Promise<number | null>((resolve, reject) => {
      child.once('error', reject);
      child.once('close', resolve);
    });
    expect(timedOut, stderr).toBe(false);
    return { code, stdout, stderr };
  } finally {
    clearTimeout(timer);
    child.stdin.destroy();
  }
}

describe('One-shot CLI output to a closed pipe', () => {
  it('preserves a successful short report', async () => {
    const result = await closedReader(['graph', fixture()]);
    expect(result.code, result.stderr).toBe(0);
    expect(result.stderr).not.toContain('EPIPE');
  });

  it('ignores a closed diagnostic reader without failing the command', async () => {
    // `--verbose` makes the command write to stderr.
    const args = ['graph', fixture(), '--verbose'];
    const complete = spawnSync(process.execPath, [BIN, ...args], {
      encoding: 'utf8',
      timeout: 30_000,
    });
    expect(complete.stderr).not.toBe('');
    const result = await closedReader(args, undefined, 'stderr');
    expect(result.code).toBe(0);
    expect(result.stdout).not.toBe('');
    expect(result.stdout).toBe(complete.stdout);
  });

  it('preserves violations for a report larger than a pipe buffer', async () => {
    const root = fixture(450);
    write(
      root,
      'layerscope.config.mjs',
      "export default { layers: { a: { path: 'layers/a' } }, rules: { 'unresolved-reference': 'error' } };\n",
    );
    for (let index = 0; index < 450; index += 1) {
      write(root, `layers/a/app/pages/p${index}.vue`, page('../missing'));
    }
    const args = ['check', root, '--format', 'json'];
    const complete = spawnSync(process.execPath, [BIN, ...args], {
      encoding: 'utf8',
      timeout: 30_000,
    });
    expect(complete.status, complete.stderr).toBe(1);
    expect(Buffer.byteLength(complete.stdout)).toBeGreaterThan(64 * 1024);
    const result = await closedReader(args);
    expect(result.code, result.stderr).toBe(1);
    expect(result.stderr).not.toContain('EPIPE');
  });
});

describe('Long-running CLI output to a closed pipe', () => {
  it('stops watch instead of continuing without an output reader', async () => {
    const result = await closedReader(['check', fixture(), '--watch']);
    expect(result.code, result.stderr).toBe(0);
    expect(result.stderr).not.toContain('EPIPE');
  });

  it('stops MCP when its client can no longer read replies', async () => {
    const request = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} });
    const result = await closedReader(['mcp', fixture()], `${request}\n`);
    expect(result.code, result.stderr).toBe(0);
    expect(result.stderr).not.toContain('EPIPE');
  });

  it.skipIf(!existsSync('/dev/full'))('does not ignore ENOSPC', () => {
    const fd = openSync('/dev/full', 'w');
    try {
      const result = spawnSync(process.execPath, [BIN, 'graph', fixture()], {
        encoding: 'utf8',
        stdio: ['ignore', fd, 'pipe'],
      });
      expect(result.status).not.toBe(0);
      expect(result.stderr).toContain('ENOSPC');
    } finally {
      closeSync(fd);
    }
  });
});
