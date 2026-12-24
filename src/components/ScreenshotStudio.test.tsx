import { describe, expect, it } from 'vitest';
import { friendlyError } from './ScreenshotStudio.logic';

describe('ScreenshotStudio helpers', () => {
  describe('friendlyError', () => {
    it('passes through safe validation messages', () => {
      expect(friendlyError(400, 'Unsupported image type. Please use a PNG, JPEG, WebP, or GIF.')).toBe(
        'Unsupported image type. Please use a PNG, JPEG, WebP, or GIF.',
      );
      expect(friendlyError(400, 'imageDataUrl must be a base64 data URL (data:<mime>;base64,...)')).toBe(
        'imageDataUrl must be a base64 data URL (data:<mime>;base64,...)',
      );
    });

    it('says new components are paused when the AI credit has run out', () => {
      const paused = 'Trace cannot make new components right now. The saved examples still work.';
      expect(friendlyError(503, paused)).toBe(paused);
    });

    it('maps known statuses to friendly copy', () => {
      expect(friendlyError(413, '')).toBe('That image is too large. Please try a smaller one.');
      expect(friendlyError(503, '')).toBe(
        'Trace is temporarily unavailable. Please try again in a moment.',
      );
      expect(friendlyError(429, '')).toBe(
        'Too many requests right now. Please wait a moment and try again.',
      );
    });

    it('hides unsafe backend/provider errors behind generic copy', () => {
      expect(friendlyError(500, 'Gemini quota exhausted for project abc123')).toBe(
        'Something went wrong while tracing this screenshot. Please try again.',
      );
      expect(friendlyError(500, '')).toBe(
        'Something went wrong while tracing this screenshot. Please try again.',
      );
    });
  });
});
