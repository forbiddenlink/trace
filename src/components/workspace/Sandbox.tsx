import { useEffect, useState, type ReactNode, type RefObject } from 'react';
import {
  SandpackCodeEditor,
  SandpackLayout,
  SandpackPreview,
  SandpackProvider,
  UnstyledOpenInCodeSandboxButton,
  useSandpack,
  type CodeEditorRef,
} from '@codesandbox/sandpack-react';
import type { Box, CandidateSize } from '../../lib/match';
import {
  computeA11yScore,
  parseA11yConsoleLog,
  scoreBand,
  type A11yViolation,
} from '../../lib/preview/a11y';
import { SANDPACK_DEPENDENCIES } from '../../lib/preview/sandpack-dependencies';
import { cn } from '../../lib/utils';
import type { TracedPart } from './parts';
import { ResultFrame } from './Stage';
import { useMatch, type MatchState } from './useMatch';

/** Module-level because a new object resets the sandbox. */
const SANDPACK_SETUP = { dependencies: SANDPACK_DEPENDENCIES };

/** Sandpack starts when its layout scrolls into view. Only that is wanted, not its frame. */
const PLAIN_LAYOUT = { display: 'block', position: 'relative', border: 0, background: 'none' } as const;

/**
 * Invisible child of SandpackProvider that listens for Sandpack compile/runtime errors
 * and surfaces an "Ask Trace to fix it" affordance that triggers a targeted repair.
 */
function SandpackErrorWatcher({
  onFix,
  isFixing,
}: {
  onFix: (errorMessage: string) => void;
  isFixing: boolean;
}) {
  const { listen } = useSandpack();
  const [runtimeError, setRuntimeError] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = listen((msg) => {
      // Sandpack emits action:'show-error' (compile/transform) and
      // type:'action' with action:'show-error', plus 'console' error events.
      if (msg.type === 'action' && msg.action === 'show-error') {
        const message = [msg.title, msg.message].filter(Boolean).join(': ');
        setRuntimeError(message || 'The generated code threw a runtime error.');
      } else if (msg.type === 'success' || msg.type === 'start') {
        // A successful (re)compile clears the prior error banner.
        setRuntimeError(null);
      }
    });
    return unsubscribe;
  }, [listen]);

  if (!runtimeError) return null;

  return (
    <div
      className="flex flex-col gap-2 border-t-hair border-compass/40 bg-compass/[0.06] px-4 py-3"
      role="alert"
    >
      <span className="annotate text-compass">preview error</span>
      <p className="text-xs font-mono text-graphite line-clamp-3 whitespace-pre-wrap">{runtimeError}</p>
      <button
        type="button"
        disabled={isFixing}
        onClick={() => onFix(runtimeError)}
        className="self-start px-3 py-1.5 rounded bg-compass text-white text-xs font-display font-semibold hover:bg-compass-dark focus:outline-none focus:ring-2 focus:ring-compass/40 disabled:opacity-60"
      >
        {isFixing ? 'Tracing the fix…' : 'Ask Trace to fix it'}
      </button>
    </div>
  );
}

/** Accessibility check state: what the in-iframe axe runner reported (or didn't). */
type A11yState =
  | { phase: 'pending' }
  | { phase: 'unavailable'; reason?: string }
  | { phase: 'ready'; score: number; violations: A11yViolation[] };

/**
 * Accessibility score badge + collapsible violations list + "Fix accessibility" action.
 * Listens for `trace-a11y` console messages from the Sandpack iframe (keyed to the current
 * jsx so a re-render re-runs the check and the score visibly re-computes).
 */
