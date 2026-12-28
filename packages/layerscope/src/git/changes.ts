/**
 * Every file that a change touches, also the ones that `check` skips: files that are not source
 * files, deleted files and both sides of a rename. `layerscope affected` reads them.
 */
import { existsSync, statSync } from 'node:fs';

import { relative, resolve } from 'pathe';

import { LayerscopeError } from '#src/errors.ts';
import { realPath } from '#src/utils/fs.ts';
import { git, splitNul, topLevel, tryGit } from '#src/utils/git.ts';

import { assertRepository, diffBase } from './selection.ts';

export type ChangeStatus = 'added' | 'deleted' | 'modified';

export interface Change {
  /** Absolute. */
  file: string;
  status: ChangeStatus;
  /** The git object with the text before the change, `<ref>:<path>`; `null` for a new file. */
  was: string | null;
}

export interface Changes {
  changes: Change[];
  /** The top dir of the git work tree; `null` when the files are given and there is none. */
  top: string | null;
}

const STATUSES: Record<string, ChangeStatus> = { A: 'added', D: 'deleted' };

/** `--no-renames`: a rename is a deleted file and an added one, so it counts for both sides. */
function diffChanges(top: string, ref: string, ...args: string[]): Change[] {
  const fields = splitNul(
    git(top, 'diff', '--name-status', '-z', '--no-renames', '--no-relative', ...args),
  );
  return fields.flatMap((status, index) => {
    if (index % 2 !== 0) {
      return [];
    }
    const path = fields[index + 1];
    const known = STATUSES[status[0]] ?? 'modified';
    const was = known === 'added' ? null : `${ref}:${path}`;
    return [{ file: resolve(top, path), status: known, was }];
  });
}

function added(top: string, ...args: string[]): Change[] {
  return splitNul(git(top, 'ls-files', '-z', ...args)).map(path => ({
    file: resolve(top, path),
    status: 'added',
    was: null,
  }));
}

/** Before the first commit, every file is new, and a file can be gone from the index. */
function beforeFirstCommit(top: string): Change[] {
  const gone = splitNul(git(top, 'ls-files', '--deleted', '-z'));
  const missing = new Set(gone.map(path => resolve(top, path)));
  return [
    ...added(top).filter(change => !missing.has(change.file)),
    ...added(top, '--others', '--exclude-standard'),
    ...gone.map(path => ({
      file: resolve(top, path),
      status: 'deleted' as const,
      was: `:${path}`,
    })),
  ];
}

function workTreeOf(rootDir: string): string {
  return realPath(topLevel(rootDir));
}

/** The files that are staged for commit. */
export function stagedChanges(rootDir: string): Changes {
  assertRepository(rootDir, '--staged');
  const top = workTreeOf(rootDir);
  return { changes: diffChanges(top, 'HEAD', '--cached'), top };
}

/** The files that differ from the base commit in the working tree, and untracked files. */
export function workingChanges(rootDir: string, since?: string): Changes {
  const base = diffBase(rootDir, since);
  const top = workTreeOf(rootDir);
  const changes =
    base === null
      ? beforeFirstCommit(top)
      : [...diffChanges(top, base, base), ...added(top, '--others', '--exclude-standard')];
  return { changes, top };
}

/** Where git last had a file that is gone: the index, `HEAD`, or the commit before it was deleted. */
function lastText(top: string, path: string): string | null {
  const there = [`HEAD:${path}`, `:${path}`].find(
    spec => tryGit(top, 'cat-file', '-e', spec) !== null,
  );
  if (there !== undefined) {
    return there;
  }
  const commit = tryGit(
    top,
    '--literal-pathspecs',
    'log',
    '-1',
    '--format=%H',
    '--no-renames',
    '--diff-filter=D',
    '--',
    path,
  )?.trim();
  return commit === undefined || commit === '' ? null : `${commit}^:${path}`;
}

/**
 * The files that the caller names. layerscope does not know what changed in them, so a file that
 * is there counts as new: every name that it gives can have changed.
 */
export function givenChanges(rootDir: string, files: string[]): Changes {
  const found = tryGit(rootDir, 'rev-parse', '--show-toplevel');
  const top = found === null ? null : workTreeOf(rootDir);
  const changes = files.map((input): Change => {
    const file = realPath(resolve(input));
    if (existsSync(file)) {
      if (statSync(file).isDirectory()) {
        throw new LayerscopeError(`${input} is a folder. Give files.`);
      }
      return { file, status: 'added', was: null };
    }
    const was = top === null ? null : lastText(top, relative(top, file));
    if (was === null) {
      throw new LayerscopeError(`${input} is not there, and git does not know it as deleted.`);
    }
    return { file, status: 'deleted', was };
  });
  return { changes, top };
}

/** The text of a file before the change; `null` when git cannot give it. */
export function textBefore(top: string | null, { was }: Change): string | null {
  return top === null || was === null ? null : tryGit(top, 'show', was);
}
