import { describe, expect, it } from 'vite-plus/test';

import {
  ACCEPT,
  findingsOf,
  overridesProject,
  SHOP,
  SHOP_PAGE,
  USED,
} from './overrides-project.ts';
import type { Project } from './overrides-project.ts';

/** Where the uses of the shop page go, by name: the layer of each, without the path import. */
async function targets(project: Project, file = SHOP_PAGE): Promise<Record<string, string>> {
  const result = await project.analyze();
  return Object.fromEntries(
    result.edges
      .filter(edge => edge.file.endsWith(file) && edge.kind !== 'import')
      .map(edge => [edge.symbol, edge.toLayer ?? '']),
  );
}

const all = (layer: string): Record<string, string> =>
  Object.fromEntries(Object.keys(USED).map(name => [name, layer]));

describe('a use of an accepted override', () => {
  it('counts for the replaced layer with the highest priority', async () => {
    await expect(targets(overridesProject(ACCEPT))).resolves.toStrictEqual(all('base'));
  });

  it('takes the replaced layer that the using layer may use', async () => {
    const layers = { ...ACCEPT, shop: { allow: ['core'] } };
    await expect(targets(overridesProject(layers))).resolves.toStrictEqual(all('core'));
  });

  it('respects expose of the replaced layer', async () => {
    const layers = { ...ACCEPT, base: { expose: [] } };
    await expect(targets(overridesProject(layers))).resolves.toStrictEqual(all('core'));
  });

  it('takes only an accepted one', async () => {
    const layers = { ...ACCEPT, base: { overridable: [] } };
    await expect(targets(overridesProject(layers))).resolves.toStrictEqual(all('core'));
  });

  it('stays on the winner when no replaced layer may be used', async () => {
    const layers = { ...ACCEPT, shop: { allow: [] } };
    const project = overridesProject(layers);
    await expect(targets(project)).resolves.toStrictEqual(all('brand'));
    const { findings } = await project.analyze();
    expect(findings.filter(finding => finding.rule === 'layer-boundary')).not.toHaveLength(0);
  });

  it('stays on the winner without the keys', async () => {
    await expect(targets(overridesProject({ shop: SHOP }))).resolves.toStrictEqual(all('brand'));
  });
});

describe('a use of an accepted override in other places', () => {
  it('stays in the layer that uses it, for the winner and for a replaced layer', async () => {
    const use = '<template><AppHeader /></template>';
    const extra = {
      'layers/brand/app/components/BrandPage.vue': use,
      'layers/core/app/components/CorePage.vue': use,
    };
    const project = overridesProject({ ...ACCEPT, core: { allow: [] } }, extra);
    await expect(targets(project, 'BrandPage.vue')).resolves.toStrictEqual({ AppHeader: 'brand' });
    await expect(targets(project, 'CorePage.vue')).resolves.toStrictEqual({ AppHeader: 'core' });
    expect(findingsOf(await project.analyze()).join()).not.toContain('CorePage');
  });

  it('keeps an import of a file by path', async () => {
    const project = overridesProject(ACCEPT);
    const result = await project.analyze();
    const imported = result.edges.filter(edge => edge.kind === 'import');
    expect(imported.map(edge => edge.toLayer)).toStrictEqual(['brand']);
    expect(findingsOf(result)).toContain(`layer-boundary ${SHOP_PAGE}`);
  });

  it('moves an import of the name from #imports and #components', async () => {
    const file = 'layers/shop/app/utils/virtual.ts';
    const project = overridesProject(ACCEPT, {
      [file]: "import { useTheme } from '#imports';\nimport { AppHeader } from '#components';\n",
    });
    const result = await project.analyze();
    const edges = result.edges.filter(edge => edge.file.endsWith(file));
    expect(edges.map(edge => edge.toLayer)).toStrictEqual(['base', 'base']);
  });
});
