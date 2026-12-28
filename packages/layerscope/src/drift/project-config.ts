import { entryLayer } from '#src/config/allow.ts';
import { applyPreset } from '#src/config/effective.ts';
import type { Layer, LayerRule, LayerscopeConfig } from '#src/types.ts';

/** The preset without base layers that are gone. */
function presetOn(
  preset: LayerscopeConfig['preset'],
  names: Set<string>,
): LayerscopeConfig['preset'] {
  if (typeof preset !== 'object' || preset.base === undefined) {
    return preset;
  }
  return { ...preset, base: preset.base.filter(layer => names.has(layer)) };
}

/**
 * The rules of the base for a layer, with the place of the layer as it is now. A key that is not
 * set must stay out: `undefined` would take the place of the `allow` of the preset.
 */
function ruleOn(base: LayerRule, now: LayerRule, names: Set<string>): LayerRule {
  const rule = {
    allow: base.allow?.filter(entry => names.has(entryLayer(entry))),
    expose: base.expose,
    overrides: base.overrides,
    overridable: base.overridable,
    path: now.path,
    source: now.source,
  };
  return Object.fromEntries(Object.entries(rule).filter(([, value]) => value !== undefined));
}

/**
 * The config of the base for the project as it is now, with the preset applied. A layer that is
 * gone is left out. A new layer has its rules of now, because a new layer is not looser.
 */
export function baseOnProject(
  base: LayerscopeConfig,
  now: LayerscopeConfig,
  layers: Layer[],
  isNew: (layer: Layer) => boolean,
): LayerscopeConfig {
  const names = new Set(layers.map(layer => layer.name));
  const rules = Object.fromEntries(
    layers.map(({ name }) => [
      name,
      ruleOn(base.layers?.[name] ?? {}, now.layers?.[name] ?? {}, names),
    ]),
  );
  const applied = applyPreset(
    { ...base, preset: presetOn(base.preset, names), layers: rules, buildDir: now.buildDir },
    layers,
  );
  const added = Object.fromEntries(
    layers
      .filter(layer => base.layers?.[layer.name] === undefined && isNew(layer))
      .map(layer => [layer.name, now.layers?.[layer.name] ?? {}]),
  );
  // Without the preset: it would fill the `allow` of a new layer again.
  return { ...applied, preset: undefined, layers: { ...applied.layers, ...added } };
}
