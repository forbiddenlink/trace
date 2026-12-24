/**
 * Keeps the current trace for this browser tab, so a refresh or Back does not lose it.
 * sessionStorage only: nothing outlives the tab.
 */
const KEY = 'trace-current';

export interface SavedResult {
  detections: unknown[];
}

export interface SavedTrace<Result, Version = unknown> {
  imageUrl: string;
  result: Result;
  code: string;
  history?: { versions: Version[]; current: number };
}

export function saveTrace<Result, Version>(trace: SavedTrace<Result, Version>): void {
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify(trace));
  } catch {
    // Over quota or blocked. Drop the older copy so a refresh never restores stale work.
    clearTrace();
  }
}

function isHistory(history: unknown): boolean {
  if (!history || typeof history !== 'object') return false;
  const { versions, current } = history as { versions?: unknown; current?: unknown };
  return (
    Array.isArray(versions) &&
    typeof current === 'number' &&
    current in versions &&
    versions.every(
      (v) =>
        typeof v?.label === 'string' &&
        typeof v.code === 'string' &&
        Array.isArray(v.result?.detections),
    )
  );
}

export function loadTrace<Result extends SavedResult, Version = unknown>(): SavedTrace<
  Result,
  Version
> | null {
  try {
    const raw = window.sessionStorage.getItem(KEY);
    if (!raw) return null;
    const saved = JSON.parse(raw) as Partial<SavedTrace<Result, Version>>;
    if (
      typeof saved.imageUrl !== 'string' ||
      typeof saved.code !== 'string' ||
      saved.code === '' ||
      !Array.isArray(saved.result?.detections)
    ) {
      return null;
    }
    // The component is still worth restoring without its history.
    if (!isHistory(saved.history)) delete saved.history;
    return saved as SavedTrace<Result, Version>;
  } catch {
    return null;
  }
}

export function clearTrace(): void {
  try {
    window.sessionStorage.removeItem(KEY);
  } catch {
    // Storage blocked: nothing was saved either.
  }
}
