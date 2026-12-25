import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const listeners = vi.hoisted(() => new Set<(msg: unknown) => void>());

// A stand-in sandbox: a real one needs a bundler iframe. It keeps the one behavior these
// tests rely on, which is that edits live in the sandbox and not in the props passed in.
vi.mock('@codesandbox/sandpack-react', async () => {
  const React = await import('react');
  type Files = Record<string, { code: string }>;
  const Ctx = React.createContext<{ files: Files; edit: (code: string) => void }>({
    files: {},
    edit: () => {},
  });
  return {
    SandpackProvider: ({ files, children }: { files: Files; children: React.ReactNode }) => {
      const [own, setOwn] = React.useState(files);
      // Like the real provider: a new `files` object throws away every edit.
      const [given, setGiven] = React.useState(files);
      if (given !== files) {
        setGiven(files);
        setOwn(files);
      }
      const edit = (code: string) => setOwn((f) => ({ ...f, '/App.tsx': { code } }));
      return <Ctx.Provider value={{ files: own, edit }}>{children}</Ctx.Provider>;
    },
    SandpackLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
    SandpackPreview: () => <div />,
    SandpackCodeEditor: () => {
      const { files, edit } = React.useContext(Ctx);
      return (
        <textarea
          aria-label="code editor"
          value={files['/App.tsx'].code}
          onChange={(e) => edit(e.target.value)}
        />
      );
    },
    UnstyledOpenInCodeSandboxButton: () => null,
    useSandpack: () => ({
      sandpack: { files: React.useContext(Ctx).files },
      // Like the real one, `listen` is a new function after the sandbox changes.
      listen: (fn: (msg: unknown) => void) => {
        listeners.add(fn);
        return () => listeners.delete(fn);
      },
    }),
  };
});

import { ScreenshotStudio } from './ScreenshotStudio';

const PNG = 'data:image/png;base64,AAAA';
const component = (jsx: string) => ({ detections: [], jsx, componentsUsed: [], notes: '' });

type Reply = { status?: number; body: unknown };
let replies: Array<Reply | Promise<Reply>>;
let sent: Array<Record<string, unknown>>;

function fakeFetch(url: string, init?: RequestInit) {
  if (url !== '/api/generate') {
    return Promise.resolve({ ok: true, blob: async () => new Blob(['x'], { type: 'image/png' }) });
  }
  sent.push(JSON.parse(String(init?.body)));
  const reply = Promise.resolve(replies.shift() ?? { status: 500, body: {} });
  return new Promise((resolve, reject) => {
    init?.signal?.addEventListener('abort', () => reject(new DOMException('', 'AbortError')));
    void reply.then(({ status = 200, body }) =>
      resolve({ ok: status < 400, status, json: async () => body }),
    );
  });
}

function paste(name: string) {
  const file = new File([name], `${name}.png`, { type: 'image/png' });
  const event = new Event('paste', { bubbles: true, cancelable: true });
  Object.assign(event, {
    clipboardData: { items: [{ type: 'image/png', getAsFile: () => file }] },
  });
  act(() => void window.dispatchEvent(event));
}

const editor = () => screen.findByLabelText<HTMLTextAreaElement>('code editor');
const instruction = () => screen.getByPlaceholderText<HTMLTextAreaElement>(/describe a change/i);

async function openExample() {
  render(<ScreenshotStudio />);
  fireEvent.click(screen.getAllByRole('button', { name: /pricing card/i })[0]);
  return editor();
}

