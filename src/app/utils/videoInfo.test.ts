import { describe, expect, it } from 'vitest';
import { getVideoInfo } from './matrix';

const file = new File([new Uint8Array(10)], 'clip.mp4', { type: 'video/mp4' });
const video = (duration: number, videoWidth: number, videoHeight: number) =>
  ({ duration, videoWidth, videoHeight }) as HTMLVideoElement;

describe('getVideoInfo', () => {
  it('describes a video this browser decodes', () => {
    expect(getVideoInfo(video(2.5, 640, 360), file)).toEqual({
      duration: 2500,
      w: 640,
      h: 360,
      mimetype: 'video/mp4',
      size: 10,
    });
  });

  it('leaves out the size of a picture it cannot decode (0x0), instead of sending 0', () => {
    const info = getVideoInfo(video(2.5, 0, 0), file);
    expect(info).not.toHaveProperty('w');
    expect(info).not.toHaveProperty('h');
    expect(info.duration).toBe(2500);
  });

  it('leaves out an unknown duration (a recording without an index reports Infinity)', () => {
    expect(getVideoInfo(video(Infinity, 640, 360), file)).not.toHaveProperty('duration');
    expect(getVideoInfo(video(Number.NaN, 640, 360), file)).not.toHaveProperty('duration');
  });
});
