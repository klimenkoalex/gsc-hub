function escape(field: string): string {
  // Excel and similar spreadsheet apps can evaluate formula-like cells. A tab
  // inside a quoted cell keeps these values as text, including after re-saving.
  const safe = /^[=+\-@\t\r\n＝＋－＠]/.test(field) ? `\t${field}` : field;
  if (/[",\n\r\t]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function rowsToCsv<T>(
  header: string[],
  rows: T[],
  mapper: (row: T) => string[]
): string {
  const lines: string[] = [header.map(escape).join(',')];
  for (const row of rows) {
    lines.push(mapper(row).map(escape).join(','));
  }
  return lines.join('\n') + '\n';
}
