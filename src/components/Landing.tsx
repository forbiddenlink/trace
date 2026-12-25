import { useState, type RefObject } from 'react';
import { GALLERY_EXAMPLES, GALLERY_FAILURES, GALLERY_MATCH, type GalleryExample } from '../data/gallery';
import { cn } from '../lib/utils';

/** The example on the first screen. */
const PROOF_ID = 'login-form';

/** Best match first. */
const EXAMPLES = [...GALLERY_EXAMPLES].sort(
  (a, b) => (GALLERY_MATCH[b.id]?.score ?? 0) - (GALLERY_MATCH[a.id]?.score ?? 0),
);

const matchText = (id: string): string => {
  const match = GALLERY_MATCH[id];
  return match ? `${match.matched} of ${match.total} elements match` : 'Could not be measured';
};

/** What people see before they trace anything. */
export function Landing({
  isDragging,
  error,
  fileInputRef,
  onChooseFile,
  onTrySample,
  onFile,
  onLoadExample,
}: {
  isDragging: boolean;
  error: string | null;
  fileInputRef: RefObject<HTMLInputElement | null>;
  onChooseFile: () => void;
  onTrySample: () => void;
  onFile: (file: File) => void;
  onLoadExample: (example: GalleryExample) => void;
}) {
  const proof = GALLERY_EXAMPLES.find((example) => example.id === PROOF_ID);
  return (
    <div className="pb-12">
      {error && (
        <p
          className="mb-6 border border-pen bg-warm-white px-4 py-3 text-sm font-medium text-pen-text"
          role="alert"
        >
          {error}
        </p>
      )}

      <div className="grid gap-x-14 gap-y-12 lg:grid-cols-[minmax(0,1fr)_29rem] lg:pt-4">
        <div className="flex flex-col">
          <h1
            tabIndex={-1}
            className="max-w-[13ch] text-[clamp(2.4rem,5.2vw,4.25rem)] font-bold leading-[1.02] tracking-[-0.03em] text-ink outline-none text-balance"
          >
            Trace any screenshot into live React.
          </h1>
          <p className="mt-5 max-w-[46ch] text-lg leading-relaxed text-graphite">
            Get a component you can edit and download, and see which elements match your
            screenshot and which are off.
          </p>

          <div
            className={cn(
              'mt-8 flex flex-1 flex-col justify-center border-2 border-dashed px-6 py-8 transition-colors md:px-9',
              isDragging ? 'border-compass bg-compass/10' : 'border-compass/50 bg-warm-white',
            )}
          >
            <p className="font-display text-2xl font-bold text-ink">
              {isDragging ? 'Release to trace it' : 'Drop a screenshot here'}
            </p>
            <p className="mt-2 text-graphite">Or paste one with Cmd or Ctrl plus V.</p>
            <div className="mt-6 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={onChooseFile}
                className="min-h-11 rounded bg-compass px-6 font-display text-base font-bold text-white hover:bg-compass-dark focus:outline-none focus:ring-2 focus:ring-compass/40 focus:ring-offset-2"
              >
                Choose file
              </button>
              <button
                type="button"
                onClick={onTrySample}
                className="min-h-11 rounded border border-line-strong px-5 font-display text-base font-bold text-ink hover:bg-ink/5 focus:outline-none focus:ring-2 focus:ring-compass/40"
              >
                Try a live sample
              </button>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                // Clear it so picking the same file again still fires a change.
                e.target.value = '';
                if (file) onFile(file);
              }}
            />
            <p className="mt-6 max-w-[52ch] text-sm text-muted">
              Your screenshot is sent to Google Gemini to generate the component. Google may use it
              to improve its products, and people there may see it, so leave out anything private.
              Trace does not keep a copy.
            </p>
          </div>
        </div>

        {proof && <Proof example={proof} onOpen={() => onLoadExample(proof)} />}
      </div>

      <section className="mt-20 md:mt-28" aria-labelledby="examples">
        <h2 id="examples" className="text-3xl font-bold tracking-tight text-ink">
          How close the first try gets
        </h2>
        <p className="mt-3 max-w-[60ch] leading-relaxed text-graphite">
          These are real saved results, including the weak ones. Trace counts an element as a match
          only when its place, size and look agree with the screenshot. Open one to see each
          difference and fix it. Measured on a Mac: other systems draw text in different fonts, so
          you may see fewer matches.
        </p>
        <ul className="mt-8 grid gap-x-6 gap-y-10 sm:grid-cols-2 xl:grid-cols-4">
          {EXAMPLES.map((example) => (
            <li key={example.id}>
              <button
                type="button"
                onClick={() => onLoadExample(example)}
                className="group flex w-full flex-col text-left focus:outline-none focus:ring-2 focus:ring-compass/40 focus:ring-offset-4 focus:ring-offset-parchment"
              >
                <img
                  src={example.thumbnail}
                  alt={`${example.title} example`}
                  loading="lazy"
                  className="h-60 w-full bg-white object-contain p-3 shadow-sm transition-shadow group-hover:shadow-lg"
                />
                <span className="mt-4 font-display text-lg font-bold text-ink group-hover:text-compass">
                  {example.title}
                </span>
                <span className="mt-0.5 text-graphite">{matchText(example.id)}</span>
              </button>
            </li>
          ))}
        </ul>
        {GALLERY_FAILURES.length > 0 && (
          <p className="mt-10 text-graphite">
            No component came back for: {GALLERY_FAILURES.map((f) => f.title).join(', ')}.
          </p>
        )}
      </section>
    </div>
  );
}

