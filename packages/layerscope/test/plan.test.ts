import { join } from 'pathe';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

import { EXIT_CLEAN, EXIT_ERROR } from '#src/cli.ts';

import { page, write } from './fix-project.ts';
import { layerscope, planJson } from './plan-project.ts';
import { FN, project, removeProjects, ROOT } from './plan-types-project.ts';

afterEach(() => {
  vi.restoreAllMocks();
  removeProjects();
});

function cartApp(): string {
  return project(
    ROOT,
    {
      'app/composables/useCart.ts': 'export const useCart = () => [useUser(), cartTotal()];\n',
      'app/composables/useUser.ts': 'export const useUser = () => useCart;\n',
      'app/utils/cartTotal.ts': FN('cartTotal'),
      'app/pages/user.vue': page('useUser();'),
      'app/components/cart/CartBox.vue': page('useCart();'),
      'app/pages/checkout.vue': `${page(
        "import { useCart } from '~/composables/useCart';\nuseCart();",
      )}<template><CartBox /></template>\n`,
    },
    {
      imports: {
        useCart: 'app/composables/useCart.ts',
        useUser: 'app/composables/useUser.ts',
        cartTotal: 'app/utils/cartTotal.ts',
      },
      components: { CartBox: 'app/components/cart/CartBox.vue' },
    },
  );
}

const WHOLE_PLAN = `New layer "cart" in layers/cart, 2 files

It uses:
  root  cartTotal (1 use), useUser (1 use)

It is used by:
  root  useCart (2 uses), CartBox (1 use)

Both ways, cut one side first:
  cart → root  cartTotal  app/composables/useCart.ts
  cart → root  useUser    app/composables/useCart.ts
  root → cart  CartBox    app/pages/checkout.vue
  root → cart  useCart    app/composables/useUser.ts
  root → cart  useCart    app/pages/checkout.vue

Take these too, only "cart" uses them:
  app/utils/cartTotal.ts

Imports to update: 1
  app/pages/checkout.vue  ~/composables/useCart → #layers/cart/app/composables/useCart

Config, in "layers":
  cart: { path: 'layers/cart', allow: ['root'], expose: ['CartBox', 'useCart'] },

Not counted as uses: test files.
Not seen: uses by runtimeConfig keys, useNuxtApp().$x, CSS and i18n keys, asset paths in templates and styles, and URLs in a custom wrapper, router.push() or <a href>.
Without the registry, uses of layouts and route middleware by name, and uses by URL, are not seen.
`;

describe('layerscope plan', () => {
  it('prints the whole plan', async () => {
    const root = cartApp();
    const { code, stdout } = await layerscope(
      'plan',
      'cart',
      root,
      join(root, 'app/components/cart'),
      join(root, 'app/composables/useCart.ts'),
    );
    expect(code).toBe(EXIT_CLEAN);
    expect(stdout).toBe(WHOLE_PLAN);
  });

  it('writes nothing', async () => {
    const root = cartApp();
    await planJson(root, 'cart', 'app/components/cart');
    await expect(layerscope('plan', 'cart', root, join(root, 'layers'))).resolves.toMatchObject({
      code: EXIT_ERROR,
    });
  });

  it('reads folders, globs and a file name with brackets', async () => {
    const root = cartApp();
    write(root, 'app/pages/[id].vue', page(''));
    const plan = await planJson(root, 'cart', 'app/*/cart/*.vue', 'app/pages/[id].vue');
    expect(plan.files.map(file => file.to)).toEqual([
      'layers/cart/app/components/cart/CartBox.vue',
      'layers/cart/app/pages/[id].vue',
    ]);
  });
});

describe('layerscope plan stops with exit code 2', () => {
  it.each([
    ['the name of a layer', ['root', 'app'], 'A layer "root" exists already'],
    ['a name that is no folder', ['a/b', 'app'], '"a/b" cannot name a layer'],
    ['a path that matches no file', ['cart', 'app', 'nothing'], 'nothing" matches no file'],
    ['no files', ['cart'], 'Give the files'],
    ['an unknown format', ['cart', 'app', '--format', 'yaml'], 'Unknown format "yaml"'],
  ])('for %s', async (_, [name, ...rest], message) => {
    const root = cartApp();
    const args = rest.map((arg, index) =>
      arg.startsWith('--') || rest[index - 1] === '--format' ? arg : join(root, arg),
    );
    const { code, stderr } = await layerscope('plan', name, root, ...args);
    expect(code).toBe(EXIT_ERROR);
    expect(stderr).toContain(message);
  });

  it('for a folder in layers/ that has files', async () => {
    const root = cartApp();
    write(root, 'layers/cart/app/utils/x.ts', FN('x'));
    const { code, stderr } = await layerscope('plan', 'cart', root, join(root, 'app'));
    expect(code).toBe(EXIT_ERROR);
    expect(stderr).toContain('A layer "cart" exists already');
  });

  it('for a file outside the project', async () => {
    const root = cartApp();
    const other = cartApp();
    const { code, stderr } = await layerscope('plan', 'cart', root, join(other, 'app'));
    expect(code).toBe(EXIT_ERROR);
    expect(stderr).toContain('is outside the project');
  });
});

