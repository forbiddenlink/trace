import { describe, expect, it } from 'vitest';
import { asProbeMessage, readShots, stripTraceIds, traceLine } from './measure';

describe('stripTraceIds', () => {
  it('removes every form of the attribute and nothing else', () => {
    const code = `<a data-trace="0" id="x"><b data-trace={1} /><i data-trace='2'>data</i></a>`;
    expect(stripTraceIds(code)).toBe('<a id="x"><b /><i>data</i></a>');
  });
});

describe('traceLine', () => {
  const code = '<div>\n  <p data-trace="1">\n  <p data-trace="12">\n  <p data-trace={3}>';
  it('finds the line, without confusing 1 with 12', () => {
    expect(traceLine(code, 1)).toBe(2);
    expect(traceLine(code, 12)).toBe(3);
    expect(traceLine(code, 3)).toBe(4);
    expect(traceLine(code, 2)).toBeNull();
  });
});

describe('asProbeMessage', () => {
  it('ignores messages from anything but the probe', () => {
    expect(asProbeMessage(null)).toBeNull();
    expect(asProbeMessage({ type: 'done' })).toBeNull();
    expect(asProbeMessage({ type: 'trace-measured', id: 1 })).toBeNull();
    expect(asProbeMessage({ type: 'trace-probe-hover', index: 'x' })).toEqual({
      type: 'trace-probe-hover',
      index: null,
    });
  });
});

describe('readShots', () => {
  const size = { w: 2, h: 2 };
  const shot = (over: object = {}, raster: object = {}) => ({
    size,
    raster: { width: 2, height: 2, data: new Uint8ClampedArray(16), ...raster },
    rects: { 0: { x: 0, y: 0, w: 1, h: 1 } },
    ...over,
  });

  it('accepts what was asked for, and keeps the studio’s own size', () => {
    expect(readShots([shot({ size: { w: 1e9, h: 1e9 } })], [size])?.[0].size).toEqual(size);
  });

  it.each([
    ['too many shots', [shot(), shot()]],
    ['not a shot', [null]],
    ['another width', [shot({}, { width: 1, height: 4 })]],
    ['too tall', [shot({}, { height: 7, data: new Uint8ClampedArray(56) })]],
    ['pixels that do not fit the size', [shot({}, { data: new Uint8ClampedArray(4) })]],
    ['a plain array of pixels', [shot({}, { data: Array(16).fill(0) })]],
    ['a rectangle that is not finite', [shot({ rects: { 0: { x: NaN, y: 0, w: 1, h: 1 } } })]],
  ])('rejects %s', (_, shots) => {
    expect(readShots(shots, [size])).toBeNull();
  });
});
