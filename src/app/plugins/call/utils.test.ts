import { describe, expect, it } from 'vitest';
import { EventDirection, WidgetEventCapability } from 'matrix-widget-api';
import { getCallCapabilities } from './utils';

const roomId = '!room:example.org';
const caps = getCallCapabilities(roomId, '@alice:example.org', 'DEVICE');

const roomEvent = (dir: EventDirection, type: string) =>
  WidgetEventCapability.forRoomEvent(dir, type).raw;

describe('getCallCapabilities', () => {
  // What Element Call v0.30.1 asks for in src/widget.ts. A request missing
  // here is silently refused, and the call then behaves as if the event or
  // endpoint did not exist.
  it('grants the room events Element Call sends and reads', () => {
    [
      'org.matrix.msc4143.rtc.member',
      'm.rtc.member',
      'io.element.call.encryption_keys',
      'org.matrix.msc4075.rtc.notification',
      'org.matrix.msc4310.rtc.decline',
    ].forEach((type) => {
      expect(caps.has(roomEvent(EventDirection.Send, type))).toBe(true);
      expect(caps.has(roomEvent(EventDirection.Receive, type))).toBe(true);
    });
    // Sent only, as the deprecated fallback for clients that predate
    // rtc.notification.
    expect(caps.has(roomEvent(EventDirection.Send, 'org.matrix.msc4075.call.notify'))).toBe(true);
  });

  it('grants the to-device encryption keys under both names', () => {
    ['io.element.call.encryption_keys', 'm.rtc.encryption_key'].forEach((type) => {
      expect(caps.has(WidgetEventCapability.forToDeviceEvent(EventDirection.Send, type).raw)).toBe(
        true,
      );
      expect(
        caps.has(WidgetEventCapability.forToDeviceEvent(EventDirection.Receive, type).raw),
      ).toBe(true);
    });
  });

  it('lets the call read who the functional members are', () => {
    expect(
      caps.has(
        WidgetEventCapability.forStateEvent(EventDirection.Receive, 'io.element.functional_members')
          .raw,
      ),
    ).toBe(true);
  });
});
