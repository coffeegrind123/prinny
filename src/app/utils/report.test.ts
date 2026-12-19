import { describe, expect, it, vi } from 'vitest';
import { MatrixClient, Method } from 'matrix-js-sdk';
import {
  checkReportReason,
  REPORT_REASON_MAX,
  ReportApi,
  reportRoom,
  reportUser,
  roomReportApi,
  userReportApi,
} from './report';

describe('report API selection', () => {
  it('uses the stable API from the version that introduced it', () => {
    expect(roomReportApi({ versions: ['v1.12', 'v1.13'] })).toBe(ReportApi.Stable);
    expect(userReportApi({ versions: ['v1.13', 'v1.14'] })).toBe(ReportApi.Stable);
  });

  it('falls back to the unstable feature flag', () => {
    const specs = {
      versions: ['v1.12'],
      unstable_features: { 'org.matrix.msc4151': true, 'org.matrix.msc4260': true },
    };
    expect(roomReportApi(specs)).toBe(ReportApi.Unstable);
    expect(userReportApi(specs)).toBe(ReportApi.Unstable);
  });

  it('reports a user only from v1.14, even when rooms are reportable', () => {
    const specs = { versions: ['v1.13'], unstable_features: { 'org.matrix.msc4260': false } };
    expect(roomReportApi(specs)).toBe(ReportApi.Stable);
    expect(userReportApi(specs)).toBeUndefined();
  });

  it('is unsupported on an older server', () => {
    expect(roomReportApi({ versions: ['v1.11', 'v1.12'] })).toBeUndefined();
  });
});

describe('checkReportReason', () => {
  it('trims the reason', () => {
    expect(checkReportReason('  spam  ')).toEqual({ reason: 'spam' });
  });

  it('refuses a blank reason', () => {
    expect(checkReportReason('   ')).toHaveProperty('error');
  });

  it('refuses a reason Synapse would reject', () => {
    expect(checkReportReason('x'.repeat(REPORT_REASON_MAX))).toEqual({
      reason: 'x'.repeat(REPORT_REASON_MAX),
    });
    expect(checkReportReason('x'.repeat(REPORT_REASON_MAX + 1))).toHaveProperty('error');
  });
});

describe('report requests', () => {
  const client = () => {
    const authedRequest = vi.fn().mockResolvedValue({});
    return { mx: { http: { authedRequest } } as unknown as MatrixClient, authedRequest };
  };

  it('posts a room report to the stable path, with the room id escaped', async () => {
    const { mx, authedRequest } = client();
    await reportRoom(mx, ReportApi.Stable, '!abc:example.org', 'spam');
    expect(authedRequest).toHaveBeenCalledWith(
      Method.Post,
      '/rooms/!abc%3Aexample.org/report',
      undefined,
      { reason: 'spam' },
      { prefix: '/_matrix/client/v3' },
    );
  });

  it('posts a user report to the unstable path', async () => {
    const { mx, authedRequest } = client();
    await reportUser(mx, ReportApi.Unstable, '@eve:example.org', 'abuse');
    expect(authedRequest).toHaveBeenCalledWith(
      Method.Post,
      '/users/%40eve%3Aexample.org/report',
      undefined,
      { reason: 'abuse' },
      { prefix: '/_matrix/client/unstable/org.matrix.msc4260' },
    );
  });
});
