import { registerCheck } from './check.ts';
import { registerDrift } from './drift.ts';
import { registerFix } from './fix.ts';
import { registerInit } from './init.ts';
import { registerMcp } from './mcp.ts';
import { registerExplore } from './register-explore.ts';
import type { Cli } from './shared.ts';

/** Every command, in the order of `--help`. */
export function registerCommands(cli: Cli): void {
  registerInit(cli);
  registerCheck(cli);
  registerDrift(cli);
  registerFix(cli);
  registerExplore(cli);
  registerMcp(cli);
}
