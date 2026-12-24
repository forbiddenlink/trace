import { test, expect, type Page } from '@playwright/test';

/**
 * E2E coverage for the current Trace app.
 *
 * Trace is a single-surface app: the Screenshot Studio is the whole product.
 * These tests run on the documented zero-cred path: the gallery loads cached
 * results with NO call to /api/generate, so nothing here needs a live Gemini key.
 */

/** Fail the test if anything hits the generation API (proves the gallery is cached). */
async function failOnGenerateCall(page: Page) {
  await page.route('**/api/generate', () => {
    throw new Error('Unexpected network call to /api/generate on the zero-cred path');
  });
}

async function loadPricingCardExample(page: Page) {
  await failOnGenerateCall(page);
  await page.goto('/');
  await expect(
    page.getByRole('heading', { name: /Trace any screenshot into live React\./i })
  ).toBeVisible();
  await page.getByRole('button', { name: /Pricing card example/i }).click();
  await expect(page.getByText(/what the ai sees/i)).toBeVisible();
}

test.describe('Trace - Studio empty state', () => {
  test('opens on the Studio empty state', async ({ page }) => {
    await page.goto('/');

    // Heading + tagline of the empty state.
    await expect(
      page.getByRole('heading', { name: /Trace any screenshot into live React\./i })
    ).toBeVisible();
    await expect(page.getByText('Drop a screenshot here')).toBeVisible();

    // Upload affordance.
    await expect(page.getByRole('button', { name: 'Choose file' })).toBeVisible();
  });

  test('exposes a skip-to-studio link as the first focusable element', async ({ page }) => {
    await page.goto('/');
    const skip = page.getByRole('link', { name: /skip to studio/i });
    await skip.focus();
    await expect(skip).toBeFocused();
    await expect(page.locator('main#studio')).toBeVisible();
  });
});

test.describe('Trace - example gallery (zero-cred path)', () => {
  test('clicking a gallery example loads a cached result with no /api/generate call', async ({
    page,
  }) => {
    await page.goto('/');

    // The gallery lives in the Studio empty state.
    await expect(page.getByText('Traced, ready to inspect')).toBeVisible();

    // Load the first cached example (a real generation result captured at build time).
    await failOnGenerateCall(page);
    await page.getByRole('button', { name: /Pricing card example/i }).click();

    // The result view replaces the empty state: detection panel + live preview appear.
    await expect(page.getByText(/what the ai sees/i)).toBeVisible();
    // The detection panel lists the grounded catalog components once a result is loaded.
    await expect(page.getByText('catalog', { exact: true })).toBeVisible();

    // The Sandpack preview toolbar (Copy code) only exists once code is rendered.
    await expect(page.getByRole('button', { name: 'Copy code' })).toBeVisible();

    // Empty state is gone.
    await expect(page.getByText('Drop a screenshot here')).toHaveCount(0);
  });

  test('gallery example renders bounding boxes, trace lines, and the accessibility panel', async ({
    page,
  }) => {
    await loadPricingCardExample(page);

    const boxes = page.locator('[data-testid="trace-bounding-box"]');
    await expect(boxes.first()).toBeVisible();
    expect(await boxes.count()).toBeGreaterThan(0);

    const traceLines = page.locator('[data-testid="trace-lines"]');
    await expect(traceLines).toBeAttached();
    await expect(traceLines.locator('path').first()).toBeAttached();

    await expect(page.locator('[data-testid="a11y-panel"]')).toBeVisible();
  });
});

test.describe('Trace - dark mode (editor theme) persists', () => {
  test('toggling the editor theme persists across reload', async ({ page }) => {
    await loadPricingCardExample(page);

    const toggle = page.getByRole('button', { name: /editor/i });
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');

    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');

    // The choice is persisted to localStorage under a known key.
    await expect
      .poll(() => page.evaluate(() => window.localStorage.getItem('trace-studio-theme')))
      .toBe('dark');

    // The open component is restored too, so there is nothing to reopen.
    await page.reload();
    await expect(page.getByRole('button', { name: /editor/i })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });
});

test.describe('Trace - work is not lost', () => {
  const preview = (page: Page) => page.frameLocator('iframe.sp-preview-iframe');

  test('an example opens at the top of the page with its heading focused', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: /Pricing card example/i }).click();
    const heading = page.getByRole('heading', { level: 1, name: 'Your component' });
    await expect(heading).toBeInViewport();
    await expect(heading).toBeFocused();
  });

  test('copy uses hand edits, and they survive a refresh', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await loadPricingCardExample(page);
    await page.getByRole('button', { name: 'Code', exact: true }).click();
    const editor = page.locator('.cm-content');
    await editor.click();
    await page.keyboard.press('ControlOrMeta+Home');
    await page.keyboard.type('// my edit');
    await page.keyboard.press('Enter');
    await page.getByRole('button', { name: 'Copy code' }).click();
    await expect
      .poll(() => page.evaluate(() => navigator.clipboard.readText()))
      .toMatch(/^\/\/ my edit/);
    // Saving is debounced.
    await expect
      .poll(() => page.evaluate(() => window.sessionStorage.getItem('trace-current') ?? ''))
      .toContain('my edit');
    await page.reload();
    await page.getByRole('button', { name: 'Code', exact: true }).click();
    await expect(editor).toContainText('// my edit');
  });

  test('a component that crashes gets no accessibility score', async ({ page }) => {
    await page.addInitScript(() => {
      window.sessionStorage.setItem(
        'trace-current',
        JSON.stringify({
          imageUrl: '/examples/pricing-card.png',
          code: "export default function App() { throw new Error('boom'); }",
          result: { detections: [], jsx: 'x', componentsUsed: [], notes: '' },
        }),
      );
    });
    await page.goto('/');
    await expect(page.getByTestId('a11y-panel')).toContainText('did not render', {
      timeout: 25_000,
    });
  });

  test('a clean component is not marked down for the preview page around it', async ({ page }) => {
    await loadPricingCardExample(page);
    await expect(preview(page).locator('#root > *').first()).toBeVisible({ timeout: 25_000 });
    await expect(page.getByTestId('a11y-panel')).toContainText('axe-core', { timeout: 25_000 });
    await expect(page.getByTestId('a11y-panel')).not.toContainText('region');
    const score = page.getByLabel(/Accessibility score \d+ out of 100/);
    console.log(await score.getAttribute('aria-label'));
    await expect(score).toHaveAttribute('aria-label', 'Accessibility score 100 out of 100');
  });
});
