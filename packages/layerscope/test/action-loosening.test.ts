// These tests run bash scripts with a stub CLI, so they need a Unix shell. CI runs on Ubuntu only.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

import { join, resolve } from 'pathe';
import { describe, expect, it } from 'vite-plus/test';

import { tempDir } from '#test/watch-project.ts';

import { setup } from './action-helpers.ts';

const SCRIPT = resolve(import.meta.dirname, '../../../scripts/loosening.sh');
const ACTION = readFileSync(join(import.meta.dirname, '../../../action.yml'), 'utf8');

const dirOf = (output: string): string => /^dir=(.*)$/mu.exec(output)?.[1] ?? '';

describe('drift.sh with fail-on-loosening', () => {
  const env = { GITHUB_BASE_REF: 'main', INPUT_FAIL_ON_LOOSENING: 'true' };

  it('gives --fail-on-loosening to the CLI only with the input', () => {
    expect(setup(false).report(env).summary).toContain('--fail-on-loosening');
    const without = setup(false).report({ GITHUB_BASE_REF: 'main' });
    expect(without.summary).not.toContain('--fail-on-loosening');
  });

  it('posts the block of a looser config and writes the base to `loosened`', () => {
    const t = setup(false);
    const result = t.drift({
      ...env,
      INPUT_COMMENT: 'true',
      PR_NUMBER: '7',
      STUB_LS_LOOSENING: '1',
      STUB_GRAPHQL: t.answer({
        data: {
          repository: {
            pullRequest: { comments: { pageInfo: { hasNextPage: false }, nodes: [] } },
          },
        },
      }),
    });
    expect(result.status).toBe(0);
    expect(result.output).toBe('comment=created\n');
    expect(result.summary).toContain('Config is looser, and hides 1 error:');
    expect(result.summary).toContain('  allow      shop → admin');
    const report = t.report({ ...env, STUB_LS_LOOSENING: '1' });
    const dir = dirOf(report.output);
    expect(readFileSync(join(dir, 'state'), 'utf8')).toBe('report');
    expect(readFileSync(join(dir, 'loosened'), 'utf8')).toBe('origin/main');
    expect(existsSync(join(dir, 'grew'))).toBe(false);
  });

  it('says failed for an exit 1 without the line', () => {
    const result = setup(false).report({ ...env, STUB_LS_STATUS: '1' });
    const dir = dirOf(result.output);
    expect(readFileSync(join(dir, 'state'), 'utf8')).toBe('failed');
    expect(existsSync(join(dir, 'loosened'))).toBe(false);
  });
});

/** Runs loosening.sh on a report folder with these files. */
function gate(
  files: Record<string, string>,
  env: Record<string, string> = {},
): { status: number | null; out: string } {
  const dir = join(tempDir(), 'report');
  mkdirSync(dir);
  for (const [name, content] of Object.entries(files)) {
    writeFileSync(join(dir, name), content);
  }
  const result = spawnSync(SCRIPT, {
    encoding: 'utf8',
    env: { PATH: process.env.PATH, REPORT_DIR: dir, ...env },
  });
  return { status: result.status, out: result.stdout };
}

describe('loosening.sh', () => {
  const looser = { state: 'report', loosened: 'origin/main' };

  it('fails for a looser config, and passes with the label', () => {
    expect(gate(looser)).toEqual({
      status: 1,
      out: '::error title=layerscope drift::The config is looser than at origin/main. See the drift report in the job summary. On a pull request, the label "layerscope: accept loosening" accepts it.\n',
    });
    expect(gate(looser, { ACCEPT_LOOSENING: 'true' }).status).toBe(0);
  });

  it('passes a report without a looser config, and an event with no base', () => {
    expect(gate({ state: 'report' })).toEqual({ status: 0, out: '' });
    expect(gate({ state: 'skipped', nobase: '' }).status).toBe(0);
  });

  it.each(['failed', 'skipped'])('fails for a %s report, also with the label', state => {
    expect(gate({ state }, { ACCEPT_LOOSENING: 'true' }).status).toBe(1);
  });

  it('escapes the base for the workflow command', () => {
    expect(gate({ state: 'report', loosened: 'a%\n::x' }).out).toContain('at a%25%0A::x.');
  });
});

describe('action.yml, the loosening step', () => {
  it('runs after the comment, only with the input, and reads the label of a pull request', () => {
    const start = ACTION.indexOf('    - name: Fail on a looser config or a missing report');
    expect(start).toBeGreaterThan(ACTION.indexOf('    - name: Post the drift comment'));
    const step = ACTION.slice(start, ACTION.indexOf('    - name: Fail on drift growth'));
    expect(step).toContain("if: ${{ always() && inputs.fail-on-loosening == 'true' }}");
    expect(step).toContain("labels.*.name, 'layerscope: accept loosening')");
    expect(step).toContain('run: \'"$GITHUB_ACTION_PATH/scripts/loosening.sh"\'');
    expect(step).not.toContain('github.token');
  });
});