function A11yScore({
  jsx,
  onFix,
  isFixing,
}: {
  jsx: string;
  onFix: (violations: A11yViolation[]) => void;
  isFixing: boolean;
}) {
  const { listen } = useSandpack();
  const [state, setState] = useState<A11yState>({ phase: 'pending' });
  const [expanded, setExpanded] = useState(false);

  // New jsx → reset and start waiting for a fresh result. Done during render via
  // previous-prop tracking (React's documented pattern) rather than in an effect,
  // so the reset lands before paint without a cascading-render warning.
  const [prevJsx, setPrevJsx] = useState(jsx);
  if (prevJsx !== jsx) {
    setPrevJsx(jsx);
    setState({ phase: 'pending' });
    setExpanded(false);
  }

  useEffect(() => {
    // The in-iframe runner reports via console.log, which Sandpack relays to the parent.
    const unsubscribe = listen((msg) => {
      if (msg.type !== 'console' || !('log' in msg)) return;
      const logs = (msg as { log?: Array<{ data?: unknown[] }> }).log;
      if (!Array.isArray(logs)) return;
      for (const entry of logs) {
        const parsed = parseA11yConsoleLog(entry?.data);
        if (!parsed) continue;
        if (parsed.kind === 'result') {
          setState({
            phase: 'ready',
            score: computeA11yScore(parsed.violations),
            violations: parsed.violations,
          });
        } else {
          setState({ phase: 'unavailable', reason: parsed.message });
        }
      }
    });

    // If nothing arrives, axe failed to load/run — don't hang. The in-iframe runner
    // injects axe from a CDN and polls up to ~10s for it, plus the post-mount delay and
    // a one-shot retry, so give it 15s before declaring the check unavailable. Keyed to
    // `jsx`, so this timer resets on every new generation. Sandpack also replaces `listen`
    // while it starts up, which restarts this timer after a result may have arrived, so it
    // only ends a check that is still waiting.
    const timeout = window.setTimeout(() => {
      setState((prev) => (prev.phase === 'pending' ? { phase: 'unavailable' } : prev));
    }, 15000);

    return () => {
      unsubscribe();
      window.clearTimeout(timeout);
    };
  }, [listen, jsx]);

  if (state.phase === 'pending') {
    return (
      <div
        className="flex items-center gap-2.5 border-t-hair border-line-default bg-warm-white px-4 py-3 text-small text-muted"
        data-testid="a11y-panel"
      >
        <div className="w-3.5 h-3.5 border-2 border-ocean border-t-transparent rounded-full animate-spin" />
        Running accessibility check
      </div>
    );
  }

  if (state.phase === 'unavailable') {
    return (
      <div
        className="border-t-hair border-line-default bg-warm-white px-4 py-3 text-small text-muted"
        data-testid="a11y-panel"
        role="status"
      >
        {state.reason === 'nothing rendered'
          ? 'No accessibility score: the component did not render.'
          : 'Accessibility check unavailable.'}
      </div>
    );
  }

  const { score, violations } = state;
  const band = scoreBand(score);
  const scoreColor =
    band === 'good' ? 'text-terrain' : band === 'mid' ? 'text-gold' : 'text-compass';
  const ruleColor =
    band === 'good' ? 'bg-terrain' : band === 'mid' ? 'bg-gold' : 'bg-compass';

  return (
    <div className="border-t-hair border-line-default bg-warm-white px-4 py-3" data-testid="a11y-panel">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3.5">
          {/* Measured numeric readout: big graphite figure on a colored gradation rule. */}
          <div
            className="relative flex items-baseline gap-0.5 pl-3"
            aria-label={`Accessibility score ${score} out of 100`}
          >
            <span className={cn('absolute left-0 top-0 bottom-0 w-0.5 rounded-full', ruleColor)} />
            <CountUp
              value={score}
              className={cn('font-display text-2xl font-bold leading-none', scoreColor)}
            />
            <span className="font-mono text-xs text-muted">/100</span>
          </div>
          <div className="flex flex-col gap-0.5">
            <span className="text-sm font-semibold text-ink">Accessibility</span>
            <span
              className="text-xs text-muted"
              title="Automated check via axe-core. Catches roughly half of WCAG issues, not a certification."
            >
              axe-core automated check{' '}
              <abbr title="axe-core catches ~57% of WCAG issues automatically. This is a directional signal, not a WCAG certification.">
                ⓘ
              </abbr>
            </span>
          </div>
        </div>

        <button
          type="button"
          disabled={violations.length === 0 || isFixing}
          onClick={() => onFix(violations)}
          className="px-3 py-1.5 rounded border-hair border-ocean/50 bg-ocean text-white text-xs font-display font-semibold hover:bg-ocean-dark focus:outline-none focus:ring-2 focus:ring-ocean/40 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {isFixing ? 'Fixing…' : 'Fix accessibility'}
        </button>
      </div>

      {violations.length > 0 ? (
        <div className="mt-2.5">
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="text-xs text-muted hover:text-ink underline underline-offset-2"
            aria-expanded={expanded}
          >
            {expanded ? 'Hide' : 'Show'} {violations.length} violation
            {violations.length === 1 ? '' : 's'}
          </button>
          {expanded && (
            <ul className="mt-2 flex flex-col">
              {violations.map((v, i) => (
                <li
                  key={`${v.id}-${i}`}
                  className="border-t-hair border-line-soft py-2.5 first:border-t-0"
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-xs font-mono text-ink">{v.id}</span>
                    {v.impact && (
                      <span
                        className={cn(
                          'annotate px-1.5 py-0.5 rounded-sm',
                          v.impact === 'critical' || v.impact === 'serious'
                            ? 'bg-compass/12 text-compass'
                            : 'bg-gold/15 text-gold',
                        )}
                      >
                        {v.impact}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-graphite mt-1">{v.help}</p>
                  <p className="text-xs text-muted mt-0.5 font-mono tabular-nums">
                    {v.nodeCount} node{v.nodeCount === 1 ? '' : 's'} affected
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        <p className="mt-2 text-xs text-terrain">No automated accessibility violations found.</p>
      )}
    </div>
  );
}

/**
 * Zero-library count-up numeral. Drives the CSS `@property --n` animation by
 * setting `--n-target`, so the digits tick 0 → value on mount with the reveal
 * curve. Falls back to the static number where `@property` is unsupported (the
 * `<span>` text is the accessible value; the animated glyphs are decorative).
 * Reduced-motion users get the final number immediately (see index.css).
 */
function CountUp({
  value,
  className,
  duration = 900,
}: {
  value: number;
  className?: string;
  duration?: number;
}) {
  // Remount on value change so the keyframe restarts from 0.
  return (
    <span
      key={value}
      className={cn('count-up tabular-nums', className)}
      style={
        {
          '--n-target': value,
          animationDuration: `${duration}ms`,
        } as React.CSSProperties
      }
      // The visible glyphs are CSS-generated; expose the real value to AT.
      aria-label={String(value)}
      role="img"
    />
  );
}

/** Reports hand edits made in the Sandpack editor, so every action uses the code on screen. */
function EditedCodeSync({ onChange }: { onChange: (code: string) => void }) {
  const { sandpack } = useSandpack();
  const edited = sandpack.files['/App.tsx']?.code;
  useEffect(() => {
    if (typeof edited === 'string') onChange(edited);
  }, [edited, onChange]);
  return null;
}

/** Measures the live preview. Renders nothing: the studio shows the result around it. */
function MatchProbe({
  frameRef,
  imageUrl,
  boxes,
  onSelect,
  onMatch,
}: {
  frameRef: RefObject<HTMLElement | null>;
  imageUrl: string | null;
  boxes: Box[];
  onSelect: (index: number) => void;
  onMatch: (match: MatchState) => void;
}) {
  const match = useMatch(frameRef, imageUrl, boxes, onSelect);
  useEffect(() => onMatch(match), [match, onMatch]);
  return null;
}

/** Runs the component: live result, editor, and the checks that read from them. */
export function Sandbox({
  files,
  dark,
  code,
  busy,
  showCode,
  frameRef,
  editorRef,
  size,
  scale,
  active,
  imageUrl,
  boxes,
  onSelect,
  onMatch,
  onEdit,
  onFixError,
  onFixA11y,
  overlay,
  children,
}: {
  /** Must stay the same object until there is a new component: a new one discards hand edits. */
  files: Record<string, { code: string; hidden?: boolean }>;
  dark: boolean;
  code: string;
  busy: boolean;
  showCode: boolean;
  frameRef: RefObject<HTMLDivElement | null>;
  editorRef: RefObject<CodeEditorRef | null>;
  size: CandidateSize;
  scale: number;
  active: TracedPart | null;
  imageUrl: string | null;
  boxes: Box[];
  onSelect: (index: number) => void;
  onMatch: (match: MatchState) => void;
  onEdit: (code: string) => void;
  onFixError: (errorMessage: string) => void;
  onFixA11y: (violations: A11yViolation[]) => void;
  /** Drawn over the live result. */
  overlay: ReactNode;
  /** Shown below the live result. */
  children: ReactNode;
}) {
  return (
    <SandpackProvider
      template="react-ts"
      theme={dark ? 'dark' : 'light'}
      files={files}
      customSetup={SANDPACK_SETUP}
    >
      <SandpackLayout style={PLAIN_LAYOUT}>
        <ResultFrame
          frameRef={frameRef}
          size={size}
          scale={scale}
          active={active}
          hidden={showCode}
          preview={
            <SandpackPreview
              showSandpackErrorOverlay
              showOpenInCodeSandbox={false}
              showRefreshButton={false}
              style={{ height: size.h }}
            />
          }
        >
          {overlay}
        </ResultFrame>
        <div className={cn('shadow-md', !showCode && 'hidden')}>
          <SandpackCodeEditor ref={editorRef} showLineNumbers style={{ height: 560 }} />
        </div>
      </SandpackLayout>
      {children}
      <MatchProbe
        frameRef={frameRef}
        imageUrl={imageUrl}
        boxes={boxes}
        onSelect={onSelect}
        onMatch={onMatch}
      />
      <EditedCodeSync onChange={onEdit} />
      <div className="mt-4">
        <SandpackErrorWatcher onFix={onFixError} isFixing={busy} />
        <A11yScore jsx={code} onFix={onFixA11y} isFixing={busy} />
        <UnstyledOpenInCodeSandboxButton className="mt-3 min-h-9 text-sm font-semibold text-compass underline underline-offset-2 hover:text-compass-dark focus:outline-none focus:ring-2 focus:ring-compass/40">
          Open in CodeSandbox
        </UnstyledOpenInCodeSandboxButton>
      </div>
    </SandpackProvider>
  );
}
