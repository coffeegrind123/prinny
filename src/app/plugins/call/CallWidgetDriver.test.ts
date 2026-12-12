import { describe, expect, it, vi } from 'vitest';
import { MatrixCapabilities } from 'matrix-widget-api';
import type { MatrixClient } from 'matrix-js-sdk';
import { CallWidgetDriver } from './CallWidgetDriver';

const roomId = '!room:example.org';

const makeClient = (overrides: Partial<Record<string, unknown>> = {}) =>
  ({
    getDeviceId: () => 'DEVICE',
    getSafeUserId: () => '@alice:example.org',
    getLivekitToken: vi.fn(async () => ({ jwt: 'token' })),
    delegateDelayedLeave: vi.fn(async () => ({})),
    ...overrides,
  }) as unknown as MatrixClient;

describe('CallWidgetDriver, homeserver-issued LiveKit tokens (MSC4533)', () => {
  it('grants Element Call the token and delegated-leave capabilities', async () => {
    const driver = new CallWidgetDriver(makeClient(), roomId);
    const granted = await driver.validateCapabilities(
      new Set([
        MatrixCapabilities.MSC4533RtcLivekitGetToken,
        MatrixCapabilities.MSC4533RtcLivekitDelegateDelayedLeave,
      ]),
    );
    expect(granted.has(MatrixCapabilities.MSC4533RtcLivekitGetToken)).toBe(true);
    expect(granted.has(MatrixCapabilities.MSC4533RtcLivekitDelegateDelayedLeave)).toBe(true);
  });

  it("asks the homeserver for a token on the widget's behalf", async () => {
    const mx = makeClient();
    const driver = new CallWidgetDriver(mx, roomId);
    const request = {
      server_name: 'example.org',
      url: 'wss://sfu.example.org',
      room_id: roomId,
      slot_id: 'm.call#ROOM',
      member_id: 'member',
    };
    await expect(driver.getRtcLivekitToken(request)).resolves.toEqual({ jwt: 'token' });
    expect(mx.getLivekitToken).toHaveBeenCalledWith(request);
  });

  it('hands the delayed leave to the homeserver', async () => {
    const mx = makeClient();
    const driver = new CallWidgetDriver(mx, roomId);
    const request = {
      url: 'wss://sfu.example.org',
      room_id: roomId,
      slot_id: 'm.call#ROOM',
      member_id: 'member',
      delay_id: 'delay',
    };
    await expect(driver.delegateRtcLivekitDelayedLeave(request)).resolves.toEqual({});
    expect(mx.delegateDelayedLeave).toHaveBeenCalledWith(request);
  });
});
