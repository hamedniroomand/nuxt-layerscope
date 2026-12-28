import type { Node } from 'oxc-parser';

import { fixedPath } from './ast.ts';
import { unwrap } from './page-names.ts';
import type { UrlUse } from './types.ts';
import { readUrl } from './url.ts';

/** The functions of Nuxt that take the URL of a server route as their first argument. */
const FETCHES = new Set(['$fetch', 'useFetch', 'useLazyFetch']);

/** The options with which the URL is not a path of this app. */
const OTHER_APP = new Set(['baseURL', '$fetch']);

function keyName(property: Node): string | null {
  if (property.type !== 'Property' || property.computed) {
    return null;
  }
  const { key } = property;
  if (key.type === 'Identifier') {
    return key.name;
  }
  return key.type === 'Literal' && typeof key.value === 'string' ? key.value : null;
}

/**
 * The method of the options of a fetch: `GET` without one, `null` when it is not fixed, and
 * `undefined` when the call goes to another base URL.
 */
function methodOf(arg: Node | undefined): string | null | undefined {
  const options = unwrap(arg);
  if (options === null || options === undefined) {
    return 'GET';
  }
  if (options.type !== 'ObjectExpression') {
    return null;
  }
  let method: string | null = 'GET';
  for (const property of options.properties) {
    const key = keyName(property);
    if (key !== null && OTHER_APP.has(key)) {
      return undefined;
    }
    if (property.type !== 'Property') {
      // A spread can set the method.
      method = null;
    } else if (key === 'method') {
      method = property.shorthand
        ? null
        : (fixedPath(unwrap(property.value))?.toUpperCase() ?? null);
    }
  }
  return method;
}

interface Callee {
  /** The name that must be the one of Nuxt; `null` for `event.$fetch`, a member. */
  name: string | null;
  /** The name of the function that the call is a use of. */
  call: string;
}

/** `$fetch`, `$fetch.raw`, `useFetch`, `navigateTo` and `event.$fetch`; else `null`. */
function calleeOf(callee: Node): Callee | null {
  if (callee.type === 'Identifier') {
    const known = FETCHES.has(callee.name) || callee.name === 'navigateTo';
    return known ? { name: callee.name, call: callee.name } : null;
  }
  if (callee.type !== 'MemberExpression' || callee.computed) {
    return null;
  }
  const { object, property } = callee;
  if (property.type !== 'Identifier') {
    return null;
  }
  if (property.name === 'raw' && object.type === 'Identifier' && object.name === '$fetch') {
    return { name: '$fetch', call: '$fetch' };
  }
  return property.name === '$fetch' && object.type === 'Identifier'
    ? { name: null, call: 'event.$fetch' }
    : null;
}

/**
 * The use that a call makes of a URL, or `null`. `isNuxt` says whether a name is the function of
 * Nuxt at the place of the call.
 */
export function urlCall(
  node: Node,
  offset: number,
  isNuxt: (name: string) => boolean,
): UrlUse | null {
  if (node.type !== 'CallExpression') {
    return null;
  }
  const callee = calleeOf(node.callee);
  if (callee === null || (callee.name !== null && !isNuxt(callee.name))) {
    return null;
  }
  const [url, options] = node.arguments as (Node | undefined)[];
  const segments = readUrl(url);
  if (segments === null) {
    return null;
  }
  if (callee.call === 'navigateTo') {
    return { kind: 'page', callee: callee.call, segments, method: null, offset };
  }
  const method = methodOf(options);
  return method === undefined
    ? null
    : { kind: 'route', callee: callee.call, segments, method, offset };
}
