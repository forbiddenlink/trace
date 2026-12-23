import { describe, expect, it } from 'vitest';
import { candidateSizes, compare, contentBox, describePart, type MatchPart, type Raster, type Rect, countMatches, type MatchResult, type PartResult } from './match';

type Color = [number, number, number];
const GRAY: Color = [243, 244, 246];
const WHITE: Color = [255, 255, 255];
const INK: Color = [17, 24, 39];
const BLUE: Color = [79, 70, 229];

function picture(width: number, height: number, bg: Color): Raster {
  const r = { data: new Uint8ClampedArray(width * height * 4), width, height };
  fill(r, { x: 0, y: 0, w: width, h: height }, bg);
  return r;
}

function fill(r: Raster, { x, y, w, h }: Rect, c: Color): void {
  for (let j = y; j < y + h; j++) {
    for (let i = x; i < x + w; i++) r.data.set([...c, 255], (j * r.width + i) * 4);
  }
}

/** Uneven bars standing in for a line of text. */
function text(r: Raster, box: Rect, c: Color = INK, seed = 3): void {
  for (let i = 0, n = seed; i < box.w - 4; i += 3 + (n % 4), n = (n * 7 + 5) % 31) {
    fill(r, { x: box.x + i, y: box.y + (n % 4), w: 2, h: box.h - (n % 4) }, c);
  }
}

const TITLE: Rect = { x: 60, y: 60, w: 120, h: 16 };
const BUTTON: Rect = { x: 60, y: 200, w: 180, h: 36 };

function card({ button = BUTTON, title = true, buttonColor = BLUE, at = 0 } = {}): Raster {
  const r = picture(320 + at * 2, 320 + at * 2, GRAY);
  const move = (b: Rect): Rect => ({ ...b, x: b.x + at, y: b.y + at });
  fill(r, move({ x: 40, y: 40, w: 240, h: 240 }), WHITE);
  // Borders make the card's edge visible against the gray, as shadows do in real screens.
  fill(r, move({ x: 40, y: 40, w: 240, h: 1 }), [200, 200, 205]);
  fill(r, move({ x: 40, y: 279, w: 240, h: 1 }), [200, 200, 205]);
  fill(r, move({ x: 40, y: 40, w: 1, h: 240 }), [200, 200, 205]);
  fill(r, move({ x: 279, y: 40, w: 1, h: 240 }), [200, 200, 205]);
  if (title) text(r, move(TITLE));
  fill(r, move(button), buttonColor);
  text(r, move({ x: button.x + 60, y: button.y + 12, w: 60, h: 12 }), WHITE, 11);
  return r;
}

const parts = (button = BUTTON): MatchPart[] => [
  { index: 0, rect: TITLE, box: TITLE },
  { index: 1, rect: button, box: BUTTON },
];

describe('contentBox', () => {
  it('finds the card inside its surroundings', () => {
    expect(contentBox(card())).toEqual({ x: 40, y: 40, w: 240, h: 240 });
  });

  it('sees a borderless white card on the lightest gray', () => {
    const r = picture(100, 100, [249, 250, 251]);
    fill(r, { x: 20, y: 30, w: 60, h: 40 }, WHITE);
    expect(contentBox(r)).toEqual({ x: 20, y: 30, w: 60, h: 40 });
  });

  it('uses the whole picture when nothing stands out', () => {
    expect(contentBox(picture(20, 10, GRAY))).toEqual({ x: 0, y: 0, w: 20, h: 10 });
  });
});

