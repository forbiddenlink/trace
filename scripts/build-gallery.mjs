/**
 * Offline build script for the Screenshot Studio example gallery.
 *
 * For each mockup HTML in scripts/gallery-mockups/:
 *   1. Renders it in headless Chromium and screenshots the #shot element to
 *      public/examples/<id>.png (~800px wide).
 *   2. Runs the REAL generation pipeline (generateFromScreenshot) once against
 *      that screenshot, capturing the full GenResult.
 *
 * Results go to src/data/gallery.json, failed generations to src/data/gallery-failures.json.
 *
 *   pnpm gallery              build the examples that have no result yet
 *   pnpm gallery <id> [<id>]  build these again
 *
 * Requires GOOGLE_GENERATIVE_AI_API_KEY (loaded from .env.local). The key is
 * never printed.
 *
 * This is a one-shot author-time tool. Its output (PNGs + gallery.json) is the
 * committed artifact; the app never calls Gemini for the gallery at runtime.
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { chromium } from '@playwright/test';
import { loadEnv } from 'vite';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, '..');

// Surface server-only secrets (no VITE_ prefix) into process.env so the core can
// read the API key. Mirrors vite.config.ts's dev-api plugin.
const env = loadEnv('development', root, '');
for (const key of ['GOOGLE_GENERATIVE_AI_API_KEY', 'GEMINI_MODEL']) {
  if (env[key] && !process.env[key]) process.env[key] = env[key];
}

const MOCKUPS = [
  { id: 'pricing-card', title: 'Pricing card', file: 'pricing-card.html' },
  { id: 'login-form', title: 'Login form', file: 'login-form.html' },
  { id: 'dashboard-stats', title: 'Dashboard stat cards', file: 'dashboard-stats.html' },
  { id: 'nav-sidebar', title: 'Navigation sidebar', file: 'nav-sidebar.html' },
  { id: 'orders-table', title: 'Orders table', file: 'orders-table.html' },
  { id: 'chat-dark', title: 'Dark chat', file: 'chat-dark.html' },
  { id: 'product-page', title: 'Product page', file: 'product-page.html' },
  { id: 'settings-form', title: 'Notification settings', file: 'settings-form.html' },
  { id: 'month-calendar', title: 'Month calendar', file: 'month-calendar.html' },
  { id: 'landing-hero', title: 'Landing page', file: 'landing-hero.html' },
  { id: 'kanban-board', title: 'Task board', file: 'kanban-board.html' },
  { id: 'checkout-error', title: 'Payment form with an error', file: 'checkout-error.html' },
];

const RESULTS = resolve(root, 'src/data/gallery.json');
const FAILURES = resolve(root, 'src/data/gallery-failures.json');
const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'));
const writeJson = (path, data) => writeFileSync(path, `${JSON.stringify(data, null, 2)}\n`);

const outDir = resolve(root, 'public/examples');
mkdirSync(outDir, { recursive: true });

async function shoot(browser, mockup) {
  const page = await browser.newPage({ deviceScaleFactor: 2 });
  const htmlPath = resolve(__dirname, 'gallery-mockups', mockup.file);
  await page.goto(`file://${htmlPath}`);
  // Give the Tailwind CDN a moment to apply utility classes.
  await page.waitForTimeout(800);
  const el = await page.locator('#shot');
  const pngPath = resolve(outDir, `${mockup.id}.png`);
  await el.screenshot({ path: pngPath });
  await page.close();
  return pngPath;
}

async function main() {
  if (!process.env.GOOGLE_GENERATIVE_AI_API_KEY) {
    console.error('Missing GOOGLE_GENERATIVE_AI_API_KEY (set in .env.local). Cannot build gallery.');
    process.exit(1);
  }

  // Vite is the only thing that can load the TS core with JSON-import assertions,
  // so spin up a throwaway dev server in middleware mode and use ssrLoadModule.
  const { createServer } = await import('vite');
  const vite = await createServer({ root, server: { middlewareMode: true }, appType: 'custom' });
  const mod = await vite.ssrLoadModule('/api/generate.ts');
  const generateFromScreenshot = mod.generateFromScreenshot;

  const asked = process.argv.slice(2);
  const unknown = asked.filter((id) => !MOCKUPS.some((m) => m.id === id));
  if (unknown.length) throw new Error(`No such example: ${unknown.join(', ')}`);

  const entries = new Map(readJson(RESULTS).map((e) => [e.id, e]));
  const failures = new Map(readJson(FAILURES).map((f) => [f.id, f]));
  const todo = MOCKUPS.filter((m) => (asked.length ? asked.includes(m.id) : !entries.has(m.id)));
  const browser = await chromium.launch();
  let failed = 0;

  for (const mockup of todo) {
    const { id, title } = mockup;
    process.stdout.write(`${id}: `);
    const pngPath = await shoot(browser, mockup);
    const dataUrl = `data:image/png;base64,${readFileSync(pngPath).toString('base64')}`;
    try {
      const result = await generateFromScreenshot(dataUrl);
      entries.set(id, { id, title, thumbnail: `/examples/${id}.png`, result });
      failures.delete(id);
      console.log(`done, ${result.detections.length} detections, ${result.repairs} repairs`);
    } catch (err) {
      failed += 1;
      // A failure is a result too. It is shown on the landing page, not dropped.
      if (!entries.has(id)) failures.set(id, { id, title });
      console.log(`failed: ${err instanceof Error ? err.message : err}`);
    }
    // Save as we go, so a later failure never costs a result that was paid for.
    const inOrder = (map) => MOCKUPS.filter((m) => map.has(m.id)).map((m) => map.get(m.id));
    writeJson(RESULTS, inOrder(entries));
    writeJson(FAILURES, inOrder(failures));
  }

  await browser.close();
  await vite.close();
  console.log(`\n${todo.length - failed} built, ${failed} failed. Next: pnpm measure`);
  // Billing or quota errors fail every example. That says nothing about quality.
  if (failed && failed === todo.length) {
    console.error('Every example failed. Fix the cause and undo gallery-failures.json before you commit.');
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
