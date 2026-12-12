import { useCallback } from 'react';
import { ClientPrefix, MatrixClient, Method } from 'matrix-js-sdk';
import { useMatrixClient } from './useMatrixClient';
import { AsyncState, useAsyncCallbackValue } from './useAsyncCallback';
import { useSpecVersions } from './useSpecVersions';

/**
 * Which draft of MSC2666 the server speaks, newest first. Each renamed or
 * reshaped the endpoint, so the variant picks the path and paging below.
 */
type UnstableMutualRoomsVariant = 'query' | 'mutual' | 'shared';

const useUnstableMutualRoomsVariant = (): UnstableMutualRoomsVariant | undefined => {
  const { unstable_features: unstableFeatures } = useSpecVersions();

  if (unstableFeatures?.['uk.half-shot.msc2666.query_mutual_rooms']) return 'query';
  if (unstableFeatures?.['uk.half-shot.msc2666.mutual_rooms']) return 'mutual';
  if (unstableFeatures?.['uk.half-shot.msc2666']) return 'shared';
  return undefined;
};

export const useUnstableMutualRoomsSupport = (): boolean =>
  useUnstableMutualRoomsVariant() !== undefined;

export const useMutualRoomsSupport = (): boolean => {
  const { unstable_features: unstableFeatures, versions } = useSpecVersions();

  const supported =
    versions.includes('v1.19') ||
    unstableFeatures?.['uk.half-shot.msc2666.query_mutual_rooms.stable'];

  return !!supported;
};

type MutualRoomsOK = {
  joined: string[];
  next_batch?: string;
  count: number;
};

const fetchAllMutualRooms = async (mx: MatrixClient, userId: string): Promise<string[]> => {
  const mutualRooms: Set<string> = new Set();

  let nextBatch: string | undefined;
  do {
    // eslint-disable-next-line no-await-in-loop
    const result = await mx.http.authedRequest<MutualRoomsOK>(
      Method.Get,
      '/mutual_rooms',
      {
        user_id: userId,
        from: nextBatch,
      },
      undefined,
      {
        prefix: '/_matrix/client/v1',
      },
    );
    result.joined.forEach((r) => mutualRooms.add(r));
    nextBatch = result.next_batch;
  } while (typeof nextBatch === 'string');

  return Array.from(mutualRooms);
};

type UnstableMutualRoomsOK = {
  joined: string[];
  next_batch_token?: string;
};

/**
 * The unstable MSC2666 endpoints. matrix-js-sdk carried this as
 * `_unstable_getSharedRooms` until v45 dropped it; servers that predate the
 * stable `/v1/mutual_rooms` still only answer here.
 */
const fetchAllUnstableMutualRooms = async (
  mx: MatrixClient,
  userId: string,
  variant: UnstableMutualRoomsVariant,
): Promise<string[]> => {
  const path =
    variant === 'query'
      ? '/uk.half-shot.msc2666/user/mutual_rooms'
      : `/uk.half-shot.msc2666/user/${
          variant === 'mutual' ? 'mutual_rooms' : 'shared_rooms'
        }/${encodeURIComponent(userId)}`;

  const mutualRooms: Set<string> = new Set();

  let batchToken: string | undefined;
  do {
    const query: Record<string, string> = {};
    if (variant === 'query') {
      query.user_id = userId;
      if (batchToken) {
        query.batch_token = batchToken;
      }
    }

    // eslint-disable-next-line no-await-in-loop
    const result = await mx.http.authedRequest<UnstableMutualRoomsOK>(
      Method.Get,
      path,
      query,
      undefined,
      { prefix: ClientPrefix.Unstable },
    );
    result.joined.forEach((r) => mutualRooms.add(r));
    // Only the query variant pages; the older ones return everything at once.
    batchToken = variant === 'query' ? result.next_batch_token : undefined;
  } while (typeof batchToken === 'string');

  return Array.from(mutualRooms);
};

export const useMutualRooms = (userId: string): AsyncState<string[], unknown> => {
  const mx = useMatrixClient();

  const unstableVariant = useUnstableMutualRoomsVariant();
  const support = useMutualRoomsSupport();

  const [mutualRoomsState] = useAsyncCallbackValue(
    useCallback(() => {
      if (support) return fetchAllMutualRooms(mx, userId);
      if (unstableVariant) return fetchAllUnstableMutualRooms(mx, userId, unstableVariant);
      return Promise.resolve([]);
    }, [mx, userId, unstableVariant, support]),
  );

  return mutualRoomsState;
};
