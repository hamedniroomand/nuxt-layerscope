const graphemes = new Intl.Segmenter();

/** East Asian wide and fullwidth characters, and emoji: two columns in a terminal. */
const WIDE =
  /[\u1100-\u115F\u2E80-\u303E\u3041-\u33FF\u3400-\u4DBF\u4E00-\u9FFF\uA000-\uA4CF\uAC00-\uD7A3\uF900-\uFAFF\uFE30-\uFE4F\uFF00-\uFF60\uFFE0-\uFFE6\u{20000}-\u{3FFFD}\p{Emoji_Presentation}]|\uFE0F/u;

const ZERO = /^[\p{Mark}\p{Default_Ignorable_Code_Point}]+$/u;

function columns(grapheme: string): number {
  if (ZERO.test(grapheme)) {
    return 0;
  }
  return WIDE.test(grapheme) ? 2 : 1;
}

/** The columns that a text takes in a terminal. `padEnd` counts code units, not columns. */
export function displayWidth(text: string): number {
  return [...graphemes.segment(text)].reduce((sum, { segment }) => sum + columns(segment), 0);
}

/** A control character would break a line of a table, so it is shown as an escape. */
export function printable(text: string): string {
  return text.replaceAll(/\p{Cc}/gu, char => JSON.stringify(char).slice(1, -1));
}

/** The rows of a table with aligned columns, indented by two spaces. */
export function alignRows(rows: string[][], rightAligned = new Set<number>()): string[] {
  const widths = (rows[0] ?? []).map((_, column) =>
    Math.max(...rows.map(row => displayWidth(row[column]))),
  );
  return rows.map(row => {
    const padded = row.map((cell, column) => {
      const space = ' '.repeat(widths[column] - displayWidth(cell));
      return rightAligned.has(column) ? `${space}${cell}` : `${cell}${space}`;
    });
    return `  ${padded.join('  ')}`.trimEnd();
  });
}
