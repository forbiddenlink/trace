/**
 * Pre-baked Screenshot Studio examples.
 *
 * Each entry pairs a sample input screenshot (served from /examples/<id>.png)
 * with the FULL generation result captured once at author time by running the
 * real Gemini pipeline (see scripts/build-gallery.mjs). The app loads these
 * cached results directly into the result view — NO network call, NO API key —
 * so the gallery works even with zero credentials or a dead Gemini quota.
 *
 * Regenerate with: pnpm gallery
 */
import galleryData from './gallery.json';
import failureData from './gallery-failures.json';
import matchData from './gallery-match.json';

export interface GalleryDetection {
  label: string;
  componentName: string;
  variant?: string;
  /** [ymin, xmin, ymax, xmax] normalized 0-1000 (y first). Absent on pre-box cached results. */
  box?: number[];
}

export interface GalleryGenResult {
  detections: GalleryDetection[];
  jsx: string;
  componentsUsed: string[];
  notes: string;
  repairs?: number;
}

export interface GalleryExample {
  id: string;
  title: string;
  /** Path under /public, served statically (e.g. /examples/pricing-card.png). */
  thumbnail: string;
  result: GalleryGenResult;
}

export const GALLERY_EXAMPLES: GalleryExample[] = galleryData as GalleryExample[];

/** How one example measured against its screenshot. Written by `pnpm measure`. */
export interface GalleryMatch {
  matched: number;
  total: number;
  /** 0 to 100. */
  score: number;
  /** The result, in CSS pixels. */
  size: { w: number; h: number };
  /** Where the screenshot lies over the result when the two are lined up. */
  source: { x: number; y: number; w: number; h: number };
  differences: { label: string; verdict: string }[];
}

export const GALLERY_MATCH: Record<string, GalleryMatch | undefined> = matchData;

/** Example screens the model could not turn into a component. Written by `pnpm gallery`. */
export const GALLERY_FAILURES: { id: string; title: string }[] = failureData;
