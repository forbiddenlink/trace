import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CodeEditorRef } from '@codesandbox/sandpack-react';
import { cn } from '../lib/utils';
import { blobToDataUrl, canvasToBlob, prepareImage } from '../services/vision';
import { clearTrace, loadTrace, saveTrace } from '../lib/saved-trace';
import { GALLERY_EXAMPLES } from '../data/gallery';
import { Landing } from './Landing';
import { MEASURE_RUNNER_SOURCE, stripTraceIds, traceLine } from '../lib/preview/measure';
import { candidateSizes, countMatches, type Box } from '../lib/match';
import type { MatchState } from './workspace/useMatch';
import { fixRequest, tracedParts, verdict, type TracedPart } from './workspace/parts';
import { addVersion, keepEdits, type History, type Version } from './workspace/versions';
import { LinkLine, OverlayImage, SourceTargets } from './workspace/Stage';
import { useWidth } from './workspace/useWidth';
import { DifferencesPanel, RefinePanel } from './workspace/panels';
import {
  A11Y_ENTRY_SOURCE,
  A11Y_RUNNER_SOURCE,
  formatA11yViolations,
  type A11yViolation,
} from '../lib/preview/a11y';
import { friendlyError } from './ScreenshotStudio.logic';

/** Most of the app's code, and the first screen does not need it. */
const loadSandbox = () => import('./workspace/Sandbox');
const Sandbox = lazy(() => loadSandbox().then((m) => ({ default: m.Sandbox })));

const SECONDARY =
  'min-h-10 rounded border border-line-strong px-4 text-sm font-semibold text-ink hover:bg-ink/5 focus:outline-none focus:ring-2 focus:ring-compass/40';

const MEASURING: MatchState = { phase: 'measuring', last: null };
const WHOLE_SCREENSHOT: Box = [0, 0, 1000, 1000];

interface Detection {
  label: string;
  componentName: string;
  variant?: string;
  /** [ymin, xmin, ymax, xmax] normalized 0-1000 (y first). Absent on older cached results. */
  box?: number[];
}

interface GenResult {
  detections: Detection[];
  jsx: string;
  componentsUsed: string[];
  notes: string;
  repairs?: number;
}

type Status = 'idle' | 'loading' | 'ready' | 'error';

/**
 * Progressive-enhancement wrapper: runs a state update inside a View Transition
 * (a smooth cross-fade of the source → output swap) where the browser supports
 * it, and falls back to a plain synchronous update otherwise. Reduced-motion is
 * honored by the UA; the transition is purely cosmetic.
 */
function withViewTransition(update: () => void): void {
  const doc = document as Document & {
    startViewTransition?: (cb: () => void) => {
      ready?: Promise<unknown>;
      finished?: Promise<unknown>;
      updateCallbackDone?: Promise<unknown>;
    };
  };
  // A hidden tab aborts the transition with InvalidStateError, so skip it.
  if (typeof doc.startViewTransition === 'function' && document.visibilityState === 'visible') {
    const transition = doc.startViewTransition(update);
    // Aborted transitions reject these promises; the cosmetic fade is not worth an unhandled rejection.
    const noop = (): void => {};
    transition?.ready?.catch(noop);
    transition?.finished?.catch(noop);
    // Unlike ready/finished, this rejects when update() itself throws, so surface it.
    transition?.updateCallbackDone?.catch((error: unknown) => console.error(error));
  } else {
    update();
  }
}

/** A tiny inline placeholder so the empty state's "try a sample" is self-contained. */
const SAMPLE_DATA_URL =
  'data:image/svg+xml;base64,' +
  btoa(
    `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400">
      <rect width="640" height="400" fill="#D9E9F3"/>
      <rect x="40" y="40" width="560" height="120" rx="4" fill="#EAF3F9" stroke="#0C1F30" stroke-opacity="0.12"/>
      <text x="64" y="84" font-family="sans-serif" font-size="22" fill="#0C1F30">Welcome back</text>
      <text x="64" y="116" font-family="sans-serif" font-size="14" fill="#0C1F30" opacity="0.7">Sign in to continue</text>
      <rect x="40" y="190" width="560" height="44" rx="3" fill="#fff" stroke="#0C1F30" stroke-opacity="0.22"/>
      <text x="56" y="218" font-family="sans-serif" font-size="13" fill="#0C1F30" opacity="0.55">Email</text>
      <rect x="40" y="250" width="560" height="44" rx="3" fill="#fff" stroke="#0C1F30" stroke-opacity="0.22"/>
      <text x="56" y="278" font-family="sans-serif" font-size="13" fill="#0C1F30" opacity="0.55">Password</text>
      <rect x="40" y="320" width="180" height="44" rx="3" fill="#0A6B8C"/>
      <text x="92" y="348" font-family="sans-serif" font-size="14" fill="#fff">Sign in</text>
      <rect x="236" y="320" width="140" height="44" rx="3" fill="#fff" stroke="#0A6B8C"/>
      <text x="272" y="348" font-family="sans-serif" font-size="14" fill="#0A6B8C">Cancel</text>
    </svg>`,
  );

