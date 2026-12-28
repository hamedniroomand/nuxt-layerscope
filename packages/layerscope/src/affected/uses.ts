import type { AnalyzeResult, Edge } from '#src/types.ts';

/**
 * Every use that makes one layer depend on another: references, the files that only `unused`
 * reads, type positions, and server routes and pages by their URL.
 */
export function usesOf(result: AnalyzeResult): Edge[] {
  return [...result.edges, ...result.extraEdges, ...result.typeEdges, ...result.urlEdges];
}
