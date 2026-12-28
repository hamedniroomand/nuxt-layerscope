import { describe, expect, it } from 'vite-plus/test';

import { projectUses } from '#src/plan/uses.ts';
import type { ProjectUses } from '#src/plan/uses.ts';
import type { Edge } from '#src/types.ts';
import { makeEdge, makeResult } from '#test/factories.ts';

const EDGE: Edge = makeEdge({
  kind: 'server-route',
  symbol: '/api/cart',
  to: '/app/server/api/cart.get.ts',
  otherFiles: ['/app/server/api/cart.post.ts'],
});

function uses(edge: Edge, ...moved: string[]): ProjectUses {
  return projectUses(makeResult({ urlEdges: [edge] }), new Set(moved));
}

describe('the uses by URL of plan', () => {
  it('counts one that reaches files which move together, or not at all', () => {
    expect(uses(EDGE).checked).toEqual([EDGE]);
    expect(uses(EDGE, EDGE.to ?? '', ...(EDGE.otherFiles ?? [])).checked).toEqual([EDGE]);
  });

  it('keeps out one that reaches a file that moves and one that stays', () => {
    const found = uses(EDGE, EDGE.to ?? '');

    expect([found.checked, found.found, found.unchecked]).toEqual([[], [], []]);
    expect(found.split).toEqual([EDGE]);
  });

  it('leaves a use of a rule that is off unchecked', () => {
    const link = makeEdge({ kind: 'page', symbol: '/cart' });

    expect(uses(link).unchecked).toEqual([link]);
    expect(uses(link).checked).toEqual([]);
  });
});
