import type { SavedResult } from '../../lib/saved-trace';

export interface Version<Result extends SavedResult = SavedResult> {
  label: string;
  result: Result;
  /** Includes hand edits made while this version was open. */
  code: string;
  /** Filled in once the version has been measured. */
  matched?: { matched: number; total: number };
}

export interface History<Result extends SavedResult = SavedResult> {
  versions: Version<Result>[];
  current: number;
}

const MAX_VERSIONS = 20;

/** Saves the code on screen into the open version. */
export function keepEdits<R extends SavedResult>(history: History<R>, code: string): History<R> {
  if (history.versions[history.current]?.code === code) return history;
  return {
    ...history,
    versions: history.versions.map((v, i) => (i === history.current ? { ...v, code } : v)),
  };
}

/** Adds a version and opens it. Past the limit the oldest goes, but never the first trace. */
export function addVersion<R extends SavedResult>(
  history: History<R>,
  version: Version<R>,
): History<R> {
  const versions = [...history.versions, version];
  if (versions.length > MAX_VERSIONS) versions.splice(1, 1);
  return { versions, current: versions.length - 1 };
}
