import { afterEach, describe, expect, it, vi } from 'vitest';
import { fitWithin, MAX_IMAGE_SIDE, MAX_UPLOAD_BYTES, prepareImage } from './vision';

function stubBitmap(width: number, height: number) {
  vi.stubGlobal('createImageBitmap', vi.fn().mockResolvedValue({ width, height, close: vi.fn() }));
}

/** Fake canvas whose encoder returns the given byte sizes in order. */
function stubCanvas(sizes: number[]) {
  const calls: Array<{ type: string; width: number; height: number }> = [];
  const canvas = {
    width: 0,
    height: 0,
    getContext: () => ({ fillRect: vi.fn(), drawImage: vi.fn(), fillStyle: '' }),
    toBlob(cb: (b: Blob) => void, type: string) {
      calls.push({ type, width: canvas.width, height: canvas.height });
      cb(new Blob([new Uint8Array(sizes.shift() ?? 10)], { type }));
    },
  };
  vi.spyOn(document, 'createElement').mockReturnValue(canvas as unknown as HTMLElement);
  return calls;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('fitWithin', () => {
  it('scales the longest side down and keeps the ratio', () => {
    expect(fitWithin(4800, 2400, 2400)).toEqual({ width: 2400, height: 1200 });
    expect(fitWithin(1000, 8000, 2400)).toEqual({ width: 300, height: 2400 });
  });
  it('never scales up', () => {
    expect(fitWithin(640, 400, 2400)).toEqual({ width: 640, height: 400 });
  });
});

describe('prepareImage', () => {
  it('sends a small PNG untouched', async () => {
    stubBitmap(640, 400);
    const url = await prepareImage(new Blob(['abc'], { type: 'image/png' }));
    expect(url).toBe(`data:image/png;base64,${btoa('abc')}`);
  });

  it('re-encodes a format the API does not accept', async () => {
    stubBitmap(640, 400);
    const calls = stubCanvas([10]);
    const url = await prepareImage(new Blob(['abc'], { type: 'image/avif' }));
    expect(calls).toEqual([{ type: 'image/png', width: 640, height: 400 }]);
    expect(url).toMatch(/^data:image\/png;base64,/);
  });

  it('scales a huge screenshot and falls back to JPEG until it fits', async () => {
    stubBitmap(MAX_IMAGE_SIDE * 2, 1200);
    const calls = stubCanvas([MAX_UPLOAD_BYTES + 1, MAX_UPLOAD_BYTES + 1, 10]);
    await prepareImage(new Blob(['abc'], { type: 'image/png' }));
    expect(calls.map((c) => [c.type, c.width])).toEqual([
      ['image/png', MAX_IMAGE_SIDE],
      ['image/jpeg', MAX_IMAGE_SIDE],
      ['image/jpeg', MAX_IMAGE_SIDE / 2],
    ]);
  });

  it('gives a readable error for a file that is not an image', async () => {
    vi.stubGlobal('createImageBitmap', vi.fn().mockRejectedValue(new Error('decode')));
    await expect(prepareImage(new Blob(['x'], { type: 'image/png' }))).rejects.toThrow(
      /could not be read as an image/,
    );
  });
});
