// Room and user reports (Matrix v1.13 / MSC4151 and v1.14 / MSC4260).
//
// matrix-js-sdk 45 has `reportRoom` but always on /v3, and no `reportUser`, so both
// requests are built here. A server that advertises only the unstable feature flag
// serves the unstable path; the stable /v3 path may 404 there.
//
// Both reports go to the reporter's own homeserver. Synapse accepts a report about a
// user on another server and then drops it without saying so
// (`synapse/handlers/reports.py` `report_user`), so the UI tells the reporter.
import { MatrixClient, Method } from 'matrix-js-sdk';
import { SpecVersions } from '../cs-api';

export enum ReportApi {
  Stable = 'stable',
  Unstable = 'unstable',
}

/** Synapse rejects longer reasons with M_BAD_JSON; the spec sets no limit. */
export const REPORT_REASON_MAX = 1000;

const ROOM_UNSTABLE_FEATURE = 'org.matrix.msc4151';
const USER_UNSTABLE_FEATURE = 'org.matrix.msc4260';
const ROOM_STABLE_VERSION = 'v1.13';
const USER_STABLE_VERSION = 'v1.14';
const STABLE_PREFIX = '/_matrix/client/v3';

const pick = (
  { versions, unstable_features: unstable }: SpecVersions,
  stableVersion: string,
  unstableFeature: string,
): ReportApi | undefined => {
  if (versions.includes(stableVersion)) {
    return ReportApi.Stable;
  }

  if (unstable?.[unstableFeature]) {
    return ReportApi.Unstable;
  }

  return undefined;
};

export const roomReportApi = (specs: SpecVersions): ReportApi | undefined =>
  pick(specs, ROOM_STABLE_VERSION, ROOM_UNSTABLE_FEATURE);

export const userReportApi = (specs: SpecVersions): ReportApi | undefined =>
  pick(specs, USER_STABLE_VERSION, USER_UNSTABLE_FEATURE);

const prefix = (api: ReportApi, unstableFeature: string): string =>
  api === ReportApi.Stable ? STABLE_PREFIX : `/_matrix/client/unstable/${unstableFeature}`;

/** Trimmed reason, or an error message the dialog shows instead of sending. */
export const checkReportReason = (raw: string): { reason: string } | { error: string } => {
  const reason = raw.trim();
  if (!reason) {
    return { error: 'Please give a reason.' };
  }
  if (reason.length > REPORT_REASON_MAX) {
    return { error: `The reason must be at most ${REPORT_REASON_MAX} characters.` };
  }

  return { reason };
};

export const reportRoom = (
  mx: MatrixClient,
  api: ReportApi,
  roomId: string,
  reason: string,
): Promise<unknown> =>
  mx.http.authedRequest(
    Method.Post,
    `/rooms/${encodeURIComponent(roomId)}/report`,
    undefined,
    { reason },
    { prefix: prefix(api, ROOM_UNSTABLE_FEATURE) },
  );

export const reportUser = (
  mx: MatrixClient,
  api: ReportApi,
  userId: string,
  reason: string,
): Promise<unknown> =>
  mx.http.authedRequest(
    Method.Post,
    `/users/${encodeURIComponent(userId)}/report`,
    undefined,
    { reason },
    { prefix: prefix(api, USER_UNSTABLE_FEATURE) },
  );
