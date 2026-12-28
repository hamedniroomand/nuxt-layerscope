import { analyze } from '#src/analyze/index.ts';
import { LayerscopeError } from '#src/errors.ts';
import { layerList } from '#src/layer-list.ts';
import { formatLayers, isLayersFormat, LAYERS_FORMATS } from '#src/report/layers.ts';
import { projectRoot } from '#src/utils/fs.ts';

import type { Cli, CommonFlags } from './shared.ts';
import { EXIT_CLEAN, toSource, withCommonOptions, writeNotes } from './shared.ts';

export async function layers(root: string | undefined, flags: CommonFlags): Promise<number> {
  const { format } = flags;
  if (!isLayersFormat(format)) {
    throw new LayerscopeError(`Unknown format "${format}". Use ${LAYERS_FORMATS.join(', ')}.`);
  }
  const result = await analyze({
    rootDir: projectRoot(root),
    configFile: flags.config,
    prepare: flags.prepare,
    source: toSource(flags.source),
  });
  process.stdout.write(formatLayers(layerList(result), format));
  writeNotes(result, flags.verbose === true);
  return EXIT_CLEAN;
}

export function registerLayers(cli: Cli): void {
  withCommonOptions(
    cli
      .command('layers [root]', 'List the layers, highest priority first')
      .option('--format <format>', `Output format: ${LAYERS_FORMATS.join(', ')}`, {
        default: 'text',
      }),
  ).action(layers);
}