/** Fetch an image URL (e.g. a gallery example PNG) and convert it to a base64 data URL. */
async function fetchImageAsDataUrl(url: string): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Could not load example image (${res.status})`);
  return await blobToDataUrl(await res.blob());
}

/**
 * Rasterize an SVG data URL to a PNG data URL via an offscreen canvas. The live
 * sample is authored as an SVG (self-contained, no asset to ship), but the
 * generation API only accepts raster types (PNG/JPEG/WebP/GIF) — so "Try a live
 * sample" must hand it a PNG. Returns a `data:image/png` URL the pipeline accepts.
 */
async function svgDataUrlToPng(svgDataUrl: string, width: number, height: number): Promise<string> {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('Could not render the sample image.'));
    img.src = svgDataUrl;
  });
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not render the sample image.');
  // Flat parchment ground so any transparent SVG regions become opaque pixels.
  ctx.fillStyle = '#D9E9F3';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);
  return canvas.toDataURL('image/png');
}

/** Persisted Sandpack/editor theme choice. */
const THEME_STORAGE_KEY = 'trace-studio-theme';

function useStudioTheme(): [boolean, () => void] {
  const [dark, setDark] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.localStorage.getItem(THEME_STORAGE_KEY) === 'dark';
  });
  // Persist as a post-commit side effect keyed on the committed value. Writing inside
  // the setDark updater is unsafe: StrictMode double-invokes updaters, so a single
  // toggle wrote twice (the second pass reading the already-flipped `prev`) and left
  // localStorage on the wrong value even though the visible state was correct.
  useEffect(() => {
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, dark ? 'dark' : 'light');
    } catch {
      // localStorage may be unavailable (private mode); fail silently.
    }
  }, [dark]);
  const toggle = useCallback(() => setDark((prev) => !prev), []);
  return [dark, toggle];
}

/** Saves the component as a file. */
function downloadCode(code: string): void {
  const url = URL.createObjectURL(new Blob([code], { type: 'text/plain' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'App.tsx';
  link.click();
  URL.revokeObjectURL(url);
}

/** Copy the generated code to the clipboard with a transient confirmation. */
function CopyCodeButton({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  const onCopy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }, [code]);
  return (
    <button
      type="button"
      onClick={() => void onCopy()}
      className={SECONDARY}
      aria-live="polite"
    >
      {copied ? 'Copied!' : 'Copy code'}
    </button>
  );
}

/** The four narrated stages of a generation, in order. */
const PLOTTER_STEPS = [
  { key: 'detecting', label: 'DETECTING', until: 0.15 },
  { key: 'grounding', label: 'MATCHING', until: 0.3 },
  { key: 'drafting', label: 'DRAFTING', until: 0.75 },
  { key: 'a11y', label: 'CHECKING A11Y', until: 1 },
] as const;

/**
 * The "plotter" generation panel shown while a trace is in flight. The backend
 * call is a single async request (not streamed), so the four stages advance on
 * TIMED ESTIMATES — honest about being estimated, never a fake percentage. The
 * ACTIVE step shows a 1px vermilion pen sweeping left → right across a hairline
 * track (a pen plotter laying ink); completed steps show a filled vermilion tick.
 * When the result arrives the parent unmounts this (status flips to 'ready').
 */
function PlotterSequence({ onCancel }: { onCancel: () => void }) {
  const [activeIdx, setActiveIdx] = useState(0);

  useEffect(() => {
    // Estimated cadence over ~38s: detect ~15%, ground ~30%, draft ~75%, then
    // settle on the a11y stage until the real result snaps us out.
    const EST_TOTAL_MS = 38000;
    const timers = PLOTTER_STEPS.slice(0, -1).map((step, i) =>
      window.setTimeout(() => setActiveIdx(i + 1), step.until * EST_TOTAL_MS),
    );
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, []);

  return (
    <div
      className="px-5 py-6"
      role="status"
      aria-live="polite"
      aria-label={`Tracing screenshot, step ${activeIdx + 1} of ${PLOTTER_STEPS.length}: ${PLOTTER_STEPS[activeIdx].label}`}
    >
      <div className="flex items-baseline justify-between mb-4">
        <span className="annotate text-ocean">plotter · tracing</span>
        <span className="annotate text-muted normal-case tracking-normal">estimated</span>
      </div>
      <ol className="flex flex-col gap-3.5">
        {PLOTTER_STEPS.map((step, i) => {
          const done = i < activeIdx;
          const active = i === activeIdx;
          return (
            <li key={step.key} className="flex items-center gap-3">
              {/* Status glyph: filled vermilion tick when done, hollow when pending. */}
              <span className="flex-shrink-0 w-3.5 h-3.5 grid place-items-center">
                {done ? (
                  <svg viewBox="0 0 14 14" className="w-3.5 h-3.5 text-compass" aria-hidden="true">
                    <path
                      d="M3 7.5l2.5 2.5L11 4"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.75"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                ) : (
                  <span
                    className={cn(
                      'w-1.5 h-1.5 rounded-full',
                      active ? 'bg-compass' : 'bg-line-default',
                    )}
                  />
                )}
              </span>
              <span
                className={cn(
                  'annotate w-32 flex-shrink-0',
                  done ? 'text-graphite' : active ? 'text-ink' : 'text-muted/60',
                )}
              >
                {step.label}
              </span>
              {/* Hairline track. The active step animates a vermilion pen across it,
                  trailing ink fill. Done steps show a fully-inked track. */}
              <span className="relative flex-1 h-px bg-line-default overflow-visible">
                {done && <span className="absolute inset-0 bg-compass/40" />}
                {active && (
                  <>
                    <span className="plotter-ink absolute inset-0 bg-compass/30" />
                    <span className="plotter-head absolute -top-1.5 left-0 w-px h-[calc(100%+0.75rem)] bg-compass" />
                  </>
                )}
              </span>
            </li>
          );
        })}
      </ol>
      <button
        type="button"
        onClick={onCancel}
        className="mt-6 rounded border-hair border-line-strong px-3 py-1.5 text-xs font-display font-semibold text-ink hover:bg-ink/5 focus:outline-none focus:ring-2 focus:ring-compass/40"
      >
        Cancel
      </button>
    </div>
  );
}

/**
 * CAD-style crosshair + live coordinate readout for the drafting frames. `pos` is
 * the cursor offset (display px) within the relative parent; null hides it. The
 * host frame sets `cursor: none` while hovering so this hairline reticle stands in
 * for the pointer, reinforcing the "drafting instrument" read. Decorative +
 * non-interactive (pointer-events-none) so it never blocks drawing or dragging.
 */
function DraftingCrosshair({
  pos,
  label,
}: {
  pos: { x: number; y: number } | null;
  label?: string;
}) {
  if (!pos) return null;
  return (
    <div
      className="pointer-events-none absolute inset-0 z-20 overflow-hidden"
      aria-hidden="true"
    >
      <span className="absolute inset-y-0 w-px bg-compass/60" style={{ left: pos.x }} />
      <span className="absolute inset-x-0 h-px bg-compass/60" style={{ top: pos.y }} />
      <span
        className="absolute h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-compass"
        style={{ left: pos.x, top: pos.y }}
      />
      <span
        className="absolute translate-x-2 translate-y-2 whitespace-nowrap bg-compass px-1 py-0.5 font-mono text-xs leading-none tabular-nums text-white"
        style={{ left: pos.x, top: pos.y }}
      >
        {label ?? `${Math.round(pos.x)}, ${Math.round(pos.y)}`}
      </span>
    </div>
  );
}

/** Turn whatever `generate` caught into something worth showing. */
function requestErrorMessage(err: unknown): string {
  // fetch rejects with a TypeError when the network is down.
  if (err instanceof TypeError) return 'Could not reach Trace. Check your connection and try again.';
  if (err instanceof Error && err.message) return err.message;
  return 'Something went wrong while tracing this screenshot. Please try again.';
}

/** The drawing ink. The prompt tells the model that red marks are instructions, so it must be red. */
const ANNOTATION_INK = '#E8412C';

export function ScreenshotStudio() {
  // Work from before a refresh, if this tab has any.
  const [saved] = useState(() => loadTrace<GenResult, Version<GenResult>>());
  const [status, setStatus] = useState<Status>(saved ? 'ready' : 'idle');
  const [error, setError] = useState<string | null>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(saved?.imageUrl ?? null);
  const [result, setResult] = useState<GenResult | null>(saved?.result ?? null);
  // `code` is what the sandbox was started with. `currentCode` includes hand edits, and is
  // what copy, refine, and both repairs must use.
  const [code, setCode] = useState<string>(saved?.code ?? '');
  const [currentCode, setCurrentCode] = useState<string>(saved?.code ?? '');
  // Bumped for each new component so the sandbox restarts even when the code is identical.
  const [generation, setGeneration] = useState(0);
  const requestRef = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [refineInstruction, setRefineInstruction] = useState('');
  const [history, setHistory] = useState<History<GenResult>>(
    () =>
      saved?.history ?? {
        versions: saved ? [{ label: 'First trace', result: saved.result, code: saved.code }] : [],
        current: 0,
      },
  );
  const refineInputRef = useRef<HTMLTextAreaElement>(null);
  // Feature 3 — draw-to-instruct: whether the annotate canvas is active over the
  // source frame, and a ref to the source <img> so we can size/composite it.
  const [annotating, setAnnotating] = useState(false);
  const sourceImgRef = useRef<HTMLImageElement>(null);
  const annotationCanvasRef = useRef<HTMLCanvasElement>(null);
  const [hasStrokes, setHasStrokes] = useState(false);
  // CAD crosshair readout over the annotation canvas: cursor offset (display px)
  // plus a natural-resolution coordinate label. Null when the pointer is off it.
  const [annotCursor, setAnnotCursor] = useState<{ x: number; y: number; label: string } | null>(
    null,
  );
  const [view, setView] = useState<'side' | 'overlay' | 'code'>('side');
  const [dark, toggleDark] = useStudioTheme();
  const [match, setMatch] = useState<MatchState>(MEASURING);
  // The element under the pointer, or else the one last clicked.
  const [selected, setSelected] = useState<number | null>(null);
  const [cut, setCut] = useState(50);
  // Natural pixel size of the screenshot.
  const [sourceDims, setSourceDims] = useState<{ w: number; h: number } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const sourceFrameRef = useRef<HTMLDivElement>(null);
  const resultFrameRef = useRef<HTMLDivElement>(null);
  const [paneRef, paneWidth] = useWidth();
  const [workspaceRef, workspaceWidth] = useWidth();
  const editorRef = useRef<CodeEditorRef>(null);
  const boxes = useMemo(
    () => (result?.detections ?? []).map((d) => (d.box as Box | undefined) ?? WHOLE_SCREENSHOT),
    [result],
  );
  const hasResult = result !== null && code !== '';
  const busy = status === 'loading';

  /** Puts a version on screen in a fresh sandbox. */
  const showVersion = useCallback((version: Version<GenResult>) => {
    setResult(version.result);
    setCode(version.code);
    setCurrentCode(version.code);
    setGeneration((n) => n + 1);
    setMatch(MEASURING);
    setSelected(null);
    setStatus('ready');
  }, []);

  /** Records what was measured with the version it was measured on. */
  const handleMatch = useCallback((next: MatchState) => {
    setMatch(next);
    if (next.phase !== 'ready') return;
    const matched = countMatches(next.last.match);
    setHistory((h) => ({
      ...h,
      versions: h.versions.map((v, i) => (i === h.current ? { ...v, matched } : v)),
    }));
  }, []);

  const openVersion = (index: number) => {
    if (index === history.current) return;
    const kept = keepEdits(history, currentCode);
    setHistory({ ...kept, current: index });
    showVersion(kept.versions[index]);
  };

  /** Drop the request in flight, if any. Its late response is then ignored. */
  const abortRequest = useCallback(() => {
    requestRef.current?.abort();
    requestRef.current = null;
  }, []);
  useEffect(() => abortRequest, [abortRequest]);

  /**
   * Trace an image, or repair the current component. Resolves to whether it worked, so
   * callers only clear the user's input on success. An existing result always stays on
   * screen until a new one arrives. Starting a request cancels the one before it.
   */
  const generate = useCallback(
    async (
      source: string | Blob,
      repair?: {
        previousJsx: string;
        errorMessage: string;
        repairReason?: 'compile' | 'a11y' | 'refine';
      },
      /** Name of the new version of this trace. Without one, the image starts a new trace. */
      versionLabel?: string,
    ): Promise<boolean> => {
      abortRequest();
      const request = new AbortController();
      requestRef.current = request;
      setStatus('loading');
      setError(null);
      try {
        const dataUrl = typeof source === 'string' ? source : await prepareImage(source);
        if (request.signal.aborted) return false;
        if (!hasResult) setImageUrl(dataUrl);
        const res = await fetch('/api/generate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ imageDataUrl: dataUrl, ...repair }),
          signal: request.signal,
        });
        if (!res.ok) {
          const body = await res.json().catch(() => ({ error: '' }));
          // Never surface raw backend strings; map to friendly copy by status.
          throw new Error(friendlyError(res.status, typeof body?.error === 'string' ? body.error : ''));
        }
        const data: GenResult = await res.json();
        if (request.signal.aborted) return false;
        // Cross-fade the loading plotter → result frames where supported.
        withViewTransition(() => {
          const version = { label: versionLabel ?? 'First trace', result: data, code: data.jsx };
          if (versionLabel) {
            setHistory((h) => addVersion(keepEdits(h, currentCode), version));
          } else {
            setImageUrl(dataUrl);
            setHistory({ versions: [version], current: 0 });
          }
          showVersion(version);
        });
        return true;
      } catch (err) {
        if (request.signal.aborted) return false;
        setError(requestErrorMessage(err));
        setStatus('error');
        return false;
      }
    },
    [abortRequest, currentCode, hasResult, showVersion],
  );

  const cancel = () => {
    abortRequest();
    setStatus(hasResult ? 'ready' : 'idle');
  };

  /**
   * Load a pre-baked gallery example straight into the result view — no upload,
   * no network, no API key. The cached result was produced once by the real
   * pipeline at author time (see scripts/build-gallery.mjs).
   */
  const loadExample = useCallback((example: (typeof GALLERY_EXAMPLES)[number]) => {
    abortRequest();
    setError(null);
    // Show the thumbnail immediately for a snappy load.
    setImageUrl(example.thumbnail);
    const version = { label: 'First trace', result: example.result, code: example.result.jsx };
    setHistory({ versions: [version], current: 0 });
    showVersion(version);
    setView('side');
    setRefineInstruction('');
    // Convert the example PNG to a base64 data URL so "Fix accessibility" and runtime
    // auto-fix can POST it to /api/generate (which rejects non-`data:` URLs). The cached
    // result is still shown instantly above; this just upgrades imageUrl in the background.
    void fetchImageAsDataUrl(example.thumbnail)
      .then((dataUrl) => setImageUrl((cur) => (cur === example.thumbnail ? dataUrl : cur)))
      .catch(() => {
        // Leave the thumbnail path in place; repair will surface a friendly error if used.
      });
  }, [abortRequest, showVersion]);

  /** Runtime repair: re-POST the current image + broken jsx + the Sandpack error. */
  const handleAutoFix = (errorMessage: string) => {
    if (!imageUrl) return;
    void generate(imageUrl, { previousJsx: currentCode, errorMessage }, 'Fixed an error');
  };

  /** Accessibility repair: re-ask the model to fix the reported a11y violations. */
  const handleFixA11y = (violations: A11yViolation[]) => {
    if (!imageUrl || violations.length === 0) return;
    void generate(
      imageUrl,
      {
        previousJsx: currentCode,
        errorMessage: formatA11yViolations(violations),
        repairReason: 'a11y',
      },
      'Fixed accessibility',
    );
  };

  const refine = async (instruction: string, label: string): Promise<boolean> => {
    if (!imageUrl || !instruction || busy) return false;
    return generate(
      imageUrl,
      { previousJsx: currentCode, errorMessage: instruction, repairReason: 'refine' },
      label,
    );
  };

  /** The request text is only cleared on success. */
  const handleRefine = async () => {
    const instruction = refineInstruction.trim();
    if (await refine(instruction, instruction)) setRefineInstruction('');
  };

  /** Fills in a request about one difference, for the user to confirm or edit. */
  const draftFix = (part: TracedPart) => {
    setRefineInstruction(fixRequest([part]));
    requestAnimationFrame(() => {
      const el = refineInputRef.current;
      el?.focus();
      el?.setSelectionRange(el.value.length, el.value.length);
    });
  };

  /**
   * Feature 3 — draw-to-instruct: free-draw in vermilion on a transparent canvas
   * sized to the displayed source image. Pointer events cover mouse + touch + pen.
   * Strokes are kept purely on the canvas; they are only baked into pixels when the
   * user re-traces (composited over the original image).
   */
  const setupCanvas = useCallback(() => {
    const canvas = annotationCanvasRef.current;
    const img = sourceImgRef.current;
    if (!canvas || !img) return;
    // Match the canvas backing store to the DISPLAYED image size so a stroke lands
    // where the pointer is. Compositing later rescales to natural resolution.
    const rect = img.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    canvas.width = Math.round(rect.width);
    canvas.height = Math.round(rect.height);
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.strokeStyle = ANNOTATION_INK;
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
    }
  }, []);

  // Size the canvas when annotate turns on (and on resize while active).
  useEffect(() => {
    if (!annotating) return;
    setupCanvas();
    window.addEventListener('resize', setupCanvas);
    return () => window.removeEventListener('resize', setupCanvas);
  }, [annotating, setupCanvas]);

  const drawing = useRef(false);
  const lastPoint = useRef<{ x: number; y: number } | null>(null);

  const pointFromEvent = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = annotationCanvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const onCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const pt = pointFromEvent(e);
    if (!pt) return;
    drawing.current = true;
    lastPoint.current = pt;
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  // Track the crosshair position (display px within the canvas) + a
  // natural-resolution coordinate label for the readout.
  const trackCrosshair = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = annotationCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0) return;
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const nat = sourceImgRef.current;
    const scale = nat?.naturalWidth ? nat.naturalWidth / rect.width : 1;
    setAnnotCursor({ x, y, label: `${Math.round(x * scale)}, ${Math.round(y * scale)}` });
  };

  const onCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    trackCrosshair(e);
    if (!drawing.current) return;
    const ctx = annotationCanvasRef.current?.getContext('2d');
    const pt = pointFromEvent(e);
    if (!ctx || !pt || !lastPoint.current) return;
    ctx.beginPath();
    ctx.moveTo(lastPoint.current.x, lastPoint.current.y);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
    lastPoint.current = pt;
    if (!hasStrokes) setHasStrokes(true);
  };

  const onCanvasPointerUp = () => {
    drawing.current = false;
    lastPoint.current = null;
  };

  const onCanvasPointerLeave = () => {
    onCanvasPointerUp();
    setAnnotCursor(null);
  };

  const clearAnnotations = useCallback(() => {
    const canvas = annotationCanvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (canvas && ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasStrokes(false);
  }, []);

  /**
   * Composite the original source image + the annotation strokes into one PNG data
   * URL (image first, marks on top), then run a FRESH generation on it. The base
   * prompt instructs the model to treat red/vermilion marks as instructions.
   */
  const handleRetraceWithNotes = useCallback(async () => {
    const img = sourceImgRef.current;
    const strokeCanvas = annotationCanvasRef.current;
    if (!img || !strokeCanvas || !img.naturalWidth) return;
    const out = document.createElement('canvas');
    out.width = img.naturalWidth;
    out.height = img.naturalHeight;
    const ctx = out.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(img, 0, 0, out.width, out.height);
    // The stroke canvas is sized to the DISPLAYED image; rescale to natural pixels.
    ctx.drawImage(strokeCanvas, 0, 0, strokeCanvas.width, strokeCanvas.height, 0, 0, out.width, out.height);
    // The drawing stays on screen until the new trace is in hand.
    if (await generate(await canvasToBlob(out, 'image/png'), undefined, 'Drawn notes')) {
      setAnnotating(false);
      clearAnnotations();
    }
  }, [generate, clearAnnotations]);

  /**
   * "Try a live sample": rasterize the bundled SVG sample to a PNG the API accepts,
   * then run it through the real generation pipeline. Any failure (rasterize error,
   * quota, etc.) routes through the same friendly-error banner as a normal upload —
   * never a silent no-op.
   */
  const handleTrySample = useCallback(async () => {
    try {
      const png = await svgDataUrlToPng(SAMPLE_DATA_URL, 640, 400);
      await generate(png);
    } catch {
      setError('Could not load the live sample. Please try uploading a screenshot instead.');
      setStatus('error');
    }
  }, [generate]);

  // Paste-from-clipboard support.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            void generate(file);
            e.preventDefault();
          }
          break;
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [generate]);

  // A file dropped anywhere is traced. Without this the browser would open it and leave the page.
  useEffect(() => {
    const hasFiles = (e: DragEvent) => Boolean(e.dataTransfer?.types.includes('Files'));
    const onDragOver = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      setIsDragging(true);
    };
    const onDragLeave = (e: DragEvent) => {
      // A null relatedTarget means the pointer left the window.
      if (!e.relatedTarget) setIsDragging(false);
    };
    const onDrop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      setIsDragging(false);
      const file = e.dataTransfer?.files[0];
      if (file) void generate(file);
    };
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, [generate]);

  const reset = () => {
    abortRequest();
    clearTrace();
    setStatus('idle');
    setError(null);
    setImageUrl(null);
    setResult(null);
    setCode('');
    setCurrentCode('');
    setSourceDims(null);
    setRefineInstruction('');
    setHistory({ versions: [], current: 0 });
    setMatch(MEASURING);
    setView('side');
    setAnnotating(false);
    setHasStrokes(false);
  };

  // Keep the workspace mounted whenever there is work to preserve: while loading,
  // when ready, or when an error occurred but we still have a generated result on
  // screen. Only an error with NO prior result falls back to the empty dropzone.
  const showWorkspace = busy || hasResult;

  // Sandpack resets every file, hand edits included, whenever it is given a new `files`
  // object. This must stay the same object until there is a new component.
  const sandboxFiles = useMemo(
    () => ({
      '/App.tsx': { code },
      // The a11y runner as a real preview file, imported by the entry below so it executes
      // inside the rendered iframe.
      '/measure.ts': { code: MEASURE_RUNNER_SOURCE, hidden: true },
      '/a11y.ts': { code: A11Y_RUNNER_SOURCE, hidden: true },
      // Overriding /index.tsx (Sandpack's react-ts entry) is what makes the runner execute.
      // It also injects the Tailwind Play CDN <script>: `externalResources` would add it as a
      // <link>, which leaves utility classes inert.
      '/index.tsx': { code: A11Y_ENTRY_SOURCE, hidden: true },
    }),
    [code],
  );

  // Fetched once the first screen is up, so a result still opens at once.
  useEffect(() => {
    loadSandbox().catch(() => {}); // Opening a result tries again and reports a failure.
  }, []);

  // Each view opens at its top with focus on its heading, not wherever the last one was scrolled.
  const wasWorkspace = useRef(showWorkspace);
  useEffect(() => {
    if (wasWorkspace.current === showWorkspace) return;
    wasWorkspace.current = showWorkspace;
    scrollRef.current?.scrollTo?.({ top: 0 });
    scrollRef.current?.querySelector('h1')?.focus({ preventScroll: true });
  }, [showWorkspace]);

  // Debounced because the image makes each write a few megabytes.
  useEffect(() => {
    if (!hasResult || !imageUrl) return;
    const save = () => 
      saveTrace({ imageUrl, result, code: currentCode, history: keepEdits(history, currentCode) });
    const timer = window.setTimeout(save, 400);
    // A refresh can come before the timer does.
    window.addEventListener('pagehide', save);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('pagehide', save);
    };
  }, [hasResult, imageUrl, result, currentCode, history]);

  const measured = match.last;
  // Until the result is measured, both panes use the likeliest size of the screenshot.
  const sourceSize = useMemo(() => {
    if (measured) return measured.sourceSize;
    const { w, h } = sourceDims ?? { w: 640, h: 480 };
    const sizes = candidateSizes(w, h);
    return sizes.find((size) => size.w <= paneWidth) ?? sizes[sizes.length - 1];
  }, [measured, sourceDims, paneWidth]);
  const resultSize = useMemo(() => {
    if (!measured) return sourceSize;
    const { y, h } = measured.match.renderedContent;
    return { w: measured.size.w, h: Math.max(measured.size.h, Math.ceil(y + h) + 16) };
  }, [measured, sourceSize]);
  // Two frames at full size. When the panels fit beside them, they go there, not underneath.
  const framesWidth = 2 * Math.max(320, sourceSize.w, resultSize.w) + 40;
  const panelsBeside = result !== null && workspaceWidth >= Math.max(920, framesWidth + 40 + 320);
  const scale = paneWidth ? Math.min(1, paneWidth / sourceSize.w, paneWidth / resultSize.w) : 1;

  const parts = useMemo<TracedPart[]>(() => {
    const labels = (result?.detections ?? []).map((d) => d.label);
    if (measured) return tracedParts(labels, measured.match);
    return boxes.map(([y0, x0, y1, x1], index) => ({
      index,
      label: labels[index],
      status: 'unlinked',
      difference: null,
      rendered: null,
      source: {
        x: (x0 / 1000) * sourceSize.w,
        y: (y0 / 1000) * sourceSize.h,
        w: ((x1 - x0) / 1000) * sourceSize.w,
        h: ((y1 - y0) / 1000) * sourceSize.h,
      },
    }));
  }, [result, measured, boxes, sourceSize]);
  const active = parts.find((p) => p.index === selected) ?? null;
  const activeLine = active ? traceLine(currentCode, active.index) : null;
  const tally = measured ? countMatches(measured.match) : null;

  const headline = !hasResult
    ? 'Tracing your screenshot'
    : tally
      ? tally.total
        ? `${tally.matched} of ${tally.total} elements match`
        : 'Nothing could be linked'
      : match.phase === 'unavailable'
        ? 'Could not measure this one'
        : 'Measuring the match';

  const showCode = (line: number) => {
    setView('code');
    // The editor has no size until the view changes.
    requestAnimationFrame(() => {
      const editor = editorRef.current?.getCodemirror();
      if (!editor || line > editor.state.doc.lines) return;
      const { from, to } = editor.state.doc.line(line);
      editor.dispatch({ selection: { anchor: from, head: to }, scrollIntoView: true });
      editor.focus();
    });
  };

  return (
    <div ref={scrollRef} className="h-full overflow-y-auto bg-parchment">
      <div className="max-w-[88rem] mx-auto px-5 py-6 md:px-8 md:py-8">
        {showWorkspace && (
          <header className="mb-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
            <div>
              <h1 tabIndex={-1} className="font-display text-h1 text-ink outline-none">
                {headline}
              </h1>
              {measured && (
                <p className="mt-1 text-sm text-graphite">
                  Pixel score {measured.match.score} out of 100, compared at {measured.size.w} px wide
                </p>
              )}
              <span className="sr-only" role="status">
                {match.phase === 'ready' ? headline : ''}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {hasResult && (
                <>
                  <CopyCodeButton code={stripTraceIds(currentCode)} />
                  <button
                    type="button"
                    onClick={() => downloadCode(stripTraceIds(currentCode))}
                    className={SECONDARY}
                  >
                    Download
                  </button>
                </>
              )}
              <button type="button" onClick={reset} className={SECONDARY}>
                New trace
              </button>
            </div>
          </header>
        )}

        {!showWorkspace && (
          <Landing
            isDragging={isDragging}
            error={status === 'error' ? error : null}
            fileInputRef={fileInputRef}
            onChooseFile={() => fileInputRef.current?.click()}
            onTrySample={() => void handleTrySample()}
            onFile={(file) => void generate(file)}
            onLoadExample={loadExample}
          />
        )}

        {busy && hasResult && (
          <div
            className="sticky top-3 z-30 mb-5 flex items-center justify-between gap-3 border-hair border-line-strong bg-warm-white px-4 py-3 shadow-md"
            role="status"
          >
            <span className="flex items-center gap-2.5 text-sm text-ink">
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-compass border-t-transparent" />
              Working on it. This usually takes under a minute, and your current component stays here
              until it is done.
            </span>
            <button
              type="button"
              onClick={cancel}
              className="flex-shrink-0 rounded border-hair border-line-strong px-3 py-1.5 text-xs font-display font-semibold text-ink hover:bg-ink/5 focus:outline-none focus:ring-2 focus:ring-compass/40"
            >
              Cancel
            </button>
          </div>
        )}

        {showWorkspace && status === 'error' && error && (
          <div
            className="sticky top-3 z-30 mb-5 flex items-start justify-between gap-3 border-hair border-l-2 border-pen border-l-pen bg-warm-white px-4 py-3 shadow-md"
            role="alert"
          >
            <div>
              <p className="text-sm font-medium text-pen-text">{error}</p>
              <p className="text-xs text-muted mt-1">Your component is unchanged.</p>
            </div>
            <button
              type="button"
              onClick={() => {
                setError(null);
                setStatus('ready');
              }}
              className="flex-shrink-0 text-xs text-muted hover:text-ink underline underline-offset-2 focus:outline-none focus:ring-2 focus:ring-compass/40 rounded"
            >
              Dismiss
            </button>
          </div>
        )}

        {showWorkspace && (
          <>
            {hasResult && (
              <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                <div className="inline-flex rounded border border-line-strong p-0.5" role="group" aria-label="View">
                  {(
                    [
                      ['side', 'Side by side'],
                      ['overlay', 'Overlay'],
                      ['code', 'Code'],
                    ] as const
                  ).map(([mode, label]) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setView(mode)}
                      aria-pressed={view === mode}
                      className={cn(
                        'min-h-9 rounded-[2px] px-3 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-compass/40',
                        view === mode ? 'bg-compass text-white' : 'text-graphite hover:bg-ink/5',
                      )}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {view === 'side' && (
                  // Hidden on small screens: drawing needs room and a precise pointer.
                  <button
                    type="button"
                    onClick={() => {
                      if (annotating) clearAnnotations();
                      setAnnotating(!annotating);
                    }}
                    aria-pressed={annotating}
                    className={cn(SECONDARY, 'hidden sm:block', annotating && 'bg-ink/10')}
                  >
                    {annotating ? 'Stop drawing' : 'Draw notes on the screenshot'}
                  </button>
                )}
                {view === 'code' && (
                  <button type="button" onClick={toggleDark} aria-pressed={dark} className={SECONDARY}>
                    {dark ? 'Light editor' : 'Dark editor'}
                  </button>
                )}
              </div>
            )}

            <div
              ref={workspaceRef}
              className={cn(panelsBeside && 'grid items-start gap-x-10')}
              style={panelsBeside ? { gridTemplateColumns: `${framesWidth}px minmax(0, 1fr)` } : undefined}
            >
              <div className="min-w-0">
                <div
                  ref={stageRef}
                  className={cn(
                    'relative grid grid-cols-1 gap-x-10 gap-y-6 lg:items-start',
                    view === 'side' && 'lg:grid-cols-2',
                  )}
                >
                  <section
                    aria-labelledby="source-heading"
                    className={cn('min-w-0', hasResult && view !== 'side' && 'hidden')}
                  >
                    <h2 id="source-heading" className="mb-1.5 text-sm font-semibold text-graphite">
                      Screenshot
                    </h2>
                    {imageUrl && (
                      <div
                        ref={sourceFrameRef}
                        className="relative bg-white shadow-md"
                        style={{ width: sourceSize.w * scale, height: sourceSize.h * scale }}
                      >
                        <img
                          ref={sourceImgRef}
                          src={imageUrl}
                          alt="Uploaded screenshot"
                          className="h-full w-full"
                          onLoad={(e) => {
                            const { naturalWidth: w, naturalHeight: h } = e.currentTarget;
                            if (w && h) setSourceDims({ w, h });
                            if (annotating) setupCanvas();
                          }}
                        />
                        {/* Feature 3 — annotation canvas overlay. Sized to the displayed
                            image; vermilion free-draw. Only mounted while annotating. */}
                        {annotating && (
                          <>
                            <canvas
                              ref={annotationCanvasRef}
                              onPointerDown={onCanvasPointerDown}
                              onPointerMove={onCanvasPointerMove}
                              onPointerEnter={trackCrosshair}
                              onPointerUp={onCanvasPointerUp}
                              onPointerLeave={onCanvasPointerLeave}
                              className="absolute inset-0 z-10 h-full w-full touch-none"
                              style={{ touchAction: 'none', cursor: 'none' }}
                            />
                            <DraftingCrosshair pos={annotCursor} label={annotCursor?.label} />
                          </>
                        )}
                        {hasResult && !annotating && (
                          <SourceTargets
                            parts={parts}
                            scale={scale}
                            active={active?.index ?? null}
                            onSelect={setSelected}
                          />
                        )}
                      </div>
                    )}
                  {/* Feature 3 — annotate controls: hint + clear + re-trace with notes. */}
                  {annotating && (
                    <div className="mt-3 flex flex-col gap-2 border-hair border-compass/40 bg-compass/[0.04] px-3 py-2.5">
                      <p className="text-xs text-graphite leading-relaxed">
                        Draw notes or arrows. Anything you draw is treated as an instruction,
                        not part of the UI.
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={busy || !hasStrokes}
                          onClick={() => void handleRetraceWithNotes()}
                          className="px-3 py-1.5 rounded bg-compass text-white text-xs font-display font-semibold hover:bg-compass-dark focus:outline-none focus:ring-2 focus:ring-compass/40 disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          {status === 'loading' ? 'Tracing…' : 'Re-trace with notes'}
                        </button>
                        <button
                          type="button"
                          disabled={!hasStrokes}
                          onClick={clearAnnotations}
                          className="px-3 py-1.5 rounded border-hair border-line-strong text-ink text-xs font-display font-semibold hover:bg-ink/5 focus:outline-none focus:ring-2 focus:ring-compass/40 disabled:opacity-40"
                        >
                          Clear
                        </button>
                      </div>
                    </div>
                  )}
                  </section>

                  <section ref={paneRef} aria-labelledby="result-heading" className="min-w-0">
                    <h2 id="result-heading" className="mb-1.5 text-sm font-semibold text-graphite">
                      {view === 'code' ? 'Code' : 'Live result'}
                    </h2>
                    {!code && (
                      <div className="grid min-h-[24rem] place-items-center bg-warm-white shadow-md">
                        <div className="w-full max-w-md">
                          <PlotterSequence onCancel={cancel} />
                        </div>
                      </div>
                    )}
                    {code && (
                      <Suspense
                        fallback={
                          <div
                            className="bg-white shadow-md"
                            style={{ width: resultSize.w * scale, height: resultSize.h * scale }}
                          />
                        }
                      >
                        <Sandbox
                          // A new version gets a new iframe. The accessibility check only runs when
                          // the entry file mounts, so a hot update would leave its score stale.
                          key={generation}
                          files={sandboxFiles}
                          dark={dark}
                          code={code}
                          busy={busy}
                          showCode={view === 'code'}
                          frameRef={resultFrameRef}
                          editorRef={editorRef}
                          size={resultSize}
                          scale={scale}
                          active={view === 'side' ? active : null}
                          imageUrl={imageUrl}
                          boxes={boxes}
                          onSelect={setSelected}
                          onMatch={handleMatch}
                          onEdit={setCurrentCode}
                          onFixError={handleAutoFix}
                          onFixA11y={handleFixA11y}
                          overlay={
                            view === 'overlay' && imageUrl && (
                                <OverlayImage
                                  imageUrl={imageUrl}
                                  sourceSize={sourceSize}
                                  offset={measured?.match.offset ?? { x: 0, y: 0 }}
                                  width={resultSize.w}
                                  cut={cut}
                                />
                            )
                          }
                        >
                          {view === 'overlay' && (
                            <label
                              className="mt-3 flex items-center gap-3 text-sm text-graphite"
                              style={{ maxWidth: resultSize.w * scale }}
                            >
                              Result
                              <input
                                type="range"
                                min={0}
                                max={100}
                                value={cut}
                                onChange={(e) => setCut(Number(e.target.value))}
                                aria-label="How much of the screenshot covers the result"
                                className="h-10 min-w-0 flex-1 accent-compass"
                              />
                              Screenshot
                            </label>
                          )}
                        </Sandbox>
                      </Suspense>
                    )}
                  </section>

                  {view === 'side' && active && !annotating && (
                    <LinkLine
                      part={active}
                      scale={scale}
                      stageRef={stageRef}
                      sourceRef={sourceFrameRef}
                      resultRef={resultFrameRef}
                    />
                  )}
                </div>

                {result && view === 'side' && (
                  <div className="z-20 mt-5 md:sticky md:bottom-0 flex min-h-12 flex-wrap items-center gap-x-3 border-y border-line-strong bg-warm-white px-4 py-1.5 text-sm">
                    {active ? (
                      <>
                        <span className="font-semibold text-ink">{active.label}</span>
                        <span className={active.difference ? 'text-pen-text' : 'text-graphite'}>
                          {measured ? verdict(active) : 'not measured yet'}
                        </span>
                        {activeLine && (
                          <button
                            type="button"
                            onClick={() => showCode(activeLine)}
                            className="ml-auto min-h-9 rounded px-2 font-semibold text-compass hover:bg-compass/10 focus:outline-none focus:ring-2 focus:ring-compass/40"
                          >
                            Show line {activeLine}
                          </button>
                        )}
                      </>
                    ) : (
                      <span className="text-graphite">
                        Point at any part of the screenshot to see what it became.
                      </span>
                    )}
                  </div>
                )}
              </div>
              {result && (
                  <div className={cn('grid gap-10', !panelsBeside && 'mt-8 lg:grid-cols-2')}>
                    <DifferencesPanel
                      parts={parts}
                      measured={measured !== null}
                      busy={busy}
                      active={active?.index ?? null}
                      onSelect={setSelected}
                      onRefine={draftFix}
                      onFixAll={() => void refine(fixRequest(parts), 'Fixed differences')}
                    />
                    <RefinePanel
                      inputRef={refineInputRef}
                      instruction={refineInstruction}
                      onInstruction={setRefineInstruction}
                      onSubmit={() => void handleRefine()}
                      busy={busy}
                      history={history}
                      onOpen={openVersion}
                      notes={result.notes}
                    />
                  </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
