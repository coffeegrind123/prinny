import { describe, expect, it, vi } from 'vitest';
import { MatrixClient } from 'matrix-js-sdk';
import { WIDGET_STATE_TYPE, addRoomWidget, readWidgetUrlInput } from './roomWidget';

describe('readWidgetUrlInput', () => {
  it('passes a URL through', () => {
    expect(readWidgetUrlInput('  https://example.org/w  ')).toEqual({
      url: 'https://example.org/w',
    });
  });

  it('takes the src of an iframe embed code, entities decoded', () => {
    expect(
      readWidgetUrlInput(
        '<iframe width="560" src="https://example.org/embed?a=1&amp;b=2" allowfullscreen></iframe>',
      ),
    ).toEqual({ url: 'https://example.org/embed?a=1&b=2' });
    expect(readWidgetUrlInput('<IFRAME SRC="https://example.org/x"></IFRAME>')).toEqual({
      url: 'https://example.org/x',
    });
  });

  it('refuses an iframe without src', () => {
    expect(readWidgetUrlInput('<iframe width="1"></iframe>')).toEqual({
      error: 'The <iframe> has no src attribute.',
    });
  });

  it('refuses embed code that is more than one iframe', () => {
    const twice =
      '<iframe src="https://a.example"></iframe><iframe src="https://b.example"></iframe>';
    expect('error' in readWidgetUrlInput(twice)).toBe(true);
    expect('error' in readWidgetUrlInput('<iframe src="https://a.example"></iframe><p>x</p>')).toBe(
      true,
    );
  });

  it('refuses empty input', () => {
    expect('error' in readWidgetUrlInput('  ')).toBe(true);
  });
});

describe('addRoomWidget', () => {
  it("writes a custom widget in Element's state event type", async () => {
    const sendStateEvent = vi.fn().mockResolvedValue({ event_id: '$e' });
    const mx = {
      sendStateEvent,
      getSafeUserId: () => '@alice:example.org',
    } as unknown as MatrixClient;

    await addRoomWidget(mx, '!r:example.org', 'https://example.org/w', 'example.org');

    expect(sendStateEvent).toHaveBeenCalledTimes(1);
    const [roomId, type, content, stateKey] = sendStateEvent.mock.calls[0];
    expect(roomId).toBe('!r:example.org');
    expect(type).toBe(WIDGET_STATE_TYPE);
    expect(content).toEqual({
      type: 'customwidget',
      url: 'https://example.org/w',
      name: 'example.org',
      creatorUserId: '@alice:example.org',
    });
    expect(stateKey).toMatch(/^prinny-\d+$/);
  });
});
