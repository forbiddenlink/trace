/**
 * Keeps the current trace for this browser tab, so a refresh or Back does not lose it.
 * sessionStorage only: nothing outlives the tab.
 */
const KEY = 'trace-current';

export interface SavedTrace<Result> {
  imageUrl: string;
  result: Result;
  code: string;
}

export function saveTrace<Result>(trace: SavedTrace<Result>): void {
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify(trace));
  } catch {
    // Over quota or blocked. Drop the older copy so a refresh never restores stale work.
    clearTrace();
  }
}

export function loadTrace<Result extends { detections: unknown[] }>(): SavedTrace<Result> | null {
  try {
    const raw = window.sessionStorage.getItem(KEY);
    if (!raw) return null;
    const saved = JSON.parse(raw) as Partial<SavedTrace<Result>>;
    if (
      typeof saved.imageUrl !== 'string' ||
      typeof saved.code !== 'string' ||
      saved.code === '' ||
      !Array.isArray(saved.result?.detections)
    ) {
      return null;
    }
    return saved as SavedTrace<Result>;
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
