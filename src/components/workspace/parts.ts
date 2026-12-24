import { describePart, type MatchResult, type PartResult, type Rect } from '../../lib/match';

export interface TracedPart {
  index: number;
  label: string;
  status: PartResult['status'];
  /** How it differs, or null when it matches or cannot be judged. */
  difference: string | null;
  source: Rect;
  rendered: Rect | null;
}

export function tracedParts(labels: string[], match: MatchResult): TracedPart[] {
  return match.parts.map((p) => ({
    index: p.index,
    label: labels[p.index] ?? `Element ${p.index + 1}`,
    status: p.status,
    difference: describePart(p),
    source: p.source,
    rendered: p.rendered,
  }));
}

/** What the readout says about one part. */
export function verdict(part: TracedPart): string {
  if (part.difference) return part.difference;
  if (part.status === 'unlinked') return 'not linked to an element in the result';
  if (part.status === 'group') return 'a container, judged by what is inside it';
  return 'matches';
}

/** The refine request that lists every measured difference. Empty when there are none. */
export function fixRequest(parts: TracedPart[]): string {
  const lines = parts
    .filter((p) => p.difference)
    .map((p) => `- ${p.label} (data-trace="${p.index}"): ${p.difference}`);
  if (!lines.length) return '';
  return [
    'Make these elements match the screenshot. Each line says how the current result differs from it:',
    ...lines,
  ]
    .join('\n')
    .slice(0, 4000);
}