describe('studio keeps the user’s work', () => {
  beforeEach(() => {
    replies = [];
    sent = [];
    window.sessionStorage.clear();
    vi.stubGlobal('fetch', vi.fn(fakeFetch));
    vi.stubGlobal(
      'createImageBitmap',
      vi.fn().mockResolvedValue({ width: 10, height: 10, close: () => {} }),
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  it('refines the hand-edited code, not the original', async () => {
    fireEvent.change(await openExample(), { target: { value: 'my edit' } });
    replies = [{ body: component('refined') }];
    fireEvent.change(instruction(), { target: { value: 'make it green' } });
    fireEvent.click(screen.getByRole('button', { name: 'Refine' }));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toMatchObject({ previousJsx: 'my edit', errorMessage: 'make it green' });
    await waitFor(async () => expect((await editor()).value).toBe('refined'));
    expect(instruction().value).toBe('');
    expect(screen.getByRole('button', { name: 'make it green' })).toHaveAttribute(
      'aria-current',
      'true',
    );
  });

  it('opens an earlier version with its hand edits, and keeps the later one', async () => {
    fireEvent.change(await openExample(), { target: { value: 'my edit' } });
    replies = [{ body: component('refined') }];
    fireEvent.change(instruction(), { target: { value: 'make it green' } });
    fireEvent.click(screen.getByRole('button', { name: 'Refine' }));
    fireEvent.click(await screen.findByRole('button', { name: 'First trace' }));
    await waitFor(async () => expect((await editor()).value).toBe('my edit'));
    fireEvent.click(screen.getByRole('button', { name: 'make it green' }));
    await waitFor(async () => expect((await editor()).value).toBe('refined'));
  });

  it('restores the version list after a refresh', async () => {
    const version = (label: string) => ({ label, result: component(label), code: label });
    window.sessionStorage.setItem(
      'trace-current',
      JSON.stringify({
        imageUrl: PNG,
        result: component('two'),
        code: 'two',
        history: { versions: [version('one'), version('two')], current: 1 },
      }),
    );
    render(<ScreenshotStudio />);
    fireEvent.click(await screen.findByRole('button', { name: 'one' }));
    await waitFor(async () => expect((await editor()).value).toBe('one'));
  });

  it('downloads the hand-edited code without the tracing attributes', async () => {
    let saved: Blob | undefined;
    vi.stubGlobal('URL', Object.assign(URL, {
      createObjectURL: (blob: Blob) => ((saved = blob), 'blob:x'),
      revokeObjectURL: () => {},
    }));
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    fireEvent.change(await openExample(), { target: { value: '<p data-trace="0">mine</p>' } });
    fireEvent.click(screen.getByRole('button', { name: 'Download' }));
    expect(click).toHaveBeenCalledOnce();
    expect(saved?.size).toBe('<p>mine</p>'.length);
    click.mockRestore();
  });

  it('copies the hand-edited code', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    fireEvent.change(await openExample(), { target: { value: 'my edit' } });
    fireEvent.click(screen.getByRole('button', { name: 'Copy code' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('my edit'));
  });

  it('keeps the instruction and the edits, and adds no version, when a refine fails', async () => {
    fireEvent.change(await openExample(), { target: { value: 'my edit' } });
    replies = [{ status: 500, body: {} }];
    fireEvent.change(instruction(), { target: { value: 'make it green' } });
    fireEvent.click(screen.getByRole('button', { name: 'Refine' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(instruction().value).toBe('make it green');
    expect((await editor()).value).toBe('my edit');
    expect(screen.queryByText('Versions')).toBeNull();
  });

  it('keeps the current component when tracing a new screenshot fails', async () => {
    fireEvent.change(await openExample(), { target: { value: 'my edit' } });
    replies = [{ status: 500, body: {} }];
    paste('next');
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect((await editor()).value).toBe('my edit');
  });

  it('ignores an older request that finishes last', async () => {
    let finishFirst: (r: Reply) => void = () => {};
    replies = [new Promise<Reply>((r) => (finishFirst = r)), { body: component('second') }];
    render(<ScreenshotStudio />);
    paste('one');
    await waitFor(() => expect(sent).toHaveLength(1));
    paste('two');
    await waitFor(async () => expect((await editor()).value).toBe('second'));
    await act(async () => finishFirst({ body: component('first') }));
    expect((await editor()).value).toBe('second');
  });

  it('can cancel a trace and return to the start', async () => {
    replies = [new Promise<Reply>(() => {})];
    render(<ScreenshotStudio />);
    paste('one');
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
    expect(await screen.findByRole('button', { name: 'Choose file' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('restores the edited component after a refresh', async () => {
    window.sessionStorage.setItem(
      'trace-current',
      JSON.stringify({ imageUrl: PNG, result: component('original'), code: 'my edit' }),
    );
    render(<ScreenshotStudio />);
    expect((await editor()).value).toBe('my edit');
  });

  it('keeps the accessibility score after the time limit for the check has passed', async () => {
    window.sessionStorage.setItem(
      'trace-current',
      JSON.stringify({ imageUrl: PNG, result: component('original'), code: 'original' }),
    );
    render(<ScreenshotStudio />);
    await editor();
    vi.useFakeTimers();
    try {
      const line = '__TRACE_A11Y__' + JSON.stringify({ type: 'trace-a11y', violations: [], passes: 5 });
      act(() => [...listeners].forEach((fn) => fn({ type: 'console', log: [{ data: [line] }] })));
      expect(screen.getByLabelText('Accessibility score 100 out of 100')).toBeInTheDocument();
      act(() => void vi.advanceTimersByTime(20_000));
      expect(screen.getByLabelText('Accessibility score 100 out of 100')).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('traces a file dropped outside the drop area', async () => {
    replies = [{ body: component('dropped') }];
    render(<ScreenshotStudio />);
    const file = new File(['x'], 'x.png', { type: 'image/png' });
    fireEvent.drop(document.body, { dataTransfer: { types: ['Files'], files: [file] } });
    await waitFor(async () => expect((await editor()).value).toBe('dropped'));
  });
});
