import { describe, expect, it, vi } from 'vitest';
import { describeGeolocationError, watchFirstPosition } from './geolocation';

const position = (latitude: number): GeolocationPosition =>
  ({ coords: { latitude, longitude: 0 }, timestamp: 1 }) as unknown as GeolocationPosition;

const positionError = (code: number): GeolocationPositionError =>
  ({ code, message: 'x' }) as unknown as GeolocationPositionError;

type Success = (p: GeolocationPosition) => void;
type Failure = (e: GeolocationPositionError) => void;

/** A Geolocation whose callbacks the test fires by hand. */
const fakeGeolocation = (opts: { sync?: (ok: Success, fail: Failure) => void } = {}) => {
  let ok: Success = () => undefined;
  let fail: Failure = () => undefined;
  const clearWatch = vi.fn();
  const geolocation = {
    watchPosition: (s: Success, f: Failure) => {
      ok = s;
      fail = f;
      opts.sync?.(s, f);
      return 7;
    },
    clearWatch,
    getCurrentPosition: () => undefined,
  } as unknown as Geolocation;
  return {
    geolocation,
    clearWatch,
    succeed: (p: GeolocationPosition) => ok(p),
    fail: (e: GeolocationPositionError) => fail(e),
  };
};

describe('describeGeolocationError', () => {
  it('names each W3C error code', () => {
    expect(describeGeolocationError(positionError(1))).toMatch(/denied/);
    expect(describeGeolocationError(positionError(2))).toMatch(/GeoClue/);
    expect(describeGeolocationError(positionError(3))).toMatch(/Timed out/);
  });

  it('leaves anything else to the caller', () => {
    expect(describeGeolocationError(new Error('network'))).toBeUndefined();
    expect(describeGeolocationError(undefined)).toBeUndefined();
    expect(describeGeolocationError({ code: 'M_FORBIDDEN' })).toBeUndefined();
  });
});

describe('watchFirstPosition', () => {
  it('resolves with the first fix and keeps the watch running', async () => {
    const fake = fakeGeolocation();
    const seen: number[] = [];
    const watch = watchFirstPosition(fake.geolocation, (p) => seen.push(p.coords.latitude));

    fake.succeed(position(1));
    await expect(watch).resolves.toMatchObject({ watchId: 7, first: { coords: { latitude: 1 } } });

    fake.succeed(position(2));
    expect(seen).toEqual([1, 2]);
    expect(fake.clearWatch).not.toHaveBeenCalled();
  });

  it('rejects on a first error and clears the watch', async () => {
    const fake = fakeGeolocation();
    const watch = watchFirstPosition(fake.geolocation, () => undefined);

    fake.fail(positionError(1));
    await expect(watch).rejects.toMatchObject({ code: 1 });
    expect(fake.clearWatch).toHaveBeenCalledWith(7);
  });

  it('ignores errors after the first fix', async () => {
    const fake = fakeGeolocation();
    const watch = watchFirstPosition(fake.geolocation, () => undefined);

    fake.succeed(position(1));
    fake.fail(positionError(3));
    await expect(watch).resolves.toMatchObject({ watchId: 7 });
    expect(fake.clearWatch).not.toHaveBeenCalled();
  });

  it('handles an error raised synchronously inside watchPosition', async () => {
    const fake = fakeGeolocation({ sync: (_ok, fail) => fail(positionError(1)) });
    const watch = watchFirstPosition(fake.geolocation, () => undefined);

    await expect(watch).rejects.toMatchObject({ code: 1 });
    expect(fake.clearWatch).toHaveBeenCalledWith(7);
  });
});
