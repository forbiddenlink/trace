# Trace

**Paste a screenshot. Get a real, runnable React component.**

![Trace comparing a login screenshot with the component made from it, element by element](docs/demo.gif)

Live demo: **https://trace-seven-ashen.vercel.app**

## What it does

Trace turns a UI screenshot into a self-contained React + TypeScript component you can run, edit, and ship. Paste from your clipboard, drop a PNG, upload a file, or click a cached example that needs no key. Google Gemini recreates the layout as a real component, using a built-in set of shadcn-style patterns, and renders it live in an editable sandbox so you can see the result and tweak it on the spot. It then measures how closely the result matches your screenshot, element by element.

## Why it's different

1. **A fixed set of patterns.** The prompt carries a small catalog of shadcn-style components and variants, and the model is told to build from those. The output is one self-contained file: it does not import your design system.
2. **A measured match.** Trace renders the component, compares it with your screenshot, and tells you how many elements match. This is a pixel comparison, not the model's opinion of its own work.
3. **Every part is linked.** Point at an element in the screenshot to see the element it became, how far off it is ("14 px too low"), and its line of code. Fix one difference or all of them with a click, and go back to any earlier version.
4. **Live, editable preview.** The component renders in a Sandpack sandbox (Tailwind via CDN) you can edit in place, not a static screenshot of code.
5. **Self-repair loop.** Generated code is compile-checked and auto-fixed by re-prompting on failure. Runtime errors in the preview get a one-click "Ask Trace to fix it" that re-prompts with the error.
6. **Accessibility score, then fix.** axe-core runs against the rendered component for a 0-100 score plus a violations list, with a one-click "Fix accessibility" that re-prompts Gemini to resolve them.
7. **Refine in plain language, or draw on it.** Refine the current component with a text prompt, or scribble notes directly on the screenshot in vermilion and Trace treats the marks as instructions, not as UI to recreate.

A draftsman plotter loading sequence narrates the wait (detecting, matching, drafting, checking accessibility), and the whole app wears a deliberate precision-drafting look: vellum, graphite, and vermilion, reticle frames, dimension annotations, Space Grotesk and Public Sans.

## How it works

```
Screenshot (paste / drop / upload / cached example)
        |
        v
Gemini generation  (component catalog in prompt)
        |
        v
Sandpack live render  (editable React + TS, Tailwind via CDN)
        |
        +--> pixel comparison with the screenshot -> elements that match, and what differs
        |
        +--> axe-core accessibility score -> one-click "Fix accessibility"
        |
        +--> compile check -> self-repair (auto re-prompt on failure)
        |
        +--> refine by prompt / draw-to-instruct / fix the differences
```

## Tech stack

| Layer | Technology |
|-------|------------|
| Framework | Vite, React 19, TypeScript (strict) |
| Styling | Tailwind CSS (precision-drafting theme: vellum, graphite, vermilion) |
| AI | `@ai-sdk/google` + `ai` v7, model `gemini-3.6-flash`, then `gemini-3.5-flash-lite` and `gemini-4-hydrogen` when it is busy or slow |
| Sandbox | `@codesandbox/sandpack-react` (Tailwind via CDN) |
| Accessibility | `axe-core` (loaded from CDN) |
| Validation | `zod` |
| API | Serverless `api/generate.ts` (Vercel function) + a Vite dev middleware so `/api/generate` works under `pnpm dev` |

## Getting started

```bash
git clone https://github.com/forbiddenlink/trace.git
cd trace
pnpm install
```

Set your Gemini key in `.env`:

```bash
GOOGLE_GENERATIVE_AI_API_KEY=your-key-here
```

The live site uses a free-tier key. On that tier Google may use what people upload to improve its products, and its [terms](https://ai.google.dev/gemini-api/terms) do not allow serving visitors in the EEA, Switzerland or the UK, so `api/generate.ts` refuses new components there.

This is the only required key. The component catalog is part of the prompt, so there is no search service to configure.

```bash
pnpm dev
```

Open http://localhost:5173.

### Optional configuration

All optional; the names below are read in `api/generate.ts`, `src/sentry.ts`, and the app:

- `GEMINI_MODEL`: use only this model (default `gemini-3.6-flash`, then `gemini-3.5-flash-lite` and `gemini-4-hydrogen` when it is busy or slow)
- `RATE_LIMIT_MAX`, `RATE_LIMIT_WINDOW_MS`, `IP_HOURLY_RATE_LIMIT_MAX`, `GLOBAL_RATE_LIMIT_MAX`: request limits per visitor per minute (10), per visitor per hour (40), and for everyone per hour (300)
- `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`: make the rate limits durable across serverless instances
- `TRACE_DISABLED`: kill switch for generation
- `VITE_SENTRY_DSN`: error reporting

`.env.example` lists the template.

### Scripts

```bash
pnpm dev            # Vite dev server with /api/generate middleware
pnpm build          # tsc -b && vite build
pnpm preview        # preview the production build
pnpm test           # vitest
pnpm test:e2e       # playwright
pnpm lint           # eslint
pnpm biome:check    # biome lint and format check
pnpm gallery        # rebuild the cached example gallery
pnpm measure        # measure each example against its screenshot, no key needed
```

### Project structure

```text
api/          # Vercel serverless function: generate.ts
src/          # React app (components, lib, data, services)
data/         # component catalog and accessibility index data
e2e/          # Playwright specs
scripts/      # gallery, OG image, demo capture, accessibility self-audit
docs/         # demo.gif and audit reports
```

## Try it with no key

Trace ships with an example gallery of preloaded UIs with cached generation results. Click any thumbnail on the empty state to load a full result (measured match, live preview, accessibility score) with no API key and no network call. It is the fastest way to see what Trace does.

## Accessibility

Every rendered component is scored with axe-core (0-100) and its violations are listed inline. "Fix accessibility" re-prompts Gemini to resolve the reported issues. The automated check catches roughly half of WCAG issues, so treat the score as a directional signal rather than a certification. The app's own UI ships a skip-to-studio link, labeled landmarks, keyboard navigation, and visible focus styles, and passes an axe-core audit clean.

## Background

Trace began as a component-search chatbot (ComponentCompass) for the Algolia Agent Studio Challenge in February 2026, was shelved, then revived and reframed around the screenshot-to-component idea for the DEV.to GitHub Finish-Up-A-Thon and renamed to Trace. The Algolia dependency was dropped along the way; in-prompt grounding is simpler and credential-free. Read the story: https://dev.to/liztacular/my-ai-tool-generated-garbage-jsx-so-i-grounded-it-in-shadcnui-and-finally-shipped-it-1i1n

## License

MIT - Liz Stein, 2026. See [LICENSE](LICENSE).
