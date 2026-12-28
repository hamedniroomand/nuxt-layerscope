import type { RegistryPage, RegistryServerRoute } from '#src/registry/schema.ts';
import type { UrlSegments } from '#src/scan/types.ts';
import { decodeSegment } from '#src/scan/url.ts';

/**
 * One segment of a route. `rest` takes all the segments that are left, at least `min` of them.
 * `test` of a `param` limits its value: a custom pattern, or text around the param.
 */
type Segment =
  | { type: 'static'; text: string }
  | { type: 'param'; test?: RegExp; optional: boolean }
  | { type: 'rest'; min: 0 | 1 };

export interface Route {
  segments: Segment[];
  /** The name of each param, by the index of its segment, for the message of a `${}`. */
  names?: (string | undefined)[];
  /** The route file; `undefined` for a route with no file that a rule can report. */
  file: string | undefined;
  method: string | undefined;
  /** A page route with a pattern that is not read. */
  unknown?: true;
}

function parts(path: string): string[] {
  return path.split('/').filter(part => part !== '');
}

function literal(text: string): Segment {
  return { type: 'static', text: decodeSegment(text) };
}

/** A segment of a route of Nitro: `:id`, `*`, `**`, `**:slug` or a fixed text. */
function nitroSegment(part: string): Segment {
  if (part.startsWith('**')) {
    return { type: 'rest', min: 1 };
  }
  return part.startsWith(':') || part === '*' ? { type: 'param', optional: false } : literal(part);
}

/** The name in `:id`, `**:slug` or `:id()`. */
function paramName(part: string): string | undefined {
  return /:(\w+)/u.exec(part)?.[1];
}

export function serverRoute({ route, method, file }: RegistryServerRoute): Route {
  const split = parts(route);
  const segments = split.map(part => nitroSegment(part));
  return { segments, names: split.map(part => paramName(part)), method, file };
}

/** A param of a route of Vue: the name, a custom pattern in `()`, and `?`, `+` or `*`. */
const PARAM = /:\w+(?:\(((?:\\.|[^\\)])*)\))?([?+*]?)/gu;
const WHOLE_PARAM = new RegExp(`^${PARAM.source}$`, 'u');

function escape(text: string): string {
  return text.replaceAll(/[.*+?^${}()|[\]\\]/gu, String.raw`\$&`);
}

/**
 * A pattern on a segment, built as Vue Router builds it: without the `u` flag, so `\-` is valid,
 * and with no case. `null` when it cannot be built.
 */
function patternOf(source: string): RegExp | null {
  try {
    // oxlint-disable-next-line require-unicode-regexp -- the flags of Vue Router
    return new RegExp(`^(?:${source})$`, 'i');
  } catch {
    return null;
  }
}

/** A segment with text around its params, such as `user-:id()`. */
function mixedSegment(part: string): Segment | null {
  let source = '';
  let last = 0;
  for (const match of part.matchAll(PARAM)) {
    const custom = match.at(1) ?? '';
    const inner = custom === '' ? '[^/]+?' : custom;
    const optional = match[2] === '?' || match[2] === '*' ? '?' : '';
    source += `${escape(part.slice(last, match.index))}(?:${inner})${optional}`;
    last = match.index + match[0].length;
  }
  const test = patternOf(`${source}${escape(part.slice(last))}`);
  return test === null ? null : { type: 'param', test, optional: false };
}

/** A segment of a route of Vue; `null` when its pattern is not one that this matcher reads. */
function pageSegment(part: string): Segment | null {
  const whole = WHOLE_PARAM.exec(part);
  if (whole === null) {
    return part.includes(':') ? mixedSegment(part) : literal(part);
  }
  const [, custom = '', modifier] = whole;
  if (modifier === '*' || modifier === '+' || custom === '.*') {
    // A custom pattern of a repeated param limits each part. That is not read.
    return custom === '' || custom === '.*'
      ? { type: 'rest', min: modifier === '+' ? 1 : 0 }
      : null;
  }
  const optional = modifier === '?';
  if (custom === '') {
    return { type: 'param', optional };
  }
  const test = patternOf(custom);
  return test === null ? null : { type: 'param', optional, test };
}

/**
 * The route of a page. From a segment that cannot be read, the route takes every URL and is
 * `unknown`: it can be the page of such a URL, so no page is reported for it.
 */
