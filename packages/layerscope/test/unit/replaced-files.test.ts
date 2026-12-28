import { describe, expect, it } from 'vite-plus/test';

import { layerFromPath } from '#src/nuxt/layer-factory.ts';
import { createOwnerLookup } from '#src/nuxt/owner.ts';
import type { Registry } from '#src/registry/schema.ts';
import { replacedFileCounts } from '#src/rules/index.ts';
import { shadowedProject } from '#test/shadowed-project.ts';

describe('replacedFileCounts', () => {
  it('counts each file of another layer once, over every kind', () => {
    const { root, base } = shadowedProject([
      'app/a.ts',
      'app/b.ts',
      'layers/base/app/a.ts',
      'layers/base/app/b.ts',
      'layers/base/app/c.ts',
    ]);
    const entry = (file: string, shadowedBy: string): Registry['shadowedImports'][number] => ({
      name: file,
      file: `${root}/${file}`,
      shadowedBy,
    });
    const first = entry('layers/base/app/a.ts', `${root}/app/a.ts`);
    const registry = {
      shadowedComponents: [],
      shadowedLayouts: [first],
      shadowedMiddleware: [],
      shadowedPages: [],
      shadowedImports: [
        first,
        entry('layers/base/app/b.ts', `${root}/app/b.ts`),
        // A package wins, and two files of one layer: no layer overrides another one.
        entry('layers/base/app/c.ts', '#app/composables'),
        entry('app/b.ts', `${root}/app/a.ts`),
      ],
      shadowedServerRoutes: [],
      shadowedServerImports: [],
    } as unknown as Registry;
    const layers = [layerFromPath('root', root), layerFromPath('base', base)];
    expect(replacedFileCounts(registry, createOwnerLookup(layers))).toEqual(new Map([['root', 2]]));
  });
});
