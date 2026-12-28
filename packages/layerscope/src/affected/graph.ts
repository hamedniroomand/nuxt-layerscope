/** Which layers use a layer, from the uses and from what the analysis cannot follow. */
import type { Project } from './project.ts';
import type { References } from './references.ts';
import { componentLayers, runtimeRenderers } from './runtime.ts';
import { reachedFiles, registryRoutes } from './urls.ts';
import { usesOf } from './uses.ts';

type Add = (used: string | null | undefined, user: string) => void;

/** A URL that can reach files of several layers gives no edge, so each of them counts. */
function addUrlUses(project: Project, references: Map<string, References>, add: Add): void {
  const known = registryRoutes(project.result);
  for (const [user, { urls }] of references) {
    for (const file of urls.flatMap(use => reachedFiles(known, use))) {
      add(project.ownerOf(file)?.name, user);
    }
  }
}

/** The users of each layer, by layer name. */
export function usersOf(
  project: Project,
  references: Map<string, References>,
): Map<string, Set<string>> {
  const { result, ownerOf } = project;
  const users = new Map<string, Set<string>>(result.layers.map(layer => [layer.name, new Set()]));
  const add: Add = (used, user): void => {
    if (used !== user) {
      users.get(used ?? '')?.add(user);
    }
  };
  for (const edge of usesOf(result)) {
    add(edge.toLayer, edge.fromLayer);
    // An accepted override: the use counts for the replaced file, and Nuxt runs the winner.
    if (edge.winner !== undefined) {
      add(ownerOf(edge.winner)?.name, edge.fromLayer);
    }
  }
  for (const renderer of runtimeRenderers(project)) {
    for (const used of componentLayers(project)) {
      add(used, renderer);
    }
  }
  addUrlUses(project, references, add);
  // A file that cannot be read can use anything.
  for (const { file } of result.unreadFiles) {
    const user = ownerOf(file)?.name;
    for (const used of user === undefined ? [] : result.layers) {
      add(used.name, user ?? '');
    }
  }
  return users;
}
