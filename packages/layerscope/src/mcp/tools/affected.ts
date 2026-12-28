import { runAffected } from '#src/affected/run.ts';
import { givenChanges, workingChanges } from '#src/git/changes.ts';
import type { Tool } from '#src/mcp/types.ts';

export const affectedTool: Tool = {
  name: 'affected',
  title: 'List the layers that a change touches',
  description:
    'The layers to test or review after a change: the changed layers and each layer that uses ' +
    'them, also by auto-import. Without `files`, it takes the changes since the default branch, ' +
    'uncommitted and untracked files too. `via` says why a layer is in the list.',
  inputSchema: {
    type: 'object',
    additionalProperties: false,
    properties: {
      files: {
        type: 'array',
        items: { type: 'string' },
        description: 'Files of the project, also deleted ones, to use in place of the changes.',
      },
    },
  },
  outputSchema: {
    type: 'object',
    required: ['changed', 'affected'],
    properties: { changed: { type: 'array' }, affected: { type: 'array' } },
  },
  async run(args, session) {
    const { files = [] } = args as { files?: string[] };
    let changes;
    if (files.length === 0) {
      changes = workingChanges(session.rootDir);
    } else {
      // The layers decide which paths outside the root are allowed.
      const { layers } = await session.result();
      const paths = files.map(file => session.resolveFile(file, layers));
      changes = givenChanges(session.rootDir, paths);
    }
    const { report } = await runAffected(changes, async () => {
      const analysis = await session.fullResult();
      return analysis;
    });
    return { ...report };
  },
};
