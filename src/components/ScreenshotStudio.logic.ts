export function friendlyError(status: number, backendMessage: string): string {
  const safe = /data url|too large|image type|unsupported|temporarily unavailable|cannot make new components/i.test(
    backendMessage,
  );
  if (safe && backendMessage) return backendMessage;
  if (status === 413) return 'That image is too large. Please try a smaller one.';
  if (status === 503) return 'Trace is temporarily unavailable. Please try again in a moment.';
  if (status === 429) return 'Too many requests right now. Please wait a moment and try again.';
  return 'Something went wrong while tracing this screenshot. Please try again.';
}
