import type { Node } from 'oxc-parser';

import { unwrap } from './page-names.ts';
import type { UrlSegments } from './types.ts';

/** Stands for a `${}` while the text of a template literal is split. It cannot be in a URL. */
const DYNAMIC = '\0';

/** The value that a function gives, when its body is one expression or one `return`. */
function returned(node: Node): Node | null | undefined {
  if (node.type !== 'ArrowFunctionExpression' && node.type !== 'FunctionExpression') {
    return node;
  }
  const { body } = node;
  if (body?.type !== 'BlockStatement') {
    return body;
  }
  const [only] = body.body;
  return body.body.length === 1 && only.type === 'ReturnStatement' ? only.argument : null;
}

/** The text of a string or a template literal, with a mark for each `${}`; else `null`. */
function textOf(node: Node): string | null {
  if (node.type === 'Literal') {
    return typeof node.value === 'string' ? node.value : null;
  }
  return node.type === 'TemplateLiteral'
    ? node.quasis.map(quasi => quasi.value.cooked ?? '').join(DYNAMIC)
    : null;
}

/** A segment with encoded characters as the router reads them; a wrong `%` stays as it is. */
export function decodeSegment(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

/**
 * The path segments of a URL text, without the query and the hash. `null` for a full URL, a
 * relative one, and a `${}` that is only a part of a segment.
 */
export function urlSegments(text: string): UrlSegments | null {
  const [path] = text.split(/[?#]/u);
  if (!path.startsWith('/') || path.startsWith('//')) {
    return null;
  }
  const parts = path.slice(1).split('/');
  if (parts.at(-1) === '') {
    parts.pop();
  }
  if (parts.some(part => part !== DYNAMIC && part.includes(DYNAMIC))) {
    return null;
  }
  return parts.map(part => (part === DYNAMIC ? null : decodeSegment(part)));
}

/**
 * The path that an expression names: a fixed string, a template literal, or a function that
 * returns one of the two. `null` for any other expression.
 */
export function readUrl(node: Node | null | undefined): UrlSegments | null {
  const value = unwrap(node);
  if (value === null || value === undefined) {
    return null;
  }
  const result = unwrap(returned(value));
  const text = result === null || result === undefined ? null : textOf(result);
  return text === null ? null : urlSegments(text);
}
