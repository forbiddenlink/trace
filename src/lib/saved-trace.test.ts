import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearTrace, loadTrace, saveTrace } from './saved-trace';

const trace = { imageUrl: 'data:image/png;base64,AA', result: { detections: [] }, code: 'edited' };

describe('saved trace', () => {
  beforeEach(() => window.sessionStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it('round-trips and clears', () => {
    saveTrace(trace);
    expect(loadTrace()).toEqual(trace);
    clearTrace();
    expect(loadTrace()).toBeNull();
  });

  it('ignores malformed data', () => {
    window.sessionStorage.setItem('trace-current', '{"imageUrl":1}');
    expect(loadTrace()).toBeNull();
    window.sessionStorage.setItem('trace-current', 'not json');
    expect(loadTrace()).toBeNull();
  });

  it('drops the older copy when the new one does not fit', () => {
    saveTrace(trace);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    saveTrace({ ...trace, code: 'newer' });
    expect(loadTrace()).toBeNull();
  });
});
