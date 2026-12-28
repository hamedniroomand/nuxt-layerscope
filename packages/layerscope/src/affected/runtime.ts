/** The layers that can render any component: by a name chosen at runtime, or from content files. */
import type { Project } from './project.ts';
import { usesOf } from './uses.ts';

const CONTENT_RENDERER = /^(?:Lazy)?(?:Content(?:Renderer|Doc|List)?|MDC(?:Renderer)?)$/u;

export function runtimeRenderers({ result, ownerOf }: Project): Set<string> {
  const renderers = result.dynamicComponentFiles.flatMap(file => ownerOf(file)?.name ?? []);
  const content = result.nuxtContent
    ? usesOf(result)
        .filter(edge => edge.kind === 'component' && CONTENT_RENDERER.test(edge.symbol))
        .map(edge => edge.fromLayer)
    : [];
  return new Set([...renderers, ...content]);
}

/** The layers that have a component. */
export function componentLayers({ result, ownerOf }: Project): Set<string> {
  return new Set(
    [...result.symbols.components.values()]
      .flat()
      .flatMap(({ file }) => (file === null ? [] : (ownerOf(file)?.name ?? []))),
  );
}
