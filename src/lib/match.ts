/**
 * Measures how closely a rendered result matches the screenshot it was traced from.
 *
 * Pure functions over RGBA pixels, so the score comes from the two pictures and never
 * from the model's opinion of its own work. All coordinates are logical (CSS) pixels.
 */

export interface Raster {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface MatchPart {
  index: number;
  /** Where the element was rendered, or null when no rendered element carries its id. */
  rect: Rect | null;
  /** Where the model says the element is in the screenshot. */
  box: Rect;
}

export type PartStatus = 'match' | 'moved' | 'resized' | 'different' | 'group' | 'unlinked';

export interface PartResult {
  index: number;
  status: PartStatus;
  /** Rendered position minus screenshot position, after aligning the two contents. */
  dx: number;
  dy: number;
  /** Size in the screenshot divided by the rendered size. */
  scale: number;
  similarity: number;
  /** The element's place in the screenshot, measured when it could be found. */
  source: Rect;
  rendered: Rect | null;
}

export interface MatchResult {
  /** 0 to 100: the share of visible detail that is the same in both pictures. */
  score: number;
  /** Add this to a rendered position to get the matching screenshot position. */
  offset: { x: number; y: number };
  sourceContent: Rect;
  renderedContent: Rect;
  parts: PartResult[];
}

interface Plane {
  px: Float32Array;
  width: number;
  height: number;
}

type Rgb = [number, number, number];

/** Tailwind's lightest gray is 6 away from white, so this must stay below that. */
const INK_THRESHOLD = 5;
const ANALYSIS_WIDTH = 480;
const CELL = 8;
const SHIFT = 2;
/** Per-channel difference that anti-aliasing alone produces. */
const NOISE = 1.5;
const SAME = 0.7;
/** Above this the element was found in the screenshot, even though it does not look the same. */
const SEEN = 0.45;
/** Below this, another size might explain the element better, so other sizes are tried. */
const SURE = 0.8;
/** A shift only counts as real when moving the element back clearly improves the fit. */
const MOVE_GAIN = 0.08;
const MOVE_PX = 8;
const SCALES = [0.67, 0.75, 0.8, 0.875, 1.14, 1.25, 1.33, 1.5];

/** The most common color along the picture's border, which is what surrounds the content. */
export function borderColor(r: Raster): Rgb {
  const counts = new Map<number, { n: number; rgb: Rgb }>();
  const add = (x: number, y: number) => {
    const i = (y * r.width + x) * 4;
    const rgb: Rgb = [r.data[i], r.data[i + 1], r.data[i + 2]];
    const key = ((rgb[0] >> 2) << 12) | ((rgb[1] >> 2) << 6) | (rgb[2] >> 2);
    const seen = counts.get(key);
    if (seen) seen.n++;
    else counts.set(key, { n: 1, rgb });
  };
  for (let x = 0; x < r.width; x++) {
    add(x, 0);
    add(x, r.height - 1);
  }
  for (let y = 0; y < r.height; y++) {
    add(0, y);
    add(r.width - 1, y);
  }
  let best: { n: number; rgb: Rgb } = { n: 0, rgb: [255, 255, 255] };
  for (const c of counts.values()) if (c.n > best.n) best = c;
  return best.rgb;
}

/** The box around everything that differs from the surrounding color. */
export function contentBox(r: Raster): Rect {
  const [br, bg, bb] = borderColor(r);
  const rows = new Uint32Array(r.height);
  const cols = new Uint32Array(r.width);
  for (let y = 0; y < r.height; y++) {
    for (let x = 0; x < r.width; x++) {
      const i = (y * r.width + x) * 4;
      const d = Math.max(
        Math.abs(r.data[i] - br),
        Math.abs(r.data[i + 1] - bg),
        Math.abs(r.data[i + 2] - bb),
      );
      if (d <= INK_THRESHOLD) continue;
      rows[y]++;
      cols[x]++;
    }
  }
  // A few stray pixels are compression noise, not content.
  const [x0, x1] = extent(cols, 3);
  const [y0, y1] = extent(rows, 3);
  if (x1 < x0 || y1 < y0) return { x: 0, y: 0, w: r.width, h: r.height };
  return { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

function extent(counts: Uint32Array, least: number): [number, number] {
  let first = 0;
  let last = counts.length - 1;
  while (first < counts.length && counts[first] < least) first++;
  while (last >= 0 && counts[last] < least) last--;
  return [first, last];
}

/** Crops to `origin` and resamples by area average onto a plane, padding with the border color. */
function toPlane(r: Raster, origin: Rect, width: number, height: number, perPx: number): Plane {
  const bg = borderColor(r);
  const px = new Float32Array(width * height * 3);
  for (let y = 0; y < height; y++) {
    const sy0 = Math.floor(origin.y + y * perPx);
    const sy1 = Math.max(sy0 + 1, Math.floor(origin.y + (y + 1) * perPx));
    for (let x = 0; x < width; x++) {
      const sx0 = Math.floor(origin.x + x * perPx);
      const sx1 = Math.max(sx0 + 1, Math.floor(origin.x + (x + 1) * perPx));
      let a = 0;
      let b = 0;
      let c = 0;
      for (let sy = sy0; sy < sy1; sy++) {
        for (let sx = sx0; sx < sx1; sx++) {
          if (sx < 0 || sy < 0 || sx >= r.width || sy >= r.height) {
            a += bg[0];
            b += bg[1];
            c += bg[2];
            continue;
          }
          const i = (sy * r.width + sx) * 4;
          a += r.data[i];
          b += r.data[i + 1];
          c += r.data[i + 2];
        }
      }
      const n = (sy1 - sy0) * (sx1 - sx0);
      const o = (y * width + x) * 3;
      px[o] = a / n;
      px[o + 1] = b / n;
      px[o + 2] = c / n;
    }
  }
  return { px, width, height };
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Mean distance of a cell's pixels from the cell's own average: how much there is to see. */
function detail(p: Plane, x0: number, y0: number, x1: number, y1: number, step: number): number {
  const mean = [0, 0, 0];
  let n = 0;
  for (let y = y0; y < y1; y += step) {
    for (let x = x0; x < x1; x += step) {
      const i = (y * p.width + x) * 3;
      mean[0] += p.px[i];
      mean[1] += p.px[i + 1];
      mean[2] += p.px[i + 2];
      n++;
    }
  }
  if (!n) return 0;
  mean[0] /= n;
  mean[1] /= n;
  mean[2] /= n;
  let sum = 0;
  for (let y = y0; y < y1; y += step) {
    for (let x = x0; x < x1; x += step) {
      const i = (y * p.width + x) * 3;
      sum +=
        Math.abs(p.px[i] - mean[0]) +
        Math.abs(p.px[i + 1] - mean[1]) +
        Math.abs(p.px[i + 2] - mean[2]);
    }
  }
  return sum / (n * 3);
}

/** Mean difference between a region of `a` and the same region of `b` read at an offset. */
function difference(
  a: Plane,
  b: Plane,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  dx: number,
  dy: number,
  step: number,
): number {
  let sum = 0;
  let n = 0;
  for (let y = y0; y < y1; y += step) {
    const by = clamp(y + dy, 0, b.height - 1);
    for (let x = x0; x < x1; x += step) {
      const bx = clamp(x + dx, 0, b.width - 1);
      const i = (y * a.width + x) * 3;
      const j = (by * b.width + bx) * 3;
      sum +=
        Math.abs(a.px[i] - b.px[j]) +
        Math.abs(a.px[i + 1] - b.px[j + 1]) +
        Math.abs(a.px[i + 2] - b.px[j + 2]);
      n++;
    }
  }
  return n ? sum / (n * 3) : 0;
}

/**
 * Compares cell by cell, weighting each cell by how much there is to see in it. Blank areas
 * that agree add nothing, so a mostly empty screen cannot score well on emptiness alone.
 */
function regionSimilarity(a: Plane, b: Plane, x0: number, y0: number, x1: number, y1: number) {
  let wrong = 0;
  let total = 0;
  for (let y = y0; y < y1; y += CELL) {
    for (let x = x0; x < x1; x += CELL) {
      const cx = Math.min(x + CELL, x1);
      const cy = Math.min(y + CELL, y1);
      let d = Infinity;
      for (let dy = -SHIFT; dy <= SHIFT; dy++) {
        for (let dx = -SHIFT; dx <= SHIFT; dx++) {
          d = Math.min(d, difference(a, b, x, y, cx, cy, dx, dy, 1));
        }
      }
      d = Math.max(0, d - NOISE);
      const weight = Math.max(detail(a, x, y, cx, cy, 1), detail(b, x, y, cx, cy, 1), d);
      wrong += d;
      total += weight;
    }
  }
  return total < 1e-6 ? 1 : 1 - wrong / total;
}

const contains = (outer: Rect, inner: Rect) =>
  inner.x >= outer.x - 2 &&
  inner.y >= outer.y - 2 &&
  inner.x + inner.w <= outer.x + outer.w + 2 &&
  inner.y + inner.h <= outer.y + outer.h + 2 &&
  inner.w * inner.h < outer.w * outer.h * 0.9;

/** Slides one content over the other until the two line up best. */
function align(source: Raster, rendered: Raster, sc: Rect, rc: Rect): { x: number; y: number } {
  const perPx = Math.max(1, Math.max(sc.w, rc.w) / 240);
  const width = Math.ceil(Math.max(sc.w, rc.w) / perPx);
  const height = Math.ceil(Math.max(sc.h, rc.h) / perPx);
  const b = toPlane(rendered, rc, width, height, perPx);
  const a = toPlane(source, sc, width, height, perPx);
  const step = Math.max(1, Math.floor(Math.sqrt((width * height) / 6000)));
  // Contents line up at the top left or are centered, give or take a shadow.
  const centered = Math.round((sc.w - rc.w) / 2 / perPx);
  const near = Math.ceil(12 / perPx);
  let best = { cost: Infinity, dx: 0, dy: 0 };
  for (const start of new Set([0, centered])) {
    for (let dy = -near; dy <= near; dy++) {
      for (let dx = start - near; dx <= start + near; dx++) {
        const cost =
          (difference(b, a, 0, 0, width, height, dx, dy, step) + 0.01) *
          (1 + Math.hypot(dx - start, dy) * perPx * 0.06);
        if (cost < best.cost) best = { cost, dx, dy };
      }
    }
  }
  return { x: sc.x - rc.x + best.dx * perPx, y: sc.y - rc.y + best.dy * perPx };
}

export function compare(source: Raster, rendered: Raster, parts: MatchPart[]): MatchResult {
  const sc = contentBox(source);
  const rc = contentBox(rendered);
  const offset = align(source, rendered, sc, rc);
  // The area both contents cover, in rendered coordinates.
  const x = Math.min(rc.x, sc.x - offset.x);
  const y = Math.min(rc.y, sc.y - offset.y);
  const area: Rect = {
    x,
    y,
    w: Math.max(rc.x + rc.w, sc.x - offset.x + sc.w) - x,
    h: Math.max(rc.y + rc.h, sc.y - offset.y + sc.h) - y,
  };
  const perPx = Math.max(1, area.w / ANALYSIS_WIDTH);
  const width = Math.ceil(area.w / perPx);
  const height = Math.ceil(area.h / perPx);
  const a = toPlane(
    source,
    { ...area, x: area.x + offset.x, y: area.y + offset.y },
    width,
    height,
    perPx,
  );
  const b = toPlane(rendered, area, width, height, perPx);

  const score = Math.round(100 * clamp(regionSimilarity(b, a, 0, 0, width, height), 0, 1));

  const results = parts.map((part): PartResult => {
    const base = {
      index: part.index,
      dx: 0,
      dy: 0,
      scale: 1,
      source: part.box,
      rendered: part.rect,
    };
    const rect = part.rect;
    if (!rect || rect.w < 1 || rect.h < 1) {
      return { ...base, rendered: null, status: 'unlinked', similarity: 0 };
    }
    if (parts.some((p) => p !== part && p.rect && contains(rect, p.rect))) {
      return { ...base, status: 'group', similarity: 1 };
    }

    // A little padding keeps the element's edges in view.
    const x0 = clamp(Math.floor((rect.x - area.x) / perPx) - 2, 0, width - 1);
    const y0 = clamp(Math.floor((rect.y - area.y) / perPx) - 2, 0, height - 1);
    const x1 = clamp(Math.ceil((rect.x + rect.w - area.x) / perPx) + 2, x0 + 1, width);
    const y1 = clamp(Math.ceil((rect.y + rect.h - area.y) / perPx) + 2, y0 + 1, height);
    const w = x1 - x0;
    const h = y1 - y0;
    const target = crop(b, x0, y0, w, h, 1);
    const step = Math.max(1, Math.floor(Math.sqrt((w * h) / 250)));
    const reach = Math.round(clamp(0.12 * Math.max(width, height), 12, 60));
    // The place the model pointed at, by its center.
    const guess = {
      x: (part.box.x + part.box.w / 2 - offset.x - area.x) / perPx,
      y: (part.box.y + part.box.h / 2 - offset.y - area.y) / perPx,
    };

    /** Finds the best place for the element in the screenshot at one scale. */
    const locate = (scale: number) => {
      const fromX = x0 + (w - w * scale) / 2;
      const fromY = y0 + (h - h * scale) / 2;
      const costAt = (dx: number, dy: number) =>
        mismatch(target, a, fromX + dx, fromY + dy, scale, step) + Math.hypot(dx, dy) * 0.001;
      let best = { cost: costAt(0, 0), dx: 0, dy: 0 };
      const tryAt = (dx: number, dy: number) => {
        const cost = costAt(dx, dy);
        if (cost < best.cost) best = { cost, dx, dy };
      };
      for (let dy = -reach; dy <= reach; dy += 2) {
        for (let dx = -reach; dx <= reach; dx += 2) tryAt(dx, dy);
      }
      const gx = Math.round(guess.x - (x0 + w / 2));
      const gy = Math.round(guess.y - (y0 + h / 2));
      for (let dy = -12; dy <= 12; dy += 2) {
        for (let dx = -12; dx <= 12; dx += 2) tryAt(gx + dx, gy + dy);
      }
      // The model often boxes a whole row while only its text is visible, so look along the row.
      const spare = Math.round(part.box.w / perPx - w * scale) / 2;
      for (let dy = -6; dy <= 6; dy += 2) {
        for (let dx = -spare; dx <= spare; dx += 2) tryAt(gx + Math.round(dx), gy + dy);
      }
      const rough = best;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) tryAt(rough.dx + dx, rough.dy + dy);
      }
      const region = crop(a, fromX + best.dx, fromY + best.dy, w, h, scale);
      return { ...best, scale, similarity: regionSimilarity(target, region, 0, 0, w, h) };
    };

    const inPlace = regionSimilarity(target, crop(a, x0, y0, w, h, 1), 0, 0, w, h);
    let found = locate(1);
    const off = Math.hypot(found.dx, found.dy) * perPx;
    if (off < MOVE_PX || found.similarity - inPlace < MOVE_GAIN) {
      const similarity = Math.max(inPlace, off < MOVE_PX ? found.similarity : 0);
      found = { ...found, dx: 0, dy: 0, similarity };
    }
    if (found.similarity < SURE) {
      for (const scale of SCALES) {
        const other = locate(scale);
        if (other.similarity > found.similarity + MOVE_GAIN) found = other;
      }
    }
    const dx = Math.round(-found.dx * perPx);
    const dy = Math.round(-found.dy * perPx);
    const sw = rect.w * found.scale;
    const sh = rect.h * found.scale;
    if (found.similarity < SAME) {
      if (found.similarity < SEEN) {
        return { ...base, status: 'different', similarity: found.similarity };
      }
      // Recognizable but not the same: the pixels say where it is. The width is a guess, and
      // the narrower one is less likely to run into the neighbors.
      const width = Math.min(part.box.w, sw);
      const source = {
        x: rect.x + offset.x - dx + (rect.w - width) / 2,
        y: rect.y + offset.y - dy + (rect.h - sh) / 2,
        w: width,
        h: sh,
      };
      return { ...base, status: 'different', similarity: found.similarity, source };
    }
    return {
      index: part.index,
      status: found.scale !== 1 ? 'resized' : dx || dy ? 'moved' : 'match',
      dx,
      dy,
      scale: found.scale,
      similarity: found.similarity,
      rendered: rect,
      source: {
        x: rect.x + offset.x - dx + (rect.w - sw) / 2,
        y: rect.y + offset.y - dy + (rect.h - sh) / 2,
        w: sw,
        h: sh,
      },
    };
  });

  settleGroups(results);
  return { score, offset, sourceContent: sc, renderedContent: rc, parts: results };
}

const isLocated = (p: PartResult) =>
  p.status === 'match' || p.status === 'moved' || p.status === 'resized';

const median = (values: number[]) => values.sort((a, b) => a - b)[values.length >> 1];

/**
 * When everything inside a container is off by the same amount, the container moved and its
 * contents did not. Reports that once, outermost container first.
 */
function settleGroups(results: PartResult[]): void {
  const area = (p: PartResult) => (p.rendered ? p.rendered.w * p.rendered.h : 0);
  const groups = results.filter((p) => p.status === 'group').sort((a, b) => area(b) - area(a));
  for (const group of groups) {
    const inside = results.filter(
      (p) => isLocated(p) && p.rendered && group.rendered && contains(group.rendered, p.rendered),
    );
    if (inside.length < 2) continue;
    const dx = median(inside.map((p) => p.dx));
    const dy = median(inside.map((p) => p.dy));
    const together = inside.filter((p) => Math.hypot(p.dx - dx, p.dy - dy) < MOVE_PX);
    if (Math.hypot(dx, dy) < MOVE_PX || together.length < inside.length * 0.6) continue;
    group.dx += dx;
    group.dy += dy;
    group.status = 'moved';
    for (const p of inside) {
      p.dx -= dx;
      p.dy -= dy;
      if (Math.hypot(p.dx, p.dy) >= MOVE_PX) {
        // It stayed put while everything around it moved.
        if (p.status === 'match') p.status = 'moved';
        continue;
      }
      p.dx = 0;
      p.dy = 0;
      if (p.status === 'moved') p.status = 'match';
    }
  }
}

/**
 * The size difference most elements share. When there is one, the screenshot's pixel density
 * was guessed wrong and the elements themselves are the right size.
 */
export function commonScale(m: MatchResult): number {
  const located = m.parts.filter(isLocated);
  if (located.length < 3) return 1;
  const scale = median(located.map((p) => p.scale));
  const share = located.filter((p) => Math.abs(p.scale - scale) < 0.1).length / located.length;
  return share >= 0.6 ? scale : 1;
}

/**
 * How many of the rendered parts came out right. A container is right when it did not move and
 * everything inside it is right, so the total never depends on how the parts were judged.
 */
export function countMatches(m: MatchResult): { matched: number; total: number } {
  const linked = m.parts.filter((p) => p.status !== 'unlinked');
  const isRight = (p: PartResult): boolean =>
    p.status === 'match' ||
    (p.status === 'group' &&
      linked.every(
        (q) =>
          q === p ||
          q.status === 'match' ||
          q.status === 'group' ||
          !(p.rendered && q.rendered && contains(p.rendered, q.rendered)),
      ));
  return { matched: linked.filter(isRight).length, total: linked.length };
}

/** Cuts a region out of a plane, reading it at another scale. */
function crop(p: Plane, x0: number, y0: number, w: number, h: number, scale: number): Plane {
  const px = new Float32Array(w * h * 3);
  for (let y = 0; y < h; y++) {
    const fy = clamp(y0 + y * scale, 0, p.height - 1);
    const sy = Math.floor(fy);
    const ty = fy - sy;
    const sy1 = Math.min(sy + 1, p.height - 1);
    for (let x = 0; x < w; x++) {
      const fx = clamp(x0 + x * scale, 0, p.width - 1);
      const sx = Math.floor(fx);
      const tx = fx - sx;
      const sx1 = Math.min(sx + 1, p.width - 1);
      for (let c = 0; c < 3; c++) {
        const top = p.px[(sy * p.width + sx) * 3 + c] * (1 - tx) + p.px[(sy * p.width + sx1) * 3 + c] * tx;
        const low = p.px[(sy1 * p.width + sx) * 3 + c] * (1 - tx) + p.px[(sy1 * p.width + sx1) * 3 + c] * tx;
        px[(y * w + x) * 3 + c] = top * (1 - ty) + low * ty;
      }
    }
  }
  return { px, width: w, height: h };
}

/**
 * How badly a cut-out fits a scaled region of `p`: 0 is identical, about 1 is unrelated.
 * Normalized by contrast, so a blank region is no better a home for text than other text.
 */
function mismatch(t: Plane, p: Plane, x0: number, y0: number, scale: number, step: number): number {
  let n = 0;
  let squares = 0;
  let sumT = 0;
  let sumP = 0;
  let sumTT = 0;
  let sumPP = 0;
  for (let y = 0; y < t.height; y += step) {
    const sy = clamp(Math.round(y0 + y * scale), 0, p.height - 1);
    for (let x = 0; x < t.width; x += step) {
      const sx = clamp(Math.round(x0 + x * scale), 0, p.width - 1);
      const i = (y * t.width + x) * 3;
      const j = (sy * p.width + sx) * 3;
      for (let c = 0; c < 3; c++) {
        const u = t.px[i + c];
        const v = p.px[j + c];
        squares += (u - v) * (u - v);
        sumT += u;
        sumP += v;
        sumTT += u * u;
        sumPP += v * v;
        n++;
      }
    }
  }
  if (!n) return 0;
  const meanT = sumT / n;
  const meanP = sumP / n;
  const spread = sumTT / n - meanT * meanT + (sumPP / n - meanP * meanP);
  return squares / n / (spread + (meanT - meanP) ** 2 + 4);
}

export interface CandidateSize {
  w: number;
  h: number;
}

/** Common screen widths, tried when shrinking a large screenshot has hidden its pixel density. */
const SCREEN_WIDTHS = { landscape: [1280, 1440, 1512, 1728, 1920], portrait: [375, 393, 430, 820] };

/** Logical sizes a screenshot may have been taken at, from its pixel size. */
export function candidateSizes(
  naturalWidth: number,
  naturalHeight: number,
  wasShrunk = false,
): CandidateSize[] {
  const widths = wasShrunk
    ? SCREEN_WIDTHS[naturalWidth >= naturalHeight ? 'landscape' : 'portrait']
    : [1, 1.5, 2, 3].map((ratio) => Math.round(naturalWidth / ratio));
  const sizes = widths.map((w) => ({ w, h: Math.round((naturalHeight * w) / naturalWidth) }));
  const usable = sizes.filter((s) => s.w >= 280 && s.w <= 1920);
  if (usable.length) return usable;
  const w = clamp(naturalWidth, 280, 1920);
  return [{ w, h: Math.max(1, Math.round((naturalHeight * w) / naturalWidth)) }];
}

/** Prefers the size whose content comes out as wide as the screenshot's. */
export function rankCandidate(m: MatchResult): number {
  const ratio = m.renderedContent.w / m.sourceContent.w;
  return m.score * Math.min(ratio, 1 / ratio);
}

/** One plain sentence about how a part differs, or null when it matches. */
export function describePart(p: PartResult): string | null {
  if (p.status === 'different') return 'looks different';
  if (p.status !== 'moved' && p.status !== 'resized') return null;
  const words: string[] = [];
  if (p.status === 'resized') {
    const percent = Math.round(Math.abs(1 / p.scale - 1) * 100);
    words.push(`about ${percent}% too ${p.scale < 1 ? 'big' : 'small'}`);
  }
  if (Math.abs(p.dy) >= 3) words.push(`${Math.abs(p.dy)} px too ${p.dy > 0 ? 'low' : 'high'}`);
  if (Math.abs(p.dx) >= 3) {
    words.push(`${Math.abs(p.dx)} px too far ${p.dx > 0 ? 'right' : 'left'}`);
  }
  return words.join(', ');
}

/** `[ymin, xmin, ymax, xmax]`, each 0 to 1000. */
export type Box = [number, number, number, number];

/** One rendering of the result, at one screen size. */
export interface Shot {
  size: CandidateSize;
  raster: Raster;
  /** Rendered rectangle of each traced element, keyed by detection index. */
  rects: Record<string, Rect>;
}

export interface Measured {
  /** The screen size the result is shown at. */
  size: CandidateSize;
  /** The size of the screenshot in the same units. */
  sourceSize: CandidateSize;
  match: MatchResult;
}

/** Works out which screen size fits, then judges every part. `sources` pairs with `shots`. */
export function measureShots(sources: Raster[], shots: Shot[], boxes: Box[]): Measured | null {
  let best: { rank: number; i: number } | null = null;
  for (let i = 0; i < shots.length; i++) {
    const rank = rankCandidate(compare(sources[i], shots[i].raster, []));
    if (!best || rank > best.rank) best = { rank, i };
  }
  if (!best) return null;
  const shot = shots[best.i];
  const judge = (source: Raster): Measured => {
    const parts = boxes.map(([y0, x0, y1, x1], index) => ({
      index,
      rect: shot.rects[index] ?? null,
      box: {
        x: (x0 / 1000) * source.width,
        y: (y0 / 1000) * source.height,
        w: ((x1 - x0) / 1000) * source.width,
        h: ((y1 - y0) / 1000) * source.height,
      },
    }));
    return {
      size: shot.size,
      sourceSize: { w: source.width, h: source.height },
      match: compare(source, shot.raster, parts),
    };
  };
  const first = judge(sources[best.i]);
  const width = shot.size.w / commonScale(first.match);
  const nearest = [...sources].sort(
    (a, b) => Math.abs(a.width - width) - Math.abs(b.width - width),
  )[0];
  if (nearest === sources[best.i] || Math.abs(nearest.width / width - 1) > 0.12) return first;
  const second = judge(nearest);
  return countMatches(second.match).matched > countMatches(first.match).matched ? second : first;
}
