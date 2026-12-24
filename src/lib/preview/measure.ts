/**
 * The probe that runs INSIDE the preview iframe. It draws the rendered component to pixels
 * at the sizes the studio asks for, and reports where each traced element landed.
 *
 * The drawing happens in a hidden copy of the DOM, so measuring at another width never
 * disturbs the live preview.
 */

import type { CandidateSize, Raster, Rect, Shot } from '../match';

export interface ProbeRequest {
  type: 'trace-measure';
  id: number;
  sizes: CandidateSize[];
}

export type ProbeMessage =
  | { type: 'trace-probe-ready' }
  | { type: 'trace-probe-hover'; index: number | null }
  | { type: 'trace-measured'; id: number; shots: unknown[] }
  | { type: 'trace-measure-failed'; id: number; message: string };

/** How much taller than the screenshot a result is drawn before it is cut off. */
const MAX_TALLER = 3;

const isCount = (n: unknown): n is number => Number.isInteger(n) && (n as number) > 0;

const isRect = (r: Partial<Rect> | null | undefined): boolean =>
  !!r && [r.x, r.y, r.w, r.h].every((n) => Number.isFinite(n));

function isRaster(raster: Partial<Raster> | null | undefined): raster is Raster {
  return (
    !!raster &&
    isCount(raster.width) &&
    isCount(raster.height) &&
    raster.data instanceof Uint8ClampedArray &&
    raster.data.length === raster.width * raster.height * 4
  );
}

/**
 * Checks what the preview measured against what was asked for. The preview runs generated
 * code, which can post anything, so its sizes must not decide how much work the studio does.
 */
export function readShots(shots: unknown[], sizes: CandidateSize[]): Shot[] | null {
  if (shots.length !== sizes.length) return null;
  const checked: Shot[] = [];
  for (const [i, size] of sizes.entries()) {
    const shot = shots[i] as Partial<Shot> | null;
    if (!shot || !isRaster(shot.raster) || !shot.rects || typeof shot.rects !== 'object') return null;
    if (shot.raster.width !== size.w || shot.raster.height > size.h * MAX_TALLER) return null;
    if (!Object.values(shot.rects).every(isRect)) return null;
    checked.push({ size, raster: shot.raster, rects: shot.rects });
  }
  return checked;
}

/** Reads a window message as a probe message, or null for anything else. */
export function asProbeMessage(data: unknown): ProbeMessage | null {
  if (!data || typeof data !== 'object') return null;
  const m = data as { type?: unknown; id?: unknown; shots?: unknown; index?: unknown };
  switch (m.type) {
    case 'trace-probe-ready':
      return { type: m.type };
    case 'trace-probe-hover':
      return { type: m.type, index: typeof m.index === 'number' ? m.index : null };
    case 'trace-measured':
      return typeof m.id === 'number' && Array.isArray(m.shots) ? (data as ProbeMessage) : null;
    case 'trace-measure-failed':
      return typeof m.id === 'number' ? (data as ProbeMessage) : null;
    default:
      return null;
  }
}

/** The attribute the model puts on the root DOM element of each detection. */
export const TRACE_ATTRIBUTE = 'data-trace';

