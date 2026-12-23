import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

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
      listen: () => () => {},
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
    expect(screen.getByText('1 edit')).toBeInTheDocument();
  });

  it('copies the hand-edited code', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    fireEvent.change(await openExample(), { target: { value: 'my edit' } });
    fireEvent.click(screen.getByRole('button', { name: 'Copy code' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('my edit'));
  });

  it('keeps the instruction, the edits, and the count when a refine fails', async () => {
    fireEvent.change(await openExample(), { target: { value: 'my edit' } });
    replies = [{ status: 500, body: {} }];
    fireEvent.change(instruction(), { target: { value: 'make it green' } });
    fireEvent.click(screen.getByRole('button', { name: 'Refine' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(instruction().value).toBe('make it green');
    expect((await editor()).value).toBe('my edit');
    expect(screen.queryByText(/^\d+ edits?$/)).toBeNull();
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

  it('traces a file dropped outside the drop area', async () => {
    replies = [{ body: component('dropped') }];
    render(<ScreenshotStudio />);
    const file = new File(['x'], 'x.png', { type: 'image/png' });
    fireEvent.drop(document.body, { dataTransfer: { types: ['Files'], files: [file] } });
    await waitFor(async () => expect((await editor()).value).toBe('dropped'));
  });
});
