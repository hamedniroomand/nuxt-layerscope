import type { Node } from 'oxc-parser';

import { pascalCase } from '#src/utils/strings.ts';

import { isNuxtFunction } from './nuxt-function.ts';
import type { VisitContext } from './script-visitors.ts';
import { readUrl } from './url.ts';

/** `to="/a"` or `to={'/a'}` of a `<NuxtLink>`, or `href` when there is no `to`. */
export function recordJsxLink(node: Node, { scan, tracker, mapOffset }: VisitContext): void {
  if (node.type !== 'JSXOpeningElement' || node.name.type !== 'JSXIdentifier') {
    return;
  }
  const { name } = node.name;
  if (pascalCase(name).replace(/^Lazy/u, '') !== 'NuxtLink' || !isNuxtFunction(name, tracker)) {
    return;
  }
  const attributes = new Map(
    node.attributes.flatMap(attribute =>
      attribute.type === 'JSXAttribute' && attribute.name.type === 'JSXIdentifier'
        ? [[attribute.name.name, attribute.value] as const]
        : [],
    ),
  );
  const value = attributes.get('to') ?? attributes.get('href');
  const expression = value?.type === 'JSXExpressionContainer' ? value.expression : value;
  if (expression === null || expression === undefined) {
    return;
  }
  const segments = readUrl(expression as Node);
  if (segments !== null) {
    const offset = mapOffset(node.start);
    scan.urlUses.push({ kind: 'page', callee: 'NuxtLink', segments, method: null, offset });
  }
}
