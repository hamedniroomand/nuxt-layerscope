import type { Node } from 'oxc-parser';
import { parseSync } from 'oxc-parser';
import { walk } from 'oxc-walker';

import { NUXT_MODULES } from './nuxt-function.ts';
import type { Bindings } from './render-visitors.ts';
import type { TemplateIndex, TemplateLink } from './template-index.ts';
import type { FileScan, Lang, UrlSegments } from './types.ts';
import { urlCall } from './url-calls.ts';
import { readUrl, urlSegments } from './url.ts';

/** Only an expression with one of these names is parsed again. */
const URL_CALL = /\$fetch|useFetch|useLazyFetch|navigateTo/u;

interface Parsed {
  program: Node;
  /** Where the expression starts in the parsed text. */
  start: number;
}

/** A template expression as a value, or else as the statements of an event handler. */
function parseExpression(content: string, lang: Lang): Parsed | null {
  for (const [code, start] of [
    [`(${content})`, 1],
    [content, 0],
  ] as const) {
    const { program, errors } = parseSync(`expression.${lang}`, code, { lang });
    if (errors.length === 0) {
      return { program, start };
    }
  }
  return null;
}

export { indexTemplate } from './template-index.ts';
export type { TemplateIndex, VueAstNode } from './template-index.ts';

/** The path of `to="/a"` or of `:to="'/a'"`. */
function linkUrl({ value, bound }: TemplateLink, lang: Lang): UrlSegments | null {
  if (!bound) {
    return urlSegments(value);
  }
  const parsed = parseExpression(value, lang);
  const statement = parsed?.program.type === 'Program' ? parsed.program.body.at(0) : undefined;
  return statement?.type === 'ExpressionStatement' ? readUrl(statement.expression) : null;
}

/**
 * Whether a name in the template is the function of Nuxt: the script does not bind it, or imports
 * it from Nuxt.
 */
function nuxtInTemplate(bindings: Bindings, scan: FileScan): (name: string) => boolean {
  return name =>
    !Object.hasOwn(bindings, name) ||
    scan.imports.some(ref => NUXT_MODULES.has(ref.specifier) && ref.names.includes(name));
}

/**
 * `<NuxtIsland name="X">` renders the island component `X` on the server by that exact name, so
 * the render code holds no reference to it.
 */
function readIslands(index: TemplateIndex, scan: FileScan): void {
  for (const element of index.elements) {
    if (element.islandName !== null) {
      scan.islands.push({ name: element.islandName, offset: element.offset });
    }
    if (element.dynamicIslandName) {
      scan.quietDynamicComponents.push(element.offset);
    }
  }
}

/** The URLs of the `<NuxtLink>` elements and of the calls in template expressions. */
function readUrls(index: TemplateIndex, bindings: Bindings, scan: FileScan, lang: Lang): void {
  for (const link of index.links) {
    const segments = linkUrl(link, lang);
    if (segments !== null) {
      const { offset } = link;
      scan.urlUses.push({ kind: 'page', callee: 'NuxtLink', segments, method: null, offset });
    }
  }
  const isNuxt = nuxtInTemplate(bindings, scan);
  for (const [from, , content] of index.expressions) {
    const parsed = URL_CALL.test(content) ? parseExpression(content, lang) : null;
    if (parsed === null) {
      continue;
    }
    walk(parsed.program, {
      enter(node) {
        const use = urlCall(node, from + node.start - parsed.start, isNuxt);
        if (use !== null) {
          scan.urlUses.push(use);
        }
      },
    });
  }
}

/** What the render code does not hold: the island names and the URLs. */
export function readElements(
  index: TemplateIndex,
  bindings: Bindings,
  scan: FileScan,
  lang: Lang,
): void {
  readIslands(index, scan);
  readUrls(index, bindings, scan, lang);
}
