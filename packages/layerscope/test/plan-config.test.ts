import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

import { page, write } from './fix-project.ts';
import { planJson } from './plan-project.ts';
import { emptyProject, FN, project, removeProjects } from './plan-types-project.ts';

afterEach(() => {
  vi.restoreAllMocks();
  removeProjects();
});

describe('the config of layerscope plan', () => {
  const files = {
    'layers/web/app/composables/useCart.ts': 'export const useCart = () => secret();\n',
    'layers/web/app/utils/secret.ts': FN('secret'),
    'layers/web/app/pages/web.vue': page('useCart();'),
    'layers/shared/app/utils/noop.ts': FN('noop'),
    'layers/admin/app/pages/admin.vue': page('useCart();'),
  };
  const imports = {
    useCart: 'layers/web/app/composables/useCart.ts',
    secret: 'layers/web/app/utils/secret.ts',
  };
  const layers = (web: string, admin: string): string =>
    `web: { path: 'layers/web', ${web} }, admin: { path: 'layers/admin', ${admin} }, shared: { path: 'layers/shared' }`;

  it('adds to allow and expose, and keeps what is there', async () => {
    const root = project(
      layers(
        "allow: ['shared'], expose: ['other']",
        "allow: [{ layer: 'shared', only: ['noop'] }]",
      ),
      files,
      { imports },
    );
    const plan = await planJson(root, 'cart', 'layers/web/app/composables/useCart.ts');
    expect(plan.config).toEqual({
      cart: { path: 'layers/cart', allow: ['web'], expose: ['useCart'] },
      web: { allow: ['shared', 'cart'], expose: ['other', 'secret'] },
      admin: { allow: [{ layer: 'shared', only: ['noop'] }, 'cart'] },
    });
    expect(plan.accepted).toEqual([{ fromLayer: 'admin', toLayer: 'cart' }]);
  });

  it('leaves out what a preset gives by itself', async () => {
    const root = emptyProject("web: { path: 'layers/web' }, shared: { path: 'layers/shared' }");
    write(
      root,
      'layerscope.config.mjs',
      `export default { preset: 'layered', layers: {
      web: { path: 'layers/web' }, shared: { path: 'layers/shared' } } };\n`,
    );
    write(root, 'layers/web/app/pages/web.vue', page("import '../../../shared/app/utils/noop';"));
    write(root, 'layers/shared/app/utils/noop.ts', FN('noop'));
    const plan = await planJson(root, 'cart', 'layers/web/app/pages/web.vue');
    expect(plan.config).toEqual({
      cart: { path: 'layers/cart', allow: ['shared'], expose: [] },
    });
  });
});