describe('the files that layerscope plan leaves to you', () => {
  it('names each file with no place, with the reason', async () => {
    const root = project(
      ROOT,
      {
        'app/stores/useStore.ts': FN('useStore'),
        'app/widgets/Chart.vue': page(''),
        'app/components/cart/notes.md': 'x\n',
        'app/utils/total.test.ts': '\n',
        'scripts/seed.ts': '\n',
        'app/pages/index.vue': `${page('useStore();')}<template><Chart /></template>\n`,
      },
      {
        imports: { useStore: 'app/stores/useStore.ts' },
        components: { Chart: 'app/widgets/Chart.vue' },
      },
    );
    const plan = await planJson(
      root,
      'cart',
      'app/stores',
      'app/widgets',
      'app/components/cart',
      'app/utils',
      'scripts',
    );
    expect(plan.files.map(({ from, to, byHand }) => [from, to, byHand?.split(':')[0]])).toEqual([
      ['app/components/cart/notes.md', null, 'not a source file'],
      [
        'app/stores/useStore.ts',
        null,
        'an auto-import from a folder that the new layer does not scan by default',
      ],
      ['app/utils/total.test.ts', null, 'layerscope does not read it'],
      [
        'app/widgets/Chart.vue',
        null,
        'a component from a folder other than the default "components/"',
      ],
      ['scripts/seed.ts', null, 'not in a source folder of its layer'],
    ]);
    // What they use and who uses them still counts for the layer.
    expect(plan.config.cart.expose).toEqual(['Chart', 'useStore']);
  });
});

describe('what layerscope plan takes along', () => {
  it('leaves a file that a file outside uses too', async () => {
    const root = project(
      ROOT,
      {
        'app/pages/cart.vue': page('one();\nboth();'),
        'app/pages/index.vue': page('both();'),
        'app/utils/one.ts': 'export const one = () => two();\n',
        'app/utils/two.ts': FN('two'),
        'app/utils/both.ts': 'export const both = () => three();\n',
        'app/utils/three.ts': FN('three'),
      },
      {
        imports: {
          one: 'app/utils/one.ts',
          two: 'app/utils/two.ts',
          both: 'app/utils/both.ts',
          three: 'app/utils/three.ts',
        },
      },
    );
    const plan = await planJson(root, 'cart', 'app/pages/cart.vue');
    expect(plan.takeToo).toEqual(['app/utils/one.ts', 'app/utils/two.ts']);
  });

  it('counts the import of nuxt.config as a use', async () => {
    const root = project(ROOT, {
      'app/utils/one.ts': FN('one'),
      'app/pages/cart.vue': page("import { one } from '../utils/one';\none();"),
      'nuxt.config.ts': "import { one } from './app/utils/one';\nexport default { x: one() };\n",
    });
    const plan = await planJson(root, 'cart', 'app/pages/cart.vue', 'app/utils/one.ts');
    expect(plan.usedBy).toEqual([{ layer: 'root', symbols: [{ name: 'one', uses: 1 }] }]);
    expect(plan.imports).toEqual([
      expect.objectContaining({ file: 'nuxt.config.ts', to: './layers/cart/app/utils/one' }),
    ]);
  });
});

describe('the name conflicts of layerscope plan', () => {
  it('says that the project wins over the new layer', async () => {
    const root = project(
      `${ROOT}, web: { path: 'layers/web' }`,
      {
        'layers/web/app/composables/useCart.ts': FN('useCart'),
        'layers/web/app/components/Box.vue': page(''),
        'layers/web/server/utils/total.ts': FN('total'),
        'app/composables/useCart.ts': FN('useCart'),
        'app/components/Box.vue': page(''),
        // The app does not see the server util of the same name, so it is no conflict.
        'app/utils/total.ts': FN('total'),
      },
      { components: { Box: 'app/components/Box.vue' } },
    );
    const plan = await planJson(root, 'cart', 'layers/web');
    expect(plan.conflicts).toEqual([
      {
        kind: 'component',
        name: 'Box',
        file: 'layers/cart/app/components/Box.vue',
        other: 'app/components/Box.vue',
        winner: 'root',
      },
      {
        kind: 'auto-import',
        name: 'useCart',
        file: 'layers/cart/app/composables/useCart.ts',
        other: 'app/composables/useCart.ts',
        winner: 'root',
      },
    ]);
  });
});
