import type { Rule } from 'eslint';
import { relative } from 'pathe';

import type { Finding, RuleName } from '#src/types.ts';
import { realPath } from '#src/utils/fs.ts';

import type { FileLint } from './lint-file.ts';
import { lintFile } from './lint-file.ts';
import type { Project } from './load-project.ts';
import { reportLocation } from './location.ts';
import { projectFor } from './project.ts';
import { isCurrent } from './shadowed.ts';

interface RuleOptions {
  /** Nuxt project root, relative to the working dir. Found from the file by default. */
  root?: string;
}

const OPTIONS_SCHEMA = [
  {
    type: 'object',
    properties: { root: { type: 'string' } },
    additionalProperties: false,
  },
];

function describeFinding(finding: Finding, rootDir: string): string {
  if (finding.target === null) {
    return finding.message;
  }
  const where = `${finding.symbol} → ${relative(rootDir, finding.target)}`;
  if (finding.rule === 'layer-internal') {
    return `${finding.message}: ${where} (exposed by "${finding.toLayer}": ${finding.exposed?.join(', ') ?? ''})`;
  }
  if (finding.rule !== 'layer-boundary') {
    return finding.message;
  }
  const scoped = (finding.scoped ?? []).map(
    entry => `${entry.layer} (only ${entry.only.join(', ')})`,
  );
  const all = [...(finding.allowed ?? []), ...scoped];
  const allowed = all.length === 0 ? 'no other layers' : all.join(', ');
  return `${finding.message}: ${where} (allowed for "${finding.fromLayer}": ${allowed})`;
}

type Report = (context: Rule.RuleContext, file: string, project: Project) => void;

/** A rule that reports on the file when its project loads. */
function createRule(description: string, report: Report, reportsSetup = false): Rule.RuleModule {
  return {
    meta: {
      type: 'problem',
      docs: { description },
      schema: OPTIONS_SCHEMA,
    },
    create(context): Rule.RuleListener {
      const [options] = context.options as (RuleOptions | undefined)[];
      return {
        'Program:exit'(): void {
          // The editor can give a path with `\` or another case than the disk.
          const file = realPath(context.filename);
          const load = projectFor(file, options?.root);
          if (load.ok) {
            report(context, file, load.project);
          } else if (reportsSetup) {
            // Reported once, by the boundary rule, so a missing registry is not a wall of errors.
            context.report({ loc: { line: 1, column: 0 }, message: `layerscope: ${load.message}` });
          }
        },
      };
    },
  };
}

/** Reports what the analysis of the text in the editor finds, at its place in that text. */
function reportUses(pick: (lint: FileLint) => Finding[]): Report {
  return (context, file, project) => {
    const { text } = context.sourceCode;
    const lint = lintFile(file, text, project);
    for (const finding of pick(lint)) {
      const { line, column, outside } = reportLocation(finding, lint.source, text);
      const message = describeFinding(finding, project.rootDir);
      context.report({
        loc: { line, column: column - 1 },
        message: outside ? `${message} (template line ${finding.line})` : message,
      });
    }
  };
}

/**
 * A rule for a finding on a whole file that loses to another one. It comes from the registry, not
 * from the text, so it is at the start of what the linter passed.
 */
function createShadowedRule(rule: RuleName, description: string): Rule.RuleModule {
  return createRule(description, (context, file, project) => {
    for (const finding of project.shadowed.get(file) ?? []) {
      if (finding.rule === rule && isCurrent(finding)) {
        context.report({ loc: { line: 1, column: 0 }, message: finding.message });
      }
    }
  });
}

const SHADOWED_DESCRIPTIONS = {
  'shadowed-component': 'Report components that a component of another layer overrides',
  'shadowed-layout': 'Report layouts that a layout of another layer overrides',
  'shadowed-middleware': 'Report route middleware that middleware of another layer overrides',
  'shadowed-page': 'Report pages that a page of another layer overrides',
  'shadowed-server-route': 'Report server routes that a server route of another layer overrides',
  'shadowed-auto-import': 'Report auto-imports that an auto-import of another layer overrides',
} satisfies Partial<Record<RuleName, string>>;

export const rules: Record<string, Rule.RuleModule> = {
  'layer-boundary': createRule(
    'Disallow dependencies, including auto-imports, into layers this layer may not use',
    reportUses(lint => lint.boundary),
    true,
  ),
  'layer-internal': createRule(
    'Disallow uses of symbols that their layer does not expose',
    reportUses(lint => lint.internal),
  ),
  'unresolved-reference': createRule(
    'Report identifiers, components and imports that cannot be resolved, and code that cannot be read',
    reportUses(lint => lint.unresolved),
  ),
  ...Object.fromEntries(
    Object.entries(SHADOWED_DESCRIPTIONS).map(([rule, description]) => [
      rule,
      createShadowedRule(rule as RuleName, description),
    ]),
  ),
};
