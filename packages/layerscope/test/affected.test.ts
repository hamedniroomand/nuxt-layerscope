import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vite-plus/test';

import { EXIT_CLEAN, EXIT_ERROR } from '#src/cli.ts';

import { affected, affectedProject, names, report } from './affected-project.ts';
import type { AffectedProject } from './affected-project.ts';

const ALL = ['admin', 'blog', 'root', 'shared', 'shop'];
const CART = 'layers/shop/app/composables/useCart.ts';
const NOTICE = 'layers/shared/app/composables/useNotice.ts';
const PAGE = '<script setup lang="ts">\n</script>\n<template>\n  <div />\n</template>\n';

let project: AffectedProject;

beforeAll(() => {
  project = affectedProject();
}, 120_000);

afterAll(() => {
  project.close();
});

afterEach(() => {
  vi.restoreAllMocks();
  project.reset();
});

/** The layers in any order: the Nuxt versions order `layers/*` in different ways. */
const sorted = (list: string[]): string[] => list.toSorted();

describe('layerscope affected', () => {
  it('lists nothing when nothing changed', async () => {
    const text = await affected(project.root);
    expect(text).toMatchObject({ code: EXIT_CLEAN, stdout: '' });
    expect(text.stderr).toContain('No changed files.');
    const json = await affected(project.root, '--format', 'json');
    expect(JSON.parse(json.stdout)).toEqual({ changed: [], affected: [] });
  });

  it('follows the uses of a changed composable through other layers', async () => {
    project.write(NOTICE, 'export const useNotice = () => 2;\n');
    const { changed, via } = await report(project.root);
    expect(changed).toEqual(['shared']);
    // `shop` uses it only by auto-import; `admin` uses only `shop`; `blog` uses nothing.
    expect(via).toEqual({ root: 'app', shared: null, shop: 'shared', admin: 'shop' });
  });

  it('puts root first and writes only names on stdout', async () => {
    project.write(NOTICE, 'export const useNotice = () => 2;\n');
    const list = await names(project.root);
    expect(list.at(0)).toBe('root');
    expect(sorted(list)).toEqual(['admin', 'root', 'shared', 'shop']);
  });

  it('counts a file that is not source', async () => {
    project.write('layers/shop/app/assets/shop.css', '.shop { color: red }\n');
    const { changed, via } = await report(project.root);
    expect(changed).toEqual(['shop']);
    expect(via).toEqual({ root: 'app', shop: null, admin: 'shop' });
  });
});

describe('layerscope affected, deleted, moved and new names', () => {
  it('keeps the users of a deleted file, which have no use of it now', async () => {
    project.remove(CART);
    project.prepare();
    const { changed, via } = await report(project.root);
    expect(changed).toEqual(['shop']);
    expect(via).toEqual({ root: 'app', shop: null, admin: 'name' });
  });

  it('counts both layers of a file that moves, and the users of its name', async () => {
    project.write('layers/blog/app/composables/.keep', '');
    project.git('mv', CART, 'layers/blog/app/composables/useCart.ts');
    project.prepare();
    const { changed, via } = await report(project.root);
    expect(sorted(changed)).toEqual(['blog', 'shop']);
    expect(Object.keys(via).toSorted()).toEqual(['admin', 'blog', 'root', 'shop']);
  });

  it('keeps the users of the name and the replaced layer when an override is deleted', async () => {
    project.write('app/components/BaseButton.vue', PAGE);
    project.commit('override');
    project.remove('app/components/BaseButton.vue');
    project.prepare();
    const { changed, via } = await report(project.root, '--since', 'HEAD');
    expect(changed).toEqual(['root']);
    expect(via).toEqual({ root: null, shared: 'name', shop: 'name', admin: 'shop' });
  });
});

