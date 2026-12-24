import { describe, expect, it } from 'vitest';
import { GALLERY_EXAMPLES } from '../data/gallery';
import { stripTraceIds } from '../lib/preview/measure';
import { buildCodeRows, buildLedger, buildMarks, findUsageLine, formatEntries, summarizeEntries } from './TracePlate.logic';

const login = GALLERY_EXAMPLES.find((e) => e.id === 'login-form')!;

describe('TracePlate logic', () => {
  it('finds the n-th usage inside the export default body, not the helper definitions', () => {
    const jsx = 'const Card = () => <div/>;\nexport default function App() {\n  return <Card a>\n<Card b/>;\n}';
    expect(findUsageLine(jsx, 'Card', 0)).toBe(2);
    expect(findUsageLine(jsx, 'Card', 1)).toBe(3);
    expect(findUsageLine(jsx, 'Card', 2)).toBe(-1);
  });

  it('ties the cached login-form detections to real code lines', () => {
    const marks = buildMarks(login, [0, 4, 7, 8, 9]);
    expect(marks.map((m) => m.componentName)).toEqual(['Card', 'Input', 'Input', 'Checkbox', 'Button']);
    expect(marks.map((m) => m.tag)).toEqual(['A', 'B', 'C', 'D', 'E']);
    const lines = stripTraceIds(login.result.jsx).split('\n');
    for (const m of marks) expect(lines[m.codeLine]).toContain(`<${m.componentName}`);
    // The second Input is the password field, the second Button usage is "Sign in".
    expect(lines[marks[2].codeLine + 1]).toContain('password');
    expect(lines[marks[4].codeLine]).toContain('Sign in');
  });

  it('emits strictly ordered rows with elisions between gaps', () => {
    const marks = buildMarks(login, [0, 4, 7, 8, 9]);
    const rows = buildCodeRows(stripTraceIds(login.result.jsx), marks, 2, 2);
    const nums = rows.filter((r) => r.line !== null).map((r) => r.line as number);
    expect([...nums].sort((a, b) => a - b)).toEqual(nums);
    expect(rows.some((r) => r.line === null)).toBe(true);
    for (const m of marks) expect(nums).toContain(m.codeLine);
  });
});

describe('TracePlate entry summary', () => {
  it('counts the catalog entries the plate actually used, in first-use order', () => {
    const marks = buildMarks(login, [0, 4, 7, 8, 9]);
    expect(summarizeEntries(marks)).toEqual([
      { name: 'Card', count: 1, tags: ['A'] },
      { name: 'Input', count: 2, tags: ['B', 'C'] },
      { name: 'Checkbox', count: 1, tags: ['D'] },
      { name: 'Button', count: 1, tags: ['E'] },
    ]);
  });

  it('formats the entries line for the title block', () => {
    const marks = buildMarks(login, [0, 4, 7, 8, 9]);
    expect(formatEntries(summarizeEntries(marks))).toBe('Card, Input x2, Checkbox, Button');
    expect(formatEntries([])).toBe('none');
  });

  it('gives a one-based line number for every mark ledger row', () => {
    const marks = buildMarks(login, [0, 4, 7, 8, 9]);
    const rows = buildLedger(marks);
    expect(rows).toHaveLength(5);
    expect(rows[0]).toEqual({ tag: 'A', componentName: 'Card', line: marks[0].codeLine + 1 });
  });
});
