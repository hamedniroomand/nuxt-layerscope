import type { ScopeTracker } from 'oxc-walker';

/** The modules that export the functions of Nuxt that the scan reads. */
export const NUXT_MODULES = new Set([
  '#imports',
  '#app',
  '#app/composables/asyncData',
  '#app/composables/fetch',
  '#app/composables/router',
  'nuxt/app',
]);

/** The auto-import of Nuxt, or an import from Nuxt. A local function of that name is not it. */
export function isNuxtFunction(name: string, tracker: ScopeTracker): boolean {
  const declaration = tracker.getDeclaration(name);
  return (
    declaration === null ||
    (declaration.type === 'Import' && NUXT_MODULES.has(declaration.importNode.source.value))
  );
}
