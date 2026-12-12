import { encode, isBlurhashValid } from 'blurhash';

// A 4x4-component hash holds only the coarsest colours, and the encoder's cost grows with the
// pixels it reads: drawn at 64 px on the longest edge it took ~13 ms where 512 px took ~200 ms
// (the meow fork's measurement), on the send path of every image and video.
export const BLUR_HASH_MAX_EDGE = 64;

/** The size to draw a `width` x `height` source at for hashing: fits the edge, never upscales. */
export const blurHashSize = (
  width: number,
  height: number,
  maxEdge = BLUR_HASH_MAX_EDGE,
): [number, number] => {
  const scale = Math.min(1, maxEdge / Math.max(width, height));
  return [Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale))];
};

export const encodeBlurHash = (img: HTMLImageElement | HTMLVideoElement): string | undefined => {
  const isVideo = img instanceof HTMLVideoElement;
  const [width, height] = blurHashSize(
    isVideo ? img.videoWidth : img.width,
    isVideo ? img.videoHeight : img.height,
  );
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');

  if (!context) return undefined;
  // Averages the source down instead of sampling single pixels.
  context.imageSmoothingQuality = 'high';
  context.drawImage(img, 0, 0, width, height);
  const data = context.getImageData(0, 0, width, height);
  return encode(data.data, data.width, data.height, 4, 4);
};
export const validBlurHash = (hash?: string): string | undefined => {
  if (typeof hash === 'string') {
    const validity = isBlurhashValid(hash);

    return validity.result ? hash : undefined;
  }

  return undefined;
};
