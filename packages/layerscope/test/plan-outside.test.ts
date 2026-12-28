import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

import { planJson } from './plan-project.ts';
import { outsideProject } from './unused-outside-project.ts';

afterEach(() => {
  vi.restoreAllMocks();
});

const CALLER = '../packages/ui/app/composables/useUiCaller.ts';

describe('plan with a layer outside the project root', () => {
  it('counts a use in that layer, so the layer is no blind spot', async () => {
    const root = outsideProject(
      { [CALLER]: 'export const useUiCaller = () => useLocalUnused();\n' },
      { useUiCaller: CALLER },
    );
    const plan = await planJson(root, 'extra', 'layers/web/app/composables/useLocalUnused.ts');

    expect(plan.usedBy).toEqual([{ layer: 'ui', symbols: [{ name: 'useLocalUnused', uses: 1 }] }]);
    expect(plan.blindSpots).toEqual([{ kind: 'test-files' }]);
  });
});
