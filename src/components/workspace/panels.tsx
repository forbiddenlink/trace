import type { RefObject } from 'react';
import { cn } from '../../lib/utils';
import type { TracedPart } from './parts';
import type { History } from './versions';

const PRIMARY =
  'min-h-10 rounded bg-compass px-4 text-sm font-semibold text-white hover:bg-compass-dark focus:outline-none focus:ring-2 focus:ring-compass/40 disabled:cursor-not-allowed disabled:opacity-50';

/** Every element that differs from the screenshot, and nothing that does not. */
export function DifferencesPanel({
  parts,
  measured,
  busy,
  active,
  onSelect,
  onRefine,
  onFixAll,
}: {
  parts: TracedPart[];
  measured: boolean;
  busy: boolean;
  active: number | null;
  onSelect: (index: number) => void;
  onRefine: (part: TracedPart) => void;
  onFixAll: () => void;
}) {
  const different = parts.filter((p) => p.difference);
  const unlinked = parts.filter((p) => p.status === 'unlinked').length;
  return (
    <section aria-labelledby="differences-heading">
      <h2 id="differences-heading" className="font-display text-lg font-bold text-ink">
        Differences
      </h2>
      {!measured ? (
        <p className="mt-2 text-sm text-graphite">They appear here once the result is measured.</p>
      ) : (
        <>
          {different.length === 0 ? (
            <p className="mt-2 text-sm text-graphite">
              {parts.length === unlinked
                ? 'Nothing in this result could be linked to the screenshot.'
                : 'Every linked element matches the screenshot.'}
            </p>
          ) : (
            <>
              <ul className="mt-2 divide-y divide-line-soft">
                {different.map((part) => (
                  <li
                    key={part.index}
                    onPointerEnter={() => onSelect(part.index)}
                    className={cn(
                      '-mx-2 flex items-center justify-between gap-3 px-2 py-1.5',
                      active === part.index && 'bg-ink/5',
                    )}
                  >
                    <span className="text-sm">
                      <span className="font-medium text-ink">{part.label}</span>{' '}
                      <span className="text-pen-text">{part.difference}</span>
                    </span>
                    <button
                      type="button"
                      disabled={busy}
                      aria-label={`Fix ${part.label}`}
                      onFocus={() => onSelect(part.index)}
                      onClick={() => onRefine(part)}
                      className="min-h-8 flex-shrink-0 rounded px-2 text-sm font-semibold text-compass hover:bg-compass/10 focus:outline-none focus:ring-2 focus:ring-compass/40 disabled:opacity-50"
                    >
                      Fix
                    </button>
                  </li>
                ))}
              </ul>
              <button type="button" disabled={busy} onClick={onFixAll} className={cn(PRIMARY, 'mt-4')}>
                Fix these differences
              </button>
            </>
          )}
          {unlinked > 0 && different.length + unlinked < parts.length && (
            <p className="mt-3 text-sm text-muted">
              {unlinked} more {unlinked === 1 ? 'element has' : 'elements have'} no link to the
              result, so {unlinked === 1 ? 'it was' : 'they were'} not judged.
            </p>
          )}
        </>
      )}
    </section>
  );
}

/** Describe a change, and go back to any earlier version. */
export function RefinePanel({
  inputRef,
  instruction,
  onInstruction,
  onSubmit,
  busy,
  history,
  onOpen,
  notes,
}: {
  inputRef: RefObject<HTMLTextAreaElement | null>;
  instruction: string;
  onInstruction: (text: string) => void;
  onSubmit: () => void;
  busy: boolean;
  history: History;
  onOpen: (index: number) => void;
  notes: string;
}) {
  return (
    <section aria-labelledby="refine-heading">
      <h2 id="refine-heading" className="font-display text-lg font-bold text-ink">
        Refine
      </h2>
      <textarea
        ref={inputRef}
        value={instruction}
        onChange={(e) => onInstruction(e.target.value)}
        onKeyDown={(e) => {
          // Cmd/Ctrl+Enter submits; plain Enter keeps a newline.
          if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
            e.preventDefault();
            onSubmit();
          }
        }}
        rows={3}
        maxLength={4000}
        aria-label="Describe a change"
        disabled={busy}
        placeholder="Describe a change, e.g. make the primary button green"
        className="mt-2 w-full resize-y rounded border border-line-strong bg-white px-3 py-2 text-base text-ink placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-compass/40 disabled:opacity-60 sm:text-sm"
      />
      <button
        type="button"
        disabled={busy || !instruction.trim()}
        onClick={onSubmit}
        className={cn(PRIMARY, 'mt-2')}
      >
        {busy ? 'Refining…' : 'Refine'}
      </button>

      {history.versions.length > 1 && (
        <>
          <h3 className="mt-6 text-sm font-semibold text-ink">Versions</h3>
          <ol className="mt-1 divide-y divide-line-soft">
            {history.versions.map((version, i) => (
              <li key={i}>
                <button
                  type="button"
                  disabled={busy}
                  aria-current={i === history.current ? 'true' : undefined}
                  onClick={() => onOpen(i)}
                  className={cn(
                    '-mx-2 flex min-h-10 w-[calc(100%+1rem)] items-center justify-between gap-3 px-2 text-left text-sm focus:outline-none focus:ring-2 focus:ring-compass/40 disabled:opacity-60',
                    i === history.current ? 'bg-ink/5 font-semibold text-ink' : 'text-graphite hover:bg-ink/5',
                  )}
                >
                  <span className="truncate">{version.label}</span>
                  {version.matched && (
                    <span className="flex-shrink-0 tabular-nums">
                      {version.matched.matched} of {version.matched.total} match
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ol>
        </>
      )}

      {notes && (
        <details className="mt-6 text-sm text-graphite">
          <summary className="cursor-pointer font-semibold text-ink">Notes from the model</summary>
          <p className="mt-1 leading-relaxed">{notes}</p>
        </details>
      )}
    </section>
  );
}
