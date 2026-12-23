import { measureShots, type Box, type Raster, type Shot } from './match';

/** Judging a busy screen takes a second or two, so it runs off the main thread. */
self.onmessage = (event: MessageEvent<{ sources: Raster[]; shots: Shot[]; boxes: Box[] }>) => {
  const { sources, shots, boxes } = event.data;
  self.postMessage(measureShots(sources, shots, boxes));
};
