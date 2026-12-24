import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { generateText } = vi.hoisted(() => ({ generateText: vi.fn() }));
vi.mock('ai', () => ({ generateText, Output: { object: (o: unknown) => o } }));
vi.mock('@ai-sdk/google', () => ({ google: (id: string) => id }));

import handler from '../../api/generate';

const image = `data:image/png;base64,${btoa('png')}`;
const jsx = 'export default function App() { return <p>hi</p>; }';
let ip = 0;

async function post(body: unknown, method = 'POST') {
  const headers: Record<string, string> = {};
  const out = { status: 0, body: undefined as unknown, headers };
  const res = {
    setHeader: (k: string, v: string) => {
      headers[k.toLowerCase()] = v;
    },
    status(code: number) {
      out.status = code;
      return res;
    },
    json(value: unknown) {
      out.body = value;
      return res;
    },
    end: () => res,
  };
  ip += 1;
  const req = { method, headers: { 'x-forwarded-for': `10.0.0.${ip}` }, body };
  await handler(req as never, res as never);
  return out;
}

describe('POST /api/generate', () => {
  beforeEach(() => {
    vi.stubEnv('GOOGLE_GENERATIVE_AI_API_KEY', 'test');
    vi.stubEnv('UPSTASH_REDIS_REST_URL', '');
    vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', '');
    vi.spyOn(console, 'error').mockImplementation(() => {});
    generateText.mockReset();
    generateText.mockResolvedValue({
      output: { detections: [], jsx, componentsUsed: [], notes: '' },
    });
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('returns a generated component and allows no other site to call it', async () => {
    const res = await post({ imageDataUrl: image });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ jsx, repairs: 0 });
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('says new traces are paused when the AI credit has run out', async () => {
    generateText.mockRejectedValue(new Error('Your prepayment credits are depleted. See secret'));
    const res = await post({ imageDataUrl: image });
    expect(res.status).toBe(503);
    expect(res.body).toEqual({
      error: 'Trace cannot make new components right now. The saved examples still work.',
    });
  });

  it('refuses oversized code before calling the model', async () => {
    const res = await post({
      imageDataUrl: image,
      previousJsx: 'x'.repeat(4_000_000),
      errorMessage: 'make it blue',
      repairReason: 'refine',
    });
    expect(res.status).toBe(413);
    expect(generateText).not.toHaveBeenCalled();
  });

  it('refuses an oversized refine request before calling the model', async () => {
    const res = await post({
      imageDataUrl: image,
      previousJsx: jsx,
      errorMessage: 'x'.repeat(5_000),
      repairReason: 'refine',
    });
    expect(res.status).toBe(413);
    expect(generateText).not.toHaveBeenCalled();
  });

  it('trims long compiler output instead of refusing the repair', async () => {
    const res = await post({
      imageDataUrl: image,
      previousJsx: jsx,
      errorMessage: `${'e'.repeat(4_000)}TAIL`,
    });
    expect(res.status).toBe(200);
    const prompt = generateText.mock.calls[0][0].messages[0].content[0].text as string;
    expect(prompt).toContain('eeee');
    expect(prompt).not.toContain('TAIL');
  });

  it('rejects an unsupported image type', async () => {
    const res = await post({ imageDataUrl: `data:image/svg+xml;base64,${btoa('<svg/>')}` });
    expect(res.status).toBe(400);
    expect(generateText).not.toHaveBeenCalled();
  });

  it('hides provider errors', async () => {
    generateText.mockRejectedValue(new Error('secret project abc'));
    const res = await post({ imageDataUrl: image });
    expect(res.status).toBe(500);
    expect(JSON.stringify(res.body)).not.toContain('abc');
  });
});
