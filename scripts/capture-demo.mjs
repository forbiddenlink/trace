/**
 * Records docs/demo.gif from a saved example, so it needs no Gemini key.
 *
 * Usage: node scripts/capture-demo.mjs   (needs ffmpeg on the PATH)
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';

const SIZE = { width: 1280, height: 800 };
const dir = mkdtempSync(join(tmpdir(), 'trace-demo-'));
const server = await createServer({ server: { port: 5176, strictPort: true }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch();

try {
  const context = await browser.newContext({
    viewport: SIZE,
    recordVideo: { dir, size: SIZE },
  });
  const page = await context.newPage();
  const started = Date.now();
  await page.goto('http://localhost:5176/');
  await page.getByRole('button', { name: 'Try a live sample' }).waitFor();
  await page.waitForTimeout(800);
  const from = (Date.now() - started) / 1000;
  await page.waitForTimeout(2500);
  await page.getByRole('button', { name: 'See every difference' }).click();
  await page.getByRole('heading', { level: 1, name: /elements match$/ }).waitFor();
  await page.waitForTimeout(1200);
  for (const part of [/^Welcome back heading/, /^Forgot password link/, /^Sign up link/]) {
    await page.getByTestId('trace-target').and(page.getByLabel(part)).hover();
    await page.waitForTimeout(1400);
  }
  await page.getByRole('button', { name: 'Overlay' }).click();
  await page.waitForTimeout(2200);
  await context.close();

  const filter =
    'fps=10,scale=960:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=96[p];[b][p]paletteuse=dither=none';
  const video = await page.video().path();
  execFileSync(
    'ffmpeg',
    ['-y', '-loglevel', 'error', '-ss', String(from), '-i', video, '-vf', filter, 'docs/demo.gif'],
    { stdio: 'inherit' },
  );
  console.log('Wrote docs/demo.gif');
} finally {
  await browser.close();
  await server.close();
  rmSync(dir, { recursive: true, force: true });
}