describe('compare', () => {
  it('scores identical pictures at 100 with every part matching', () => {
    const m = compare(card(), card(), parts());
    expect(m.score).toBe(100);
    expect(m.parts.map((p) => p.status)).toEqual(['match', 'match']);
  });

  it('ignores how much empty space surrounds the content', () => {
    expect(compare(card(), card({ at: 40 }), []).score).toBe(100);
  });

  it('does not reward an empty card for being mostly blank', () => {
    const blank = picture(320, 320, GRAY);
    fill(blank, { x: 40, y: 40, w: 240, h: 240 }, WHITE);
    expect(compare(card(), blank, []).score).toBeLessThan(35);
  });

  it('measures a button that landed 14 px too low', () => {
    const low = { ...BUTTON, y: BUTTON.y + 14 };
    const m = compare(card(), card({ button: low }), parts(low));
    expect(m.score).toBeLessThan(100);
    expect(m.parts[0].status).toBe('match');
    expect(m.parts[1]).toMatchObject({ status: 'moved', source: BUTTON });
    expect(m.parts[1].dy).toBe(14);
    expect(describePart(m.parts[1])).toBe('14 px too low');
  });

  it('measures text that came out bigger', () => {
    const big: Rect = { x: 60, y: 60, w: 160, h: 21 };
    const source = card();
    const rendered = card({ title: false });
    // The same bars, enlarged by a third.
    for (let y = 0; y < big.h; y++) {
      for (let x = 0; x < big.w; x++) {
        const i = ((TITLE.y + Math.floor(y / 1.333)) * 320 + TITLE.x + Math.floor(x / 1.333)) * 4;
        rendered.data.set(source.data.slice(i, i + 4), ((big.y + y) * 320 + big.x + x) * 4);
      }
    }
    const m = compare(source, rendered, [{ index: 0, rect: big, box: TITLE }]);
    expect(m.parts[0].status).toBe('resized');
    expect(describePart(m.parts[0])).toContain('about 33% too big');
  });

  it('reports a button in the wrong color as different', () => {
    const m = compare(card(), card({ buttonColor: [22, 163, 74] }), parts());
    expect(m.parts[1].status).toBe('different');
    expect(describePart(m.parts[1])).toBe('looks different');
  });

  it('reports different words in the same place as different', () => {
    const rendered = card({ title: false });
    text(rendered, TITLE, INK, 17);
    expect(compare(card(), rendered, parts()).parts[0].status).toBe('different');
  });

  it('places a part that looks different by its pixels when the box given is off', () => {
    const rendered = card({ title: false });
    text(rendered, TITLE, INK, 17);
    const [title, button] = parts();
    const result = compare(card(), rendered, [
      { ...title, box: { ...TITLE, y: TITLE.y - 14 } },
      button,
    ]);
    expect(result.parts[0].status).toBe('different');
    expect(Math.abs(result.parts[0].source.y - TITLE.y)).toBeLessThanOrEqual(2);
  });

  it('says a part stayed behind when everything around it moved', () => {
    const rows = [60, 85, 110, 135].map((y) => ({ x: 60, y, w: 120, h: 12 }));
    const draw = (by: number[]): Raster => {
      const r = card({ title: false });
      rows.forEach((row, i) => text(r, { ...row, y: row.y + by[i] }, INK, 3 + i * 5));
      return r;
    };
    const by = [16, 16, 16, 0];
    const result = compare(draw([0, 0, 0, 0]), draw(by), [
      ...rows.map((row, index) => ({ index, rect: { ...row, y: row.y + by[index] }, box: row })),
      { index: 4, rect: { x: 50, y: 50, w: 200, h: 120 }, box: { x: 50, y: 50, w: 200, h: 120 } },
    ]);
    expect(result.parts.map((p) => p.status)).toEqual(['match', 'match', 'match', 'moved', 'moved']);
  });

  it('lowers the score when text is missing', () => {
    expect(compare(card(), card({ title: false }), []).score).toBeLessThan(90);
  });

  it('marks parts without a rendered element as unlinked, and containers as groups', () => {
    const whole: Rect = { x: 40, y: 40, w: 240, h: 240 };
    const m = compare(card(), card(), [
      { index: 0, rect: whole, box: whole },
      { index: 1, rect: null, box: TITLE },
      { index: 2, rect: BUTTON, box: BUTTON },
    ]);
    expect(m.parts.map((p) => p.status)).toEqual(['group', 'unlinked', 'match']);
  });
});

describe('candidateSizes', () => {
  it('offers the usual pixel densities and drops impossible widths', () => {
    expect(candidateSizes(1280, 712).map((s) => s.w)).toEqual([1280, 853, 640, 427]);
    expect(candidateSizes(2880, 1800).map((s) => s.w)).toEqual([1920, 1440, 960]);
    expect(candidateSizes(2400, 1500, true)).toContainEqual({ w: 1440, h: 900 });
    expect(candidateSizes(120, 60)).toEqual([{ w: 280, h: 140 }]);
  });
});

describe('countMatches', () => {
  const at = (index: number, status: PartResult['status'], rendered: Rect | null): PartResult => ({
    index,
    status,
    dx: 0,
    dy: 0,
    scale: 1,
    similarity: 1,
    source: { x: 0, y: 0, w: 10, h: 10 },
    rendered,
  });
  const card = { x: 0, y: 0, w: 200, h: 200 };
  const top = { x: 10, y: 10, w: 50, h: 20 };
  const bottom = { x: 10, y: 60, w: 50, h: 20 };
  const count = (...parts: PartResult[]) => countMatches({ parts } as MatchResult);

  it('counts the same total whether or not a container moved', () => {
    const inside = [at(1, 'match', top), at(2, 'match', bottom)];
    expect(count(at(0, 'group', card), ...inside)).toEqual({ matched: 3, total: 3 });
    expect(count(at(0, 'moved', card), ...inside)).toEqual({ matched: 2, total: 3 });
  });

  it('does not call a container matched when something inside it is wrong', () => {
    expect(
      count(at(0, 'group', card), at(1, 'match', top), at(2, 'different', bottom)),
    ).toEqual({ matched: 1, total: 3 });
  });

  it('leaves out parts that no element was rendered for', () => {
    expect(count(at(0, 'match', top), at(1, 'unlinked', null))).toEqual({ matched: 1, total: 1 });
  });
});

