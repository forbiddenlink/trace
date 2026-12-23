import { describe, expect, it } from 'vitest';
import type { MatchResult, PartResult } from '../../lib/match';
import { fixRequest, tracedParts, verdict } from './parts';
import { addVersion, keepEdits, type History } from './versions';

const rect = { x: 0, y: 0, w: 10, h: 10 };
const part = (index: number, p: Partial<PartResult>): PartResult => ({
  index,
  status: 'match',
  dx: 0,
  dy: 0,
  scale: 1,
  similarity: 1,
  source: rect,
  rendered: rect,
  ...p,
});
const match = (parts: PartResult[]): MatchResult => ({
  score: 50,
  offset: { x: 0, y: 0 },
  sourceContent: rect,
  renderedContent: rect,
  parts,
});

describe('measured parts', () => {
  const parts = tracedParts(
    ['Title', 'Button', 'Card', 'Icon'],
    match([
      part(0, {}),
      part(1, { status: 'moved', dy: 14 }),
      part(2, { status: 'group' }),
      part(3, { status: 'unlinked', rendered: null }),
    ]),
  );

  it('asks to fix only what differs', () => {
    const request = fixRequest(parts);
    expect(request).toContain('- Button (data-trace="1"): 14 px too low');
    expect(request).not.toContain('Title');
    expect(request).not.toContain('Icon');
    expect(fixRequest(parts.slice(0, 1))).toBe('');
  });

  it('never calls an unjudged part a match', () => {
    expect(parts.map(verdict)).toEqual([
      'matches',
      '14 px too low',
      'a container, judged by what is inside it',
      'not linked to an element in the result',
    ]);
  });
});

describe('version history', () => {
  const version = (label: string) => ({ label, code: label, result: { detections: [] } });
  const start: History = { versions: [version('first')], current: 0 };

  it('keeps hand edits with the version they were made in', () => {
    const next = addVersion(keepEdits(start, 'edited'), version('second'));
    expect(next.current).toBe(1);
    expect(next.versions.map((v) => v.code)).toEqual(['edited', 'second']);
  });

  it('drops old versions but never the first trace', () => {
    let history = start;
    for (let i = 0; i < 30; i++) history = addVersion(history, version(`v${i}`));
    expect(history.versions).toHaveLength(20);
    expect(history.versions[0].label).toBe('first');
    expect(history.versions[history.current].label).toBe('v29');
  });
});
