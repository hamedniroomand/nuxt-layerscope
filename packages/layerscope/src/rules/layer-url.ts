import { fullLayers, isScoped } from '#src/config/allow.ts';
import { ruleSeverity, URL_RULES, urlRulesNeedRegistry } from '#src/config/rules.ts';
import type { Registry } from '#src/registry/schema.ts';
import type { Edge, Finding, Layer, LayerscopeConfig } from '#src/types.ts';

import { describeEdge, isAllowed } from './layer-boundary.ts';
import { isExposed } from './layer-internal.ts';

/** The use of each file that the URL can reach. */
function variants(edge: Edge): Edge[] {
  return [edge, ...(edge.otherFiles ?? []).map(to => Object.assign({}, edge, { to }))];
}

/** A use that `allow` does not give, or else a use of a route or a page that is not exposed. */
function urlFinding(
  edge: Edge,
  config: LayerscopeConfig,
  layers: Layer[],
): Omit<Finding, 'rule' | 'severity'> | null {
  const { file, line, column, symbol, fromLayer, toLayer, to: target } = edge;
  const base = { file, line, column, symbol, fromLayer, toLayer, target };
  const allow = config.layers?.[fromLayer]?.allow;
  if (allow !== undefined && variants(edge).every(use => !isAllowed(use, allow, layers))) {
    const scoped = allow.filter(entry => isScoped(entry));
    return {
      ...base,
      allowed: fullLayers(allow),
      ...(scoped.length > 0 && { scoped }),
      message: `${describeEdge(edge)} crosses from layer "${fromLayer}" into "${toLayer}"`,
    };
  }
  const exposed = config.layers?.[toLayer ?? '']?.expose;
  return exposed === undefined || variants(edge).some(use => isExposed(use, config, layers))
    ? null
    : { ...base, exposed, message: `${describeEdge(edge)} is internal to layer "${toLayer}"` };
}

/** `layer-server-route` and `layer-page`: the uses of another layer by URL. */
export function urlFindings(edges: Edge[], config: LayerscopeConfig, layers: Layer[]): Finding[] {
  return edges.flatMap(edge => {
    const rule = edge.kind === 'page' ? 'layer-page' : 'layer-server-route';
    const severity = ruleSeverity(config, rule);
    const found = severity === 'off' ? null : urlFinding(edge, config, layers);
    return severity === 'off' || found === null ? [] : [{ rule, severity, ...found }];
  });
}

/** A note on the URL rules that are on and have no data: `.d.ts` files, or an older registry. */
export function urlNotes(registry: Registry | null, config: LayerscopeConfig): string[] {
  const blind = URL_RULES.filter(
    ({ rule, field }) => ruleSeverity(config, rule) !== 'off' && registry?.[field] === undefined,
  ).map(({ rule }) => rule);
  return blind.length === 0 ? [] : [urlRulesNeedRegistry(blind)];
}