describe('layerscope affected, names that change', () => {
  it('keeps the users of a name when a file takes it over', async () => {
    project.write('layers/blog/app/components/BaseButton.vue', PAGE);
    project.prepare();
    const { via } = await report(project.root);
    expect(via).toMatchObject({ blog: null, shared: 'name', shop: 'name', admin: 'shop' });
  });

  it('keeps the users of a new export of a changed file', async () => {
    project.write('layers/blog/app/composables/useBlog.ts', 'export const useBlog = () => 1;\n');
    project.commit('blog');
    project.write(
      'layers/blog/app/composables/useBlog.ts',
      'export const useBlog = () => 1;\nexport const useNotice = () => 3;\n',
    );
    project.prepare();
    const { via } = await report(project.root, '--since', 'HEAD');
    expect(via).toMatchObject({ blog: null, shop: 'name', shared: 'name' });
  });

  it('follows a use that counts through an accepted override', async () => {
    project.write('app/components/Badge.vue', PAGE);
    project.commit('override');
    project.prepare();
    // The replaced file and the file that Nuxt runs: a change of each reaches `shop`.
    project.write('layers/shared/app/components/Badge.vue', `${PAGE}<!-- x -->\n`);
    expect((await report(project.root, '--since', 'HEAD')).via).toMatchObject({ shop: 'shared' });
    project.git('checkout', '-q', '--', '.');
    project.write('app/components/Badge.vue', `${PAGE}<!-- x -->\n`);
    expect((await report(project.root, '--since', 'HEAD')).via).toMatchObject({ shop: 'root' });
  });
});

describe('layerscope affected, changes of the whole app', () => {
  it.each(['layers/blog/nuxt.config.ts', 'layers/blog/app/app.config.ts', 'package.json'])(
    'lists every layer for %s',
    async file => {
      project.write(file, file === 'package.json' ? '{}' : 'export default {};\n');
      project.prepare();
      const { via } = await report(project.root);
      expect(sorted(Object.keys(via))).toEqual(ALL);
      expect(new Set(Object.values(via))).toEqual(new Set(['config']));
    },
  );

  it('lists every layer for a default layout', async () => {
    project.write('layers/blog/app/layouts/default.vue', '<template><slot /></template>\n');
    project.prepare();
    expect(sorted(await names(project.root))).toEqual(ALL);
  });

  it('lists every layer for the router options', async () => {
    project.write('layers/blog/app/router.options.ts', 'export default {};\n');
    project.prepare();
    expect(sorted(await names(project.root))).toEqual(ALL);
  });

  it('counts a file of the project that no layer owns for root', async () => {
    project.write('README.md', 'x\n');
    expect(await report(project.root)).toEqual({ changed: ['root'], via: { root: null } });
  });

  it('does not count the config of layerscope', async () => {
    project.write('layerscope-baseline.json', '{"version":1,"entries":[]}\n');
    expect(await names(project.root)).toEqual([]);
  });

  it('takes a layer with a component chosen at runtime as a user of every component', async () => {
    project.write(
      'layers/blog/app/pages/blog.vue',
      '<script setup lang="ts">\nconst is = useRoute().name;\n</script>\n<template>\n  <component :is="is" />\n</template>\n',
    );
    project.commit('dynamic');
    project.write('layers/shared/app/components/BaseButton.vue', `${PAGE}<!-- x -->\n`);
    expect((await report(project.root, '--since', 'HEAD')).via).toMatchObject({ blog: 'shared' });
  });
});

describe('layerscope affected, the selection', () => {
  it('takes only staged files with --staged', async () => {
    project.write('layers/blog/app/pages/blog.vue', `${PAGE}<!-- x -->\n`);
    project.git('add', '-A');
    project.write(NOTICE, 'export const useNotice = () => 2;\n');
    expect((await report(project.root, '--staged')).changed).toEqual(['blog']);
  });

  it('takes the commits since a ref with --since', async () => {
    project.git('switch', '-q', '-c', 'feature');
    project.write('layers/blog/app/pages/blog.vue', `${PAGE}<!-- x -->\n`);
    project.commit('feature');
    expect((await report(project.root, '--since', 'main')).changed).toEqual(['blog']);
    expect((await report(project.root)).changed).toEqual(['blog']);
    project.git('switch', '-q', 'main');
    project.git('branch', '-q', '-D', 'feature');
  });

  it('takes files that are given, also one that is deleted and committed', async () => {
    const byHand = await report(project.root, `${project.root}/${NOTICE}`);
    expect(byHand.changed).toEqual(['shared']);
    project.remove(CART);
    project.commit('delete');
    project.prepare();
    const gone = await report(project.root, `${project.root}/${CART}`);
    expect(gone).toMatchObject({ changed: ['shop'], via: { admin: 'name' } });
  });

  it.each([
    [['--since', 'nope'], 'Unknown git ref "nope"'],
    [['nope.ts'], 'nope.ts is not there'],
    [['--staged', '--changed'], 'Use one of'],
    [['--format', 'xml'], 'Unknown format'],
  ])('exits 2 for %s', async (args, message) => {
    const result = await affected(project.root, ...args);
    expect(result).toMatchObject({ code: EXIT_ERROR, stdout: '' });
    expect(result.stderr).toContain(message);
  });
});
