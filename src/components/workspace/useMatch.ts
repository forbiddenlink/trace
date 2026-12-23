import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { useSandpack } from '@codesandbox/sandpack-react';
import {
  candidateSizes,
  type Box,
  type CandidateSize,
  type Measured,
  type Raster,
  type Shot,
} from '../../lib/match';
import { asProbeMessage, readShots, type ProbeRequest } from '../../lib/preview/measure';
import { MAX_IMAGE_SIDE } from '../../services/vision';

export type MatchState =
  | { phase: 'measuring'; last: Measured | null }
  | { phase: 'ready'; last: Measured }
  | { phase: 'unavailable'; last: Measured | null };

/** The preview loads React and Tailwind from the network before it can be measured. */
const TIMEOUT_MS = 20000;
/** Lets a burst of edits finish before measuring again. */
const SETTLE_MS = 700;

function rasterize(image: HTMLImageElement, { w, h }: CandidateSize): Raster {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('no canvas');
  ctx.imageSmoothingQuality = 'high';
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(image, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);
  return { data, width: w, height: h };
}

/** Runs the comparison in a worker. Resolves to null when it fails or is cancelled. */
function judge(
  image: HTMLImageElement,
  shots: Shot[],
  boxes: Box[],
  signal: AbortSignal,
): Promise<Measured | null> {
  return new Promise((resolve) => {
    const worker = new Worker(new URL('../../lib/match.worker.ts', import.meta.url), {
      type: 'module',
    });
    const finish = (measured: Measured | null) => {
      worker.terminate();
      resolve(measured);
    };
    worker.onmessage = (event: MessageEvent<Measured | null>) => finish(event.data);
    worker.onerror = () => finish(null);
    signal.addEventListener('abort', () => finish(null));
    const sources = shots.map((shot) => rasterize(image, shot.size));
    worker.postMessage(
      { sources, shots, boxes },
      [...sources, ...shots.map((shot) => shot.raster)].map((r) => r.data.buffer),
    );
  });
}

/**
 * Measures the live preview against the screenshot, again after every hand edit.
 * Must be used inside a SandpackProvider that is remounted for each new component.
 */
export function useMatch(
  frameRef: RefObject<HTMLElement | null>,
  imageUrl: string | null,
  boxes: Box[],
  onSelect: (index: number) => void,
): MatchState {
  const { listen } = useSandpack();
  const [state, setState] = useState<MatchState>({ phase: 'measuring', last: null });
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [probeReady, setProbeReady] = useState(false);
  const request = useRef<{ id: number; sizes: CandidateSize[] }>({ id: 0, sizes: [] });
  const timer = useRef(0);

  useEffect(() => {
    if (!imageUrl) return;
    let live = true;
    const img = new Image();
    img.onload = () => live && setImage(img);
    img.onerror = () => live && setState({ phase: 'unavailable', last: null });
    img.src = imageUrl;
    return () => {
      live = false;
    };
  }, [imageUrl]);

  const measure = useCallback(() => {
    const target = frameRef.current?.querySelector('iframe')?.contentWindow;
    if (!image || !target) return;
    const { naturalWidth, naturalHeight } = image;
    const sizes = candidateSizes(
      naturalWidth,
      naturalHeight,
      Math.max(naturalWidth, naturalHeight) === MAX_IMAGE_SIDE,
    );
    request.current = { id: request.current.id + 1, sizes };
    const message: ProbeRequest = { type: 'trace-measure', ...request.current };
    setState((s) => ({ phase: 'measuring', last: s.last }));
    target.postMessage(message, '*');
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(
      () => setState((s) => ({ phase: 'unavailable', last: s.last })),
      TIMEOUT_MS,
    );
  }, [frameRef, image]);

  useEffect(() => {
    let stopped = false;
    let judging: AbortController | null = null;
    const finish = (measured: Measured | null) =>
      setState((s) =>
        measured ? { phase: 'ready', last: measured } : { phase: 'unavailable', last: s.last },
      );
    const onMessage = (event: MessageEvent) => {
      const message = asProbeMessage(event.data);
      if (!message) return;
      if (event.source !== frameRef.current?.querySelector('iframe')?.contentWindow) return;
      if (message.type === 'trace-probe-ready') setProbeReady(true);
      else if (message.type === 'trace-probe-hover') {
        if (message.index !== null) onSelect(message.index);
      } else if (message.id === request.current.id) {
        window.clearTimeout(timer.current);
        const shots =
          message.type === 'trace-measured' && readShots(message.shots, request.current.sizes);
        if (!shots || !image) return finish(null);
        judging?.abort();
        const job = (judging = new AbortController());
        timer.current = window.setTimeout(() => job.abort(), TIMEOUT_MS);
        void judge(image, shots, boxes, job.signal).then((measured) => {
          if (stopped || message.id !== request.current.id) return;
          window.clearTimeout(timer.current);
          finish(measured);
        });
      }
    };
    window.addEventListener('message', onMessage);
    return () => {
      stopped = true;
      judging?.abort();
      window.removeEventListener('message', onMessage);
    };
  }, [frameRef, image, boxes, onSelect]);

  useEffect(() => {
    if (!image) return;
    // Covers a preview that never starts. A measurement replaces this timer.
    timer.current = window.setTimeout(
      () => setState((s) => ({ phase: 'unavailable', last: s.last })),
      TIMEOUT_MS,
    );
    return () => window.clearTimeout(timer.current);
  }, [image]);

  useEffect(() => {
    if (probeReady) measure();
  }, [probeReady, measure]);

  // Separate from the effect above: `listen` can change on a render of the provider, and
  // that must not start another measurement.
  useEffect(() => {
    if (!probeReady) return;
    let settle = 0;
    const stop = listen((msg) => {
      if (msg.type !== 'done') return;
      window.clearTimeout(settle);
      settle = window.setTimeout(measure, SETTLE_MS);
    });
    return () => {
      stop();
      window.clearTimeout(settle);
    };
  }, [probeReady, measure, listen]);

  return state;
}