export function pageRoute({ path, file }: RegistryPage): Route {
  // A custom pattern can hold a `/`, so the path is not split inside `()`.
  const split = path.match(/(?:\((?:\\.|[^\\)])*\)|[^/])+/gu) ?? [];
  const read = split.map(part => pageSegment(part));
  const end = read.indexOf(null);
  const segments = read.filter(segment => segment !== null);
  const route = { names: split.map(part => paramName(part)), method: undefined, file };
  return end === -1
    ? { ...route, segments }
    : { ...route, unknown: true, segments: [...segments.slice(0, end), { type: 'rest', min: 0 }] };
}

/** Whether a segment of a route takes a segment of a URL. `null` is a `${}`: not a fixed text. */
function takes(segment: Segment, part: string | null, anyCase: boolean): boolean {
  if (segment.type === 'static') {
    return anyCase ? segment.text.toLowerCase() === part?.toLowerCase() : segment.text === part;
  }
  return segment.type === 'param' && (part === null || (segment.test?.test(part) ?? true));
}

const END = 6;

/** The score of each segment that takes the URL, or `null` when the route does not take it. */
function score(segments: Segment[], url: UrlSegments, anyCase: boolean): number[] | null {
  const segment = segments.at(0);
  const rest = segments.slice(1);
  if (segment === undefined) {
    // The end of the route: it wins over a wildcard that takes nothing.
    return url.length === 0 ? [END] : null;
  }
  if (segment.type === 'rest') {
    return url.length >= segment.min && rest.length === 0 ? [1] : null;
  }
  if (url.length > 0 && takes(segment, url[0], anyCase)) {
    const tail = score(rest, url.slice(1), anyCase);
    if (tail !== null) {
      const own = segment.type === 'static' ? 5 : segment.test === undefined ? 3 : 4;
      return [own - (segment.type === 'param' && segment.optional ? 1 : 0), ...tail];
    }
  }
  return segment.type === 'param' && segment.optional ? score(rest, url, anyCase) : null;
}

function compareScores(a: number[], b: number[]): number {
  for (let index = 0; index < Math.max(a.length, b.length); index += 1) {
    const difference = (a[index] ?? 0) - (b[index] ?? 0);
    if (difference !== 0) {
      return difference;
    }
  }
  return 0;
}

/** The routes that take the URL with the highest score: fixed text, then param, then wildcard. */
function best(routes: Route[], url: UrlSegments, anyCase: boolean): Route[] {
  let found: Route[] = [];
  let top: number[] = [];
  for (const route of routes) {
    const own = score(route.segments, url, anyCase);
    if (own === null) {
      continue;
    }
    const difference = found.length === 0 ? 1 : compareScores(own, top);
    if (difference > 0) {
      found = [route];
      top = own;
    } else if (difference === 0) {
      found.push(route);
    }
  }
  return found;
}

/**
 * The routes of the path that the router of Nitro 2 (`radix3`) picks: at each segment a fixed text
 * wins over a param, with no way back, and the last wildcard on the way takes what is left. The
 * router of Nitro 3 (`rou3`) goes back to a param, and its wildcard can be empty. In these two
 * cases this gives nothing, so no finding can be wrong on either router.
 */
function lookup(routes: Route[], url: UrlSegments): Route[] {
  let live = routes;
  let wildcard: Route[] = [];
  for (const [index, part] of url.entries()) {
    const rest = live.filter(route => route.segments[index]?.type === 'rest');
    wildcard = rest.length > 0 ? rest : wildcard;
    const fixed = live.filter(route => {
      const segment = route.segments.at(index);
      return segment?.type === 'static' && segment.text === part;
    });
    live = fixed.length > 0 ? fixed : live.filter(route => route.segments[index]?.type === 'param');
  }
  const exact = live.filter(
    route => route.segments.length === url.length && route.segments.at(-1)?.type !== 'rest',
  );
  return exact.length > 0 ? exact : wildcard;
}

/**
 * The server routes that a call can reach. With a fixed method, the routes of that method win over
 * the routes of each method, and Nitro looks at the less specific paths when the path has neither.
 * With a method that is not fixed, each route of the path can be the one.
 */
export function matchServer(routes: Route[], url: UrlSegments, method: string | null): Route[] {
  const path = lookup(routes, url);
  if (path.length === 0 || method === null) {
    return path;
  }
  const own = path.filter(route => route.method === method);
  const any = path.filter(route => route.method === undefined);
  if (own.length > 0 || any.length > 0) {
    return own.length > 0 ? own : any;
  }
  const other = routes.filter(route => route.method === method || route.method === undefined);
  return best(other, url, false);
}

/** The pages that the router of the app can show for the URL. Vue ignores the case. */
export function matchPage(routes: Route[], url: UrlSegments): Route[] {
  const unknown = routes.some(
    route => route.unknown === true && score(route.segments, url, true) !== null,
  );
  return unknown ? [] : best(routes, url, true);
}