/**
 * A real screenshot over the real component made from it, lined up the way the match was
 * measured. Drag anywhere on it to move the edge between the two.
 */
function Proof({ example, onOpen }: { example: GalleryExample; onOpen: () => void }) {
  // Null until someone drags, so the opening sweep can play.
  const [cut, setCut] = useState<number | null>(null);
  const match = GALLERY_MATCH[example.id];
  if (!match) return null;
  const { size, source } = match;
  const x = (value: number) => `${(value / size.w) * 100}%`;
  const y = (value: number) => `${(value / size.h) * 100}%`;
  return (
    <figure className="mx-auto w-full max-w-[29rem]">
      <div className="mb-2 flex justify-between font-display text-sm font-bold text-ink">
        <span>Screenshot</span>
        <span>Component</span>
      </div>
      <div
        className={cn('relative overflow-hidden bg-white shadow-lg', cut === null && 'proof-sweep')}
        style={{
          aspectRatio: `${size.w} / ${size.h}`,
          ...(cut === null ? {} : { '--cut': `${cut}%` }),
        }}
      >
        <img
          src={`/examples/${example.id}-result.png`}
          alt={`The React component Trace made from the ${example.title.toLowerCase()} screenshot`}
          className="absolute inset-0 h-full w-full"
        />
        <div className="proof-source absolute inset-0">
          <img
            src={example.thumbnail}
            alt={`The original ${example.title.toLowerCase()} screenshot`}
            className="absolute max-w-none"
            style={{ left: x(source.x), top: y(source.y), width: x(source.w), height: y(source.h) }}
          />
        </div>
        <input
          type="range"
          min={0}
          max={100}
          value={cut ?? 50}
          onChange={(e) => setCut(Number(e.target.value))}
          aria-label="How much of the screenshot covers the component"
          className="peer absolute inset-0 h-full w-full cursor-ew-resize opacity-0"
        />
        <span
          aria-hidden="true"
          className="proof-edge pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 bg-compass peer-focus-visible:ring-4 peer-focus-visible:ring-compass/40"
        >
          <span className="absolute left-1/2 top-1/2 h-10 w-10 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-compass bg-white">
            <svg
              viewBox="0 0 40 40"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              className="h-full w-full text-compass"
            >
              <path d="M16 14l-6 6 6 6M24 14l6 6-6 6" />
            </svg>
          </span>
        </span>
      </div>
      <figcaption className="mt-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <span className="font-display text-xl font-bold text-ink">{matchText(example.id)}</span>
        <button
          type="button"
          onClick={onOpen}
          className="min-h-11 font-semibold text-compass underline underline-offset-4 hover:text-compass-dark focus:outline-none focus:ring-2 focus:ring-compass/40"
        >
          See every difference
        </button>
      </figcaption>
    </figure>
  );
}
