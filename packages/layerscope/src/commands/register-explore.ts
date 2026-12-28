import { registerAffected } from './affected.ts';
import { registerGraph } from './graph.ts';
import { registerLayers } from './layers.ts';
import { registerPlan } from './plan.ts';
import type { Cli } from './shared.ts';
import { registerSymbols } from './symbols.ts';
import { registerUnused } from './unused.ts';
import { registerWhy } from './why.ts';

/** The commands that only show what the project has, in the order of `--help`. */
export function registerExplore(cli: Cli): void {
  registerLayers(cli);
  registerSymbols(cli);
  registerPlan(cli);
  registerAffected(cli);
  registerWhy(cli);
  registerGraph(cli);
  registerUnused(cli);
}
