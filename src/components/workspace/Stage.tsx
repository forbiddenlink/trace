import { useLayoutEffect, useRef, type ReactNode, type RefObject } from 'react';
import { SandpackPreview } from '@codesandbox/sandpack-react';
import type { CandidateSize, Rect } from '../../lib/match';
import { cn } from '../../lib/utils';
import { verdict, type TracedPart } from './parts';

const place = (r: Rect, scale: number) => ({
  left: r.x * scale,
  top: r.y * scale,
  width: r.w * scale,
  height: r.h * scale,
});

const tone = (part: TracedPart) => (part.difference ? 'border-pen' : 'border-compass');

/** Invisible buttons over the screenshot, one per traced element. */
export function SourceTargets({
  parts,
  scale,
  active,
  onSelect,
}: {
  parts: TracedPart[];
  scale: number;
  active: number | null;
  onSelect: (index: number) => void;
}) {
  // Largest first, so a button inside a card stays on top of the card.
  const ordered = [...parts].sort((a, b) => b.source.w * b.source.h - a.source.w * a.source.h);
  return ordered.map((part) => (
    <button
      key={part.index}
      type="button"
      data-testid="trace-target"
      aria-label={`${part.label}: ${verdict(part)}`}
      aria-pressed={active === part.index}
      onPointerEnter={() => onSelect(part.index)}
      onFocus={() => onSelect(part.index)}
      onClick={() => onSelect(part.index)}
      style={place(part.source, scale)}
      className={cn(
        'absolute rounded-[1px] border focus:outline-none',
        active === part.index
          ? cn('border-2', tone(part))
          : part.difference
            ? 'border-dashed border-pen/50'
            : 'border-transparent',
      )}
    />
  ));
}

/**
 * The live component at the size it was measured at, scaled to fit. The preview inside is
 * never unmounted or resized by a view change, because that would restart it.
 */
export function ResultFrame({
  frameRef,
  size,
  scale,
  active,
  hidden,
  children,
}: {
  frameRef: RefObject<HTMLDivElement | null>;
  size: CandidateSize;
  scale: number;
  active: TracedPart | null;
  hidden: boolean;
  /** Drawn over the preview, in its coordinates. */
  children?: ReactNode;
}) {
  return (
    <div
      ref={frameRef}
      className={cn(
        'relative overflow-hidden bg-white shadow-md',
        hidden && 'invisible absolute left-0 top-0 -z-10',
      )}
      style={{ width: size.w * scale, height: size.h * scale }}
    >
      <div
        className="absolute left-0 top-0 origin-top-left"
        style={{ width: size.w, height: size.h, transform: `scale(${scale})` }}
      >
        <SandpackPreview
          showSandpackErrorOverlay
          showOpenInCodeSandbox={false}
          showRefreshButton={false}
          style={{ height: size.h }}
        />
        {children}
      </div>
      {active?.rendered && (
        <div
          data-testid="trace-result-outline"
          className={cn('pointer-events-none absolute rounded-[1px] border-2', tone(active))}
          style={place(active.rendered, scale)}
        />
      )}
    </div>
  );
}

/** The screenshot laid over the live result, cut off at the slider. */
export function OverlayImage({
  imageUrl,
  sourceSize,
  offset,
  width,
  cut,
}: {
  imageUrl: string;
  sourceSize: CandidateSize;
  offset: { x: number; y: number };
  /** Width of the result, which the slider spans. */
  width: number;
  /** 0 to 100. */
  cut: number;
}) {
  const edge = (cut / 100) * width;
  return (
    <div
      data-testid="trace-overlay"
      className="pointer-events-none absolute inset-0 overflow-hidden"
    >
      <div
        className="absolute inset-0 overflow-hidden"
        style={{ clipPath: `inset(0 ${width - edge}px 0 0)` }}
      >
        <img
          src={imageUrl}
          alt=""
          className="absolute max-w-none"
          style={{ left: -offset.x, top: -offset.y, width: sourceSize.w, height: sourceSize.h }}
        />
      </div>
      <div className="absolute inset-y-0 w-0.5 -translate-x-1/2 bg-pen" style={{ left: edge }} />
    </div>
  );
}

/** One line from an element in the screenshot to the element it became. */
export function LinkLine({
  part,
  scale,
  stageRef,
  sourceRef,
  resultRef,
}: {
  part: TracedPart;
  scale: number;
  stageRef: RefObject<HTMLElement | null>;
  sourceRef: RefObject<HTMLElement | null>;
  resultRef: RefObject<HTMLElement | null>;
}) {
  const path = useRef<SVGPathElement>(null);
  const { source, rendered } = part;
  useLayoutEffect(() => {
    const stage = stageRef.current?.getBoundingClientRect();
    const from = sourceRef.current?.getBoundingClientRect();
    const to = resultRef.current?.getBoundingClientRect();
    if (!stage || !from || !to || !rendered || !path.current) return;
    const x1 = from.left - stage.left + (source.x + source.w) * scale;
    const y1 = from.top - stage.top + (source.y + source.h / 2) * scale;
    const x2 = to.left - stage.left + rendered.x * scale;
    const y2 = to.top - stage.top + (rendered.y + rendered.h / 2) * scale;
    const gap = (from.right + to.left) / 2 - stage.left;
    path.current.setAttribute('d', `M${x1} ${y1}H${gap}V${y2}H${x2}`);
  });
  if (!rendered) return null;
  return (
    <svg
      aria-hidden="true"
      data-testid="trace-link"
      className="pointer-events-none absolute inset-0 z-10 hidden h-full w-full lg:block"
    >
      <path
        ref={path}
        fill="none"
        strokeWidth={2}
        className={part.difference ? 'stroke-pen' : 'stroke-compass'}
      />
    </svg>
  );
}
