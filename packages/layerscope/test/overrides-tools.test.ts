import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vite-plus/test';

import { resolveFrom } from '#src/access.ts';
import { lintFile } from '#src/eslint/lint-file.ts';
import { loadProject } from '#src/eslint/load-project.ts';
import { ProjectSession } from '#src/mcp/session.ts';
import { canUseTool } from '#src/mcp/tools/can-use.ts';
import { symbolList } from '#src/symbol-list.ts';
import { findUses } from '#src/why/index.ts';

import { ACCEPT, overridesProject, SHOP_PAGE, USED } from './overrides-project.ts';

describe('the tools that do not read the edges of a run', () => {
  it('give the replaced layer in the MCP can_use tool', async () => {
    const project = overridesProject(ACCEPT);
    const session = new ProjectSession({ rootDir: project.root, source: 'auto' });
    const answers = await Promise.all(
      ['AppHeader', 'useTheme'].map(async to => {
        const answer: unknown = await canUseTool.run({ from: 'shop', to }, session);
        return answer;
      }),
    );
    for (const answer of answers) {
      expect(answer).toMatchObject({ allowed: true, to: { layer: 'base' } });
    }
  });

  it('keep the count of replaced files in layers', async () => {
    const accepted = await overridesProject(ACCEPT).analyze();
    const plain = await overridesProject({}).analyze();
    expect(accepted.replacedFiles).toStrictEqual(plain.replacedFiles);
    expect(accepted.replacedFiles?.get('brand')).toBeGreaterThan(0);
  });

  it('report the same uses in the ESLint plugin', () => {
    const project = overridesProject(ACCEPT);
    const loaded = loadProject(project.root);
    const file = `${project.root}/${SHOP_PAGE}`;
    const lint = loaded.ok ? lintFile(file, readFileSync(file, 'utf8'), loaded.project) : null;
    expect(lint?.boundary.map(finding => finding.symbol)).toStrictEqual([
      '../../../brand/app/composables/useTheme',
    ]);
  });
});

describe('symbols with an accepted override', () => {
  it('gives the replaced layer, its files and its uses for a layer', async () => {
    const project = overridesProject(ACCEPT);
    const result = await project.analyze();
    const from = resolveFrom('shop', result, input => input);
    const { symbols } = symbolList(result, { from });
    for (const name of ['AppHeader', 'useTheme', 'default', 'auth']) {
      const row = symbols.find(item => item.name === name);
      const uses = findUses(result, name, result.config).find(target => target.layer === 'base');
      expect(row).toMatchObject({ layer: 'base', allowed: true, uses: uses?.uses.length });
      expect(row?.files).toStrictEqual([`layers/base/${USED[name as keyof typeof USED]}`]);
      expect(row?.winners).toStrictEqual([`layers/brand/${USED[name as keyof typeof USED]}`]);
    }
  });

  it('counts the uses for the file that Nuxt runs without a layer', async () => {
    const result = await overridesProject(ACCEPT).analyze();
    const { symbols } = symbolList(result, {});
    for (const name of ['AppHeader', 'useTheme', 'default', 'auth']) {
      const row = symbols.find(item => item.name === name);
      const uses = findUses(result, name, result.config).flatMap(target => target.uses);
      expect(row).toMatchObject({ layer: 'brand', uses: uses.length });
      expect(uses.length).toBeGreaterThan(0);
    }
  });
});
