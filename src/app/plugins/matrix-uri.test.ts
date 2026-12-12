import { describe, expect, it } from 'vitest';
import {
  parseMatrixUriRoom,
  parseMatrixUriRoomEvent,
  parseMatrixUriUser,
  parseMentionRoomEvent,
  parseMentionUser,
  testMatrixUri,
  testMentionLink,
} from './matrix-uri';

describe('matrix: URIs as mentions', () => {
  it('recognises the scheme, and only the scheme', () => {
    expect(testMatrixUri('matrix:u/alice:example.org')).toBe(true);
    expect(testMatrixUri('MATRIX:r/room:example.org')).toBe(true);
    expect(testMatrixUri('https://matrix.to/#/@alice:example.org')).toBe(false);
  });

  it('parses a user', () => {
    expect(parseMatrixUriUser('matrix:u/alice:example.org')).toBe('@alice:example.org');
    expect(parseMatrixUriUser('matrix:u/%40alice:example.org')).toBe('@alice:example.org');
    expect(parseMatrixUriUser('matrix:r/room:example.org')).toBeUndefined();
  });

  it('parses a room by alias or id, with via servers', () => {
    expect(parseMatrixUriRoom('matrix:r/room:example.org')).toEqual({
      roomIdOrAlias: '#room:example.org',
      viaServers: undefined,
    });
    expect(parseMatrixUriRoom('matrix:roomid/abc:example.org?via=a.org&via=b.org')).toEqual({
      roomIdOrAlias: '!abc:example.org',
      viaServers: ['a.org', 'b.org'],
    });
    // An event link is not a room mention: it renders as an event pill.
    expect(parseMatrixUriRoom('matrix:roomid/abc:example.org/e/xyz')).toBeUndefined();
    expect(parseMatrixUriRoom('matrix:u/alice:example.org')).toBeUndefined();
  });

  it('parses an event', () => {
    expect(parseMatrixUriRoomEvent('matrix:roomid/abc:example.org/e/xyz?via=a.org')).toEqual({
      roomIdOrAlias: '!abc:example.org',
      eventId: '$xyz',
      viaServers: ['a.org'],
    });
    expect(parseMatrixUriRoomEvent('matrix:roomid/abc:example.org')).toBeUndefined();
  });

  it('reads either link form as a mention', () => {
    expect(testMentionLink('https://matrix.to/#/@alice:example.org')).toBe(true);
    expect(testMentionLink('matrix:u/alice:example.org')).toBe(true);
    expect(testMentionLink('https://example.org/')).toBe(false);
    expect(parseMentionUser('https://matrix.to/#/@alice:example.org')).toBe('@alice:example.org');
    expect(parseMentionUser('matrix:u/alice:example.org')).toBe('@alice:example.org');
    expect(parseMentionRoomEvent('https://matrix.to/#/!abc:example.org/$xyz')?.eventId).toBe(
      '$xyz',
    );
  });

  it('accepts room ids without a server part (room version 12)', () => {
    const id = '!KzKrRFmGzJu-i4hyM2YyeD--yqZcsn40SHAbhblhzHo';
    expect(parseMatrixUriRoom(`matrix:roomid/${id.slice(1)}?via=example.org`)).toEqual({
      roomIdOrAlias: id,
      viaServers: ['example.org'],
    });
    expect(parseMatrixUriRoomEvent(`matrix:roomid/${id.slice(1)}/e/xyz`)?.roomIdOrAlias).toBe(id);
    expect(parseMentionRoomEvent(`https://matrix.to/#/${id}/$xyz`)?.roomIdOrAlias).toBe(id);
    // Users and aliases still need their server.
    expect(parseMatrixUriUser('matrix:u/alice')).toBeUndefined();
    expect(parseMatrixUriRoom('matrix:r/room')).toBeUndefined();
  });
});
