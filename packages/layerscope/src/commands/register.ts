import { registerCheck } from './check.ts';
import { registerDrift } from './drift.ts';
import { registerFix } from './fix.ts';
import { registerGraph } from './graph.ts';
import { registerInit } from './init.ts';
import { registerLayers } from './layers.ts';
import { registerMcp } from './mcp.ts';
import type { Cli } from './shared.ts';
import { registerUnused } from './unused.ts';
import { registerWhy } from './why.ts';

/** Every command, in the order of `--help`. */
export function registerCommands(cli: Cli): void {
  registerInit(cli);
  registerCheck(cli);
  registerDrift(cli);
  registerFix(cli);
  registerLayers(cli);
  registerWhy(cli);
  registerGraph(cli);
  registerUnused(cli);
  registerMcp(cli);
}
