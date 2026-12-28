import { describe, expect, it } from 'vite-plus/test';

import { newLayer, planLayer } from '#src/plan/index.ts';
import type { LayerPlan } from '#src/plan/index.ts';

import { ACCEPT, overridesProject, USED } from './overrides-project.ts';

const ONLY = 'layers/core/app/components/Only.vue';

async function planOf(layer: string, file: string): Promise<LayerPlan> {
  const project = overridesProject(ACCEPT, {
    [ONLY]: `<script setup lang="ts">
import AppHeader from '../../../brand/app/components/AppHeader.vue';
</script>
<template><component :is="AppHeader" /></template>
`,
  });
  const result = await project.analyze({ extraFiles: true });
  return planLayer(result, newLayer('skin', result), [project.at(layer, file)]);
}

describe('layerscope plan with an accepted override', () => {
  // `shop` renders <AppHeader>. Nuxt runs the file of `brand`, and the use counts for `base`.
  it.each(['brand', 'base'])('lists the use when the file of %s moves', async layer => {
    const plan = await planOf(layer, USED.AppHeader);
    const shop = plan.usedBy.find(user => user.layer === 'shop');
    expect(shop?.symbols).toStrictEqual([{ name: 'AppHeader', uses: 1 }]);
    expect(plan.config.shop.allow).toContain('skin');
    // `check` does not report this use today.
    expect(plan.accepted).toStrictEqual([]);
  });

  it('does not take the winner along when another file renders it', async () => {
    const plan = await planOf('core', 'app/components/Only.vue');
    expect(plan.uses).toMatchObject([{ layer: 'brand' }]);
    expect(plan.takeToo).toStrictEqual([]);
  });
});
