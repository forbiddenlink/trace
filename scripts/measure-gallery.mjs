/**
 * Measures how closely each cached example matches its screenshot, in the real app.
 *
 *   pnpm measure          write src/data/gallery-match.json and public/examples/*-result.png
 *   pnpm measure --check  compare with the saved numbers, exit 1 if any example got worse
 *
 * Needs no Gemini key: it opens the cached results. Run it after `pnpm gallery`, after
 * changing how the match is measured, or after changing what the sandbox loads.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';

const CHECK = process.argv.includes('--check');
const DATA = 'src/data/gallery-match.json';
/** Fonts render a little differently on each system, so small drops are not failures. */
const SCORE_SLACK = 5;
const MATCH_SLACK = 1;

const examples = JSON.parse(readFileSync('src/data/gallery.json', 'utf8'));
const server = await createServer({ server: { port: 5175, strictPort: true }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch();

async function measure({ id, title }) {
  const page = await browser.newPage({
    viewport: { width: 1600, height: 1600 },
    deviceScaleFactor: 2,
    reducedMotion: 'reduce',
  });
  await page.route('**/api/generate', (route) => route.abort());
  await page.goto('http://localhost:5175/');
  await page.getByRole('button', { name: new RegExp(`${title} example`, 'i') }).click();
  const headline = page.getByRole('heading', { level: 1, name: /^\d+ of \d+ elements match$/ });
  const measured = await headline.waitFor({ timeout: 60_000 }).then(
    () => true,
    () => false,
  );
  if (!measured) {
    await page.close();
    return null;
  }
  const [matched, total] = (await headline.innerText()).match(/\d+/g).map(Number);
  const score = Number((await page.getByText(/^Pixel score/).innerText()).match(/\d+/)[0]);
  const differences = (
    await page
      .getByTestId('trace-target')
      .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('aria-label')))
  )
    .map((label) => {
      const at = label.lastIndexOf(': ');
      return { label: label.slice(0, at), verdict: label.slice(at + 2) };
    })
    .filter((part) => part.verdict !== 'matches' && !part.verdict.startsWith('a container'));

  await page.getByRole('button', { name: 'Overlay' }).click();
  const overlay = page.getByTestId('trace-overlay');
  const source = await overlay.locator('img').evaluate((img) => ({
    x: parseFloat(img.style.left),
    y: parseFloat(img.style.top),
    w: parseFloat(img.style.width),
    h: parseFloat(img.style.height),
  }));
  const frame = page.locator('iframe').first();
  const size = await frame.evaluate((el) => ({ w: el.offsetWidth, h: el.offsetHeight }));
  if (!CHECK) {
    await overlay.evaluate((el) => (el.style.display = 'none'));
    await frame.screenshot({ path: `public/examples/${id}-result.png` });
  }
  await page.close();
  return [id, { matched, total, score, size, source, differences }];
}

let failed = false;
try {
  const now = Object.fromEntries((await Promise.all(examples.map(measure))).filter(Boolean));
  for (const [id, m] of Object.entries(now)) {
    console.log(`${id}: ${m.matched} of ${m.total} elements match, pixel score ${m.score}`);
  }
  for (const { id } of examples) {
    if (!now[id]) console.error(`${id}: could not be measured`);
  }
  if (CHECK) {
    const saved = JSON.parse(readFileSync(DATA, 'utf8'));
    for (const id of Object.keys(saved)) if (!now[id]) failed = true;
    for (const [id, m] of Object.entries(now)) {
      const was = saved[id];
      if (!was || m.total !== was.total) {
        failed = true;
        console.error(`${id}: ${m.total} elements measured, ${was?.total ?? 'none'} saved. Run pnpm measure.`);
      } else if (m.matched < was.matched - MATCH_SLACK || m.score < was.score - SCORE_SLACK) {
        failed = true;
        console.error(`${id}: got worse. It was ${was.matched} matching with score ${was.score}.`);
      }
    }
  } else {
    writeFileSync(DATA, `${JSON.stringify(now, null, 2)}\n`);
  }
} finally {
  await browser.close();
  await server.close();
}
process.exit(failed ? 1 : 0);
