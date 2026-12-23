import { describe, expect, it } from 'vitest';
import { asProbeMessage, stripTraceIds, traceLine } from './measure';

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