/** Removes the tracing attributes, which mean nothing outside Trace. */
export function stripTraceIds(code: string): string {
  return code.replace(/\s+data-trace=(?:"[^"]*"|'[^']*'|\{[^{}]*\})/g, '');
}

/** The 1-based line that carries a detection's trace attribute, or null. */
export function traceLine(code: string, index: number): number | null {
  const at = code.search(new RegExp(`data-trace=(?:\\{?["'\`]?)${index}\\b`));
  return at < 0 ? null : code.slice(0, at).split('\n').length;
}

export const MEASURE_RUNNER_SOURCE = `// Injected by Trace: draws the rendered component so it can be compared with the screenshot.
type Size = { w: number; h: number };
type Box = { x: number; y: number; w: number; h: number };

const post = (message: unknown, transfer: Transferable[] = []) =>
  window.parent.postMessage(message, '*', transfer);

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Tailwind's Play CDN writes its CSS a moment after the first render. */
async function settled(): Promise<HTMLElement> {
  const deadline = Date.now() + 10000;
  let last = '';
  while (Date.now() < deadline) {
    const root = document.getElementById('root');
    const css = [...document.querySelectorAll('style')].map((s) => s.textContent?.length).join();
    const now = css + ':' + (root?.innerHTML.length ?? 0);
    if (root?.childElementCount && css && now === last) return root;
    last = now;
    await wait(150);
  }
  const root = document.getElementById('root');
  if (!root?.childElementCount) throw new Error('nothing rendered');
  return root;
}

/** Pictures inside an SVG cannot load files, so each one is inlined first. */
async function inlineImages(root: HTMLElement): Promise<void> {
  await Promise.all(
    [...root.querySelectorAll('img')].map(async (img) => {
      img.removeAttribute('srcset');
      img.removeAttribute('loading');
      if (!img.src || img.src.startsWith('data:')) return;
      try {
        const res = await fetch(img.src, { signal: AbortSignal.timeout(4000) });
        const blob = await res.blob();
        img.src = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = reject;
          reader.readAsDataURL(blob);
        });
      } catch {
        img.removeAttribute('src');
      }
    }),
  );
}

function copyOf(live: HTMLElement): HTMLElement {
  const copy = live.cloneNode(true) as HTMLElement;
  const from = live.querySelectorAll('input, textarea, select');
  copy.querySelectorAll('input, textarea, select').forEach((el, i) => {
    const source = from[i] as HTMLInputElement;
    if (el instanceof HTMLTextAreaElement) el.textContent = source.value;
    else if (el instanceof HTMLSelectElement) {
      [...el.options].forEach((o, n) => o.toggleAttribute('selected', n === (from[i] as HTMLSelectElement).selectedIndex));
    } else if (source.type !== 'file') {
      el.setAttribute('value', source.value);
      el.toggleAttribute('checked', source.checked);
    }
  });
  copy.querySelectorAll('script').forEach((s) => s.remove());
  return copy;
}

/** The part of an element you can see: its box if it is painted, otherwise its contents. */
function visibleBox(el: Element, view: Window): Box {
  const css = view.getComputedStyle(el);
  const painted =
    /^(IMG|SVG|INPUT|TEXTAREA|SELECT|CANVAS|VIDEO)$/i.test(el.tagName) ||
    !/rgba\\(0, 0, 0, 0\\)|transparent/.test(css.backgroundColor) ||
    css.backgroundImage !== 'none' ||
    css.boxShadow !== 'none' ||
    parseFloat(css.borderTopWidth) + parseFloat(css.borderLeftWidth) > 0;
  let r = el.getBoundingClientRect();
  if (!painted) {
    const range = el.ownerDocument.createRange();
    range.selectNodeContents(el);
    const inner = range.getBoundingClientRect();
    if (inner.width && inner.height) r = inner;
  }
  return { x: r.left, y: r.top, w: r.width, h: r.height };
}

async function draw(copy: HTMLElement, css: string, size: Size) {
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.tabIndex = -1;
  frame.style.cssText =
    'position:fixed;left:-99999px;top:0;border:0;visibility:hidden;width:' + size.w + 'px;height:' + size.h + 'px';
  // Outside <body>, so the accessibility check never sees it.
  document.documentElement.appendChild(frame);
  try {
    const doc = frame.contentDocument!;
    const style = doc.createElement('style');
    style.textContent = css;
    doc.head.appendChild(style);
    doc.documentElement.className = document.documentElement.className;
    doc.body.className = document.body.className;
    doc.body.appendChild(doc.importNode(copy, true));
    await Promise.race([
      Promise.all([...doc.images].map((i) => i.decode().catch(() => undefined))),
      wait(2000),
    ]);

    const rects: Record<string, Box> = {};
    doc.querySelectorAll('[data-trace]').forEach((el) => {
      const key = el.getAttribute('data-trace')!;
      if (!(key in rects)) rects[key] = visibleBox(el, frame.contentWindow!);
    });

    // Long results scroll. Draw all of what they contain, within reason.
    const height = Math.min(Math.max(size.h, doc.documentElement.scrollHeight), size.h * ${MAX_TALLER});
    const html = new XMLSerializer().serializeToString(doc.documentElement);
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" width="' + size.w + '" height="' + height + '">' +
      '<foreignObject width="100%" height="100%">' + html + '</foreignObject></svg>';
    const image = new Image();
    // A data URL, not a blob URL: Chrome treats a canvas drawn from a blob SVG as unreadable.
    image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = size.w;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, size.w, height);
    ctx.drawImage(image, 0, 0);
    const { data, width } = ctx.getImageData(0, 0, size.w, height);
    return { size, raster: { data, width, height: canvas.height }, rects };
  } finally {
    frame.remove();
  }
}

async function measure(id: number, sizes: Size[]) {
  try {
    const live = await settled();
    const css =
      [...document.querySelectorAll('style')].map((s) => s.textContent).join('\\n') +
      '\\n*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}';
    const copy = copyOf(live);
    await inlineImages(copy);
    const shots = [];
    for (const size of sizes) shots.push(await draw(copy, css, size));
    post({ type: 'trace-measured', id, shots }, shots.map((s) => s.raster.data.buffer));
  } catch (err) {
    post({ type: 'trace-measure-failed', id, message: String(err) });
  }
}

window.addEventListener('message', (event) => {
  if (event.source !== window.parent || event.data?.type !== 'trace-measure') return;
  void measure(event.data.id, event.data.sizes);
});

const hoverIndex = (target: EventTarget | null) => {
  const el = target instanceof Element ? target.closest('[data-trace]') : null;
  return el ? Number(el.getAttribute('data-trace')) : null;
};
document.addEventListener('mouseover', (e) => post({ type: 'trace-probe-hover', index: hoverIndex(e.target) }));
document.addEventListener('mouseleave', () => post({ type: 'trace-probe-hover', index: null }));

post({ type: 'trace-probe-ready' });

export {};
`;
