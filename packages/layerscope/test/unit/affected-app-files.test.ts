import { describe, expect, it } from 'vite-plus/test';

import { isAppWide } from '#src/affected/names.ts';
import { makeLayer } from '#test/factories.ts';

const LAYER = makeLayer('shop', '/repo/layers/shop');

const wide = (file: string): boolean => isAppWide(`${LAYER.srcDir}/${file}`, LAYER);

describe('isAppWide', () => {
  it.each([
    'app.vue',
    'App.vue',
    'app.tsx',
    'app.mts',
    'error.vue',
    'error.cjs',
    // Nuxt 4 reads these two from the source dir, Nuxt 3 from `app/` in it.
    'router.options.ts',
    'app/router.options.ts',
    'spa-loading-template.html',
    'app/spa-loading-template.html',
    'layouts/default.vue',
    'middleware/auth.global.ts',
    'middleware/auth.global.cts',
  ])('is true for %s', file => {
    expect(wide(file)).toBe(true);
  });

  it.each([
    'app.css',
    'components/App.vue',
    'utils/error.ts',
    'utils/router.options.ts',
    'layouts/shop.vue',
    'middleware/auth.ts',
  ])('is false for %s', file => {
    expect(wide(file)).toBe(false);
  });
});
