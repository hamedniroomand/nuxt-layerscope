import { describe, expect, it } from 'vite-plus/test';

import { traceView, unusedView } from '#src/devtools/views-api.ts';
import { planMoves } from '#src/fix/plan.ts';
import { buildGraph } from '#src/graph/index.ts';
import { findUnused } from '#src/unused/index.ts';
import { findUses } from '#src/why/index.ts';

import { ACCEPT, findingsOf, overridesProject, SHOP_PAGE, USED } from './overrides-project.ts';

describe('the consumers of the edges', () => {
  it('agree on the replaced layer', async () => {
    const project = overridesProject(ACCEPT);
    const result = await project.analyze();
    const { config } = result;

    // check: only the path import of the page is left.
    expect(findingsOf(result).filter(entry => entry.startsWith('layer-'))).toStrictEqual([
      `layer-boundary ${SHOP_PAGE}`,
    ]);
    const pairs = buildGraph(result, config, 'layer').edges.map(
      edge => `${edge.from} ${edge.to} ${edge.count}`,
    );
    // Four uses by name go to `base`, and the path import stays on `brand`.
    expect(pairs).toStrictEqual(['shop base 4', 'shop brand 1']);
    // why and the DevTools trace
    expect(findUses(result, 'AppHeader', config).map(target => target.layer)).toStrictEqual([
      'base',
    ]);
    const trace = await traceView(result, 'AppHeader');
    expect(JSON.stringify(trace)).toContain(project.at('base', USED.AppHeader));
    // fix: only the path import can lead to a move.
    expect(planMoves(result).map(move => move.from)).not.toContain(
      project.at('base', USED.AppHeader),
    );
  });

  it('keep the winner used, in unused and in DevTools', async () => {
    const result = await overridesProject(ACCEPT).analyze({ extraFiles: true });
    const unused = findUnused(result).map(symbol => symbol.name);
    expect(unused).not.toContain('AppHeader');
    expect(unused).not.toContain('useTheme');
    const view = await unusedView(result);
    expect(JSON.stringify(view)).not.toContain('AppHeader');
  });
});
