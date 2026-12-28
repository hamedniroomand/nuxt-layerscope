import { isAbsolute } from 'pathe';

import { REGISTRY_ONLY_RULES, ruleSeverity } from '#src/config/rules.ts';
import type { OwnerLookup } from '#src/nuxt/owner.ts';
import type { Registry, ShadowedFile, ShadowedPage } from '#src/registry/schema.ts';
import type { Finding, LayerscopeConfig, RuleName } from '#src/types.ts';
import { isMissing, realPath } from '#src/utils/fs.ts';

import { verdictOf } from './overrides.ts';
import type { Replaced, ReplacedKind } from './overrides.ts';

export { overrideNotes } from './overrides.ts';

/**
 * How a message ends that says a file is overridden, or `null` when the config accepts the
 * override, so there is no finding.
 */
function overriddenBy(config: LayerscopeConfig, replaced: Replaced): string | null {
  const verdict = verdictOf(config, replaced);
  if (verdict === 'accepted') {
    return null;
  }
  const { from, to, target } = replaced;
  const winner = to === null ? target : `layer "${to.name}"`;
  const reason =
    verdict === 'forbidden' ? `: layer "${from.name}" does not let other layers replace it` : '';
  return `is overridden by ${winner}${reason}`;
}

/** Components a higher-priority layer replaces, so accidental overrides are visible. */
export function shadowedFindings(
  registry: Registry,
  ownerOf: OwnerLookup,
  config: LayerscopeConfig,
): Finding[] {
  const severity = ruleSeverity(config, 'shadowed-component');
  if (severity === 'off') {
    return [];
  }
  return registry.shadowedComponents.flatMap(component => {
    const file = realPath(component.file);
    const target = realPath(component.shadowedBy);
    // Components outside every layer (libraries) are not the project's to fix.
    const from = ownerOf(file);
    if (from === null) {
      return [];
    }
    const to = ownerOf(target);
    const { name } = component;
    const ending = overriddenBy(config, { kind: 'component', name, file, from, target, to });
    if (ending === null) {
      return [];
    }
    const finding: Finding = {
      rule: 'shadowed-component',
      severity,
      file,
      line: 1,
      column: 1,
      symbol: component.name,
      fromLayer: from.name,
      toLayer: to?.name ?? null,
      target,
      message: `Component <${component.name}> of layer "${from.name}" ${ending}`,
    };
    return [finding];
  });
}

/** How the message names the file that Nuxt does not use, for example `Layout "default"`. */
type Describe<T> = (entry: T) => string;

function kindFindings<T extends ShadowedFile>(
  entries: T[],
  [rule, kind]: [RuleName, ReplacedKind],
  describe: Describe<T>,
  ownerOf: OwnerLookup,
  config: LayerscopeConfig,
): Finding[] {
  const severity = ruleSeverity(config, rule);
  if (severity === 'off') {
    return [];
  }
  return entries.flatMap(entry => {
    // A file that is gone since the registry was written: when the loser is gone, nothing is
    // overridden, and when the winner is gone, Nuxt can use the loser now.
    if (isMissing(entry.file) || (isAbsolute(entry.shadowedBy) && isMissing(entry.shadowedBy))) {
      return [];
    }
    const file = realPath(entry.file);
    const target = realPath(entry.shadowedBy);
    // Files outside every layer (libraries) are not the project's to fix.
    const from = ownerOf(file);
    if (from === null) {
      return [];
    }
    const to = ownerOf(target);
    // Two files of the same layer. Auto-imports can give such a pair, and server routes when a
    // module adds a second server dir in a layer. It is not reported, because this is the safe side.
    if (to?.name === from.name) {
      return [];
    }
    const ending = overriddenBy(config, { kind, name: entry.name, file, from, target, to });
    if (ending === null) {
      return [];
    }
    const finding: Finding = {
      rule,
      severity,
      file,
      line: 1,
      column: 1,
      symbol: entry.name,
      fromLayer: from.name,
      toLayer: to?.name ?? null,
      target,
      message: `${describe(entry)} of layer "${from.name}" ${ending}`,
    };
    return [finding];
  });
}

/** A page names its route only when the file that Nuxt uses gives exactly one route. */
function describePage(page: ShadowedPage): string {
  return page.routes.length === 1
    ? `Page "${page.name}" (route ${page.routes.join('')})`
    : `Page "${page.name}"`;
}

/**
 * Layouts, route middleware, pages, server routes and auto-imports that a file of the same name in
 * another layer replaces.
 */
export function shadowedFileFindings(
  registry: Registry,
  ownerOf: OwnerLookup,
  config: LayerscopeConfig,
): Finding[] {
  return [
    ...kindFindings(
      registry.shadowedLayouts,
      ['shadowed-layout', 'layout'],
      entry => `Layout "${entry.name}"`,
      ownerOf,
      config,
    ),
    ...kindFindings(
      registry.shadowedMiddleware,
      ['shadowed-middleware', 'middleware'],
      entry => `Middleware "${entry.name}"`,
      ownerOf,
      config,
    ),
    ...kindFindings(
      registry.shadowedPages,
      ['shadowed-page', 'page'],
      describePage,
      ownerOf,
      config,
    ),
    ...kindFindings(
      registry.shadowedServerRoutes,
      ['shadowed-server-route', 'server-route'],
      entry => `Server route "${entry.name}"`,
      ownerOf,
      config,
    ),
    ...kindFindings(
      registry.shadowedImports,
      ['shadowed-auto-import', 'auto-import'],
      entry => `Auto-import "${entry.name}"`,
      ownerOf,
      config,
    ),
    ...kindFindings(
      registry.shadowedServerImports,
      ['shadowed-auto-import', 'auto-import'],
      entry => `Server auto-import "${entry.name}"`,
      ownerOf,
      config,
    ),
  ];
}

/**
 * How many files of other layers each layer overrides: what the shadowed rules report, whatever
 * severity the config gives them. A file that is in two lists counts once.
 */
export function replacedFileCounts(registry: Registry, ownerOf: OwnerLookup): Map<string, number> {
  const all: LayerscopeConfig = {
    rules: Object.fromEntries(REGISTRY_ONLY_RULES.map(rule => [rule, 'warn'])),
  };
  const files = new Map<string, Set<string>>();
  for (const { fromLayer, toLayer, file } of [
    ...shadowedFindings(registry, ownerOf, all),
    ...shadowedFileFindings(registry, ownerOf, all),
  ]) {
    if (toLayer !== null && toLayer !== fromLayer) {
      files.set(toLayer, (files.get(toLayer) ?? new Set()).add(file));
    }
  }
  return new Map([...files].map(([layer, replaced]) => [layer, replaced.size]));
}
