import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { generateText } = vi.hoisted(() => ({ generateText: vi.fn() }));
vi.mock('ai', () => ({ generateText, Output: { object: (o: unknown) => o } }));
vi.mock('@ai-sdk/google', () => ({ google: (id: string) => id }));

const sentry = vi.hoisted(() => ({
  init: vi.fn(),
  captureException: vi.fn(),
  flush: vi.fn().mockResolvedValue(true),
}));
vi.mock('@sentry/node', () => sentry);
// The real esbuild does not load under jsdom, which would skip the compile check.
vi.mock('esbuild', () => ({
  transform: async (code: string) => {
    if (code === 'function (') throw new Error('Unexpected end of file');
  },
}));

import handler from '../../api/generate';
import { friendlyError } from '../components/ScreenshotStudio.logic';

const image = `data:image/png;base64,${btoa('png')}`;
const jsx = 'export default function App() { return <p>hi</p>; }';
let ip = 0;

async function post(body: unknown, method = 'POST', extraHeaders: Record<string, string> = {}) {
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
  const req = { method, headers: { 'x-forwarded-for': `10.0.0.${ip}`, ...extraHeaders }, body };
  await handler(req as never, res as never);
  return out;
}

describe('POST /api/generate', () => {
  beforeEach(() => {
    vi.stubEnv('GOOGLE_GENERATIVE_AI_API_KEY', 'test');
    vi.stubEnv('UPSTASH_REDIS_REST_URL', '');
    vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', '');
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubEnv('VITE_SENTRY_DSN', 'https://key@example.com/1');
    sentry.captureException.mockClear();
    sentry.flush.mockClear();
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

  it('says new traces are paused when the free tier limit is reached', async () => {
    generateText.mockRejectedValue(
      Object.assign(new Error('Failed after 3 attempts. secret'), { lastError: { statusCode: 429 } }),
    );
    const res = await post({ imageDataUrl: image });
    expect(res.status).toBe(503);
    expect(res.body).toEqual({
      error: 'Trace cannot make new components right now. The saved examples still work.',
    });
  });

  it('skips models that are overloaded or too slow, and keeps the one that works for repairs', async () => {
    const overloaded = Object.assign(new Error('high demand'), { statusCode: 503 });
    const broken = { output: { detections: [], jsx: 'function (', componentsUsed: [], notes: '' } };
    generateText
      .mockRejectedValueOnce(overloaded)
      .mockRejectedValueOnce(new DOMException('timed out', 'TimeoutError'))
      .mockResolvedValueOnce(broken);
    const res = await post({ imageDataUrl: image });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ jsx, repairs: 1 });
    expect(generateText.mock.calls.map(([call]) => call.model)).toEqual([
      'gemini-3.6-flash',
      'gemini-3.5-flash-lite',
      'gemini-4-hydrogen',
      'gemini-4-hydrogen',
    ]);
    expect(generateText.mock.calls[2][0].providerOptions.google.thinkingConfig).toEqual({
      thinkingLevel: 'low',
    });
  });

  it('says new traces are paused when every model is overloaded', async () => {
    generateText.mockRejectedValue(Object.assign(new Error('high demand'), { statusCode: 503 }));
    const res = await post({ imageDataUrl: image });
    expect(res.status).toBe(503);
    expect(generateText).toHaveBeenCalledTimes(3);
  });

  it('does not try another model for other failures', async () => {
    generateText.mockRejectedValue(Object.assign(new Error('bad request'), { statusCode: 400 }));
    const res = await post({ imageDataUrl: image });
    expect(res.status).toBe(500);
    expect(generateText).toHaveBeenCalledTimes(1);
  });

  it.each(['DE', 'NO', 'CH', 'GB'])('sends nothing to Google for a visitor in %s', async (country) => {
    const res = await post({ imageDataUrl: image }, 'POST', { 'x-vercel-ip-country': country });
    expect(res.status).toBe(451);
    const { error } = res.body as { error: string };
    expect(friendlyError(res.status, error)).toBe(error);
    expect(generateText).not.toHaveBeenCalled();
  });

  it('still makes components for a visitor in the US', async () => {
    const res = await post({ imageDataUrl: image }, 'POST', { 'x-vercel-ip-country': 'US' });
    expect(res.status).toBe(200);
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

  it('reports a failed generation without the provider message', async () => {
    generateText.mockRejectedValue(
      Object.assign(new Error('secret project abc'), { name: 'AI_APICallError', statusCode: 429 }),
    );
    await post({ imageDataUrl: image });
    expect(sentry.captureException).toHaveBeenCalledOnce();
    const reported = sentry.captureException.mock.calls[0][0] as Error;
    expect(reported.message).toBe('Generation failed: AI_APICallError 429');
    expect(`${reported.stack}${String(reported.cause)}`).not.toContain('abc');
    expect(sentry.flush).toHaveBeenCalledOnce();
  });

  it('reports the provider status when every retry failed', async () => {
    generateText.mockRejectedValue(
      Object.assign(new Error('Failed after 3 attempts. secret project abc'), {
        name: 'AI_RetryError',
        lastError: { statusCode: 429 },
      }),
    );
    await post({ imageDataUrl: image });
    const reported = sentry.captureException.mock.calls[0][0] as Error;
    expect(reported.message).toBe('Generation failed: AI_RetryError 429');
    expect(`${reported.stack}${String(reported.cause)}`).not.toContain('abc');
  });

  it('does not report a bad upload', async () => {
    await post({ imageDataUrl: `data:image/svg+xml;base64,${btoa('<svg/>')}` });
    expect(sentry.captureException).not.toHaveBeenCalled();
  });
});
