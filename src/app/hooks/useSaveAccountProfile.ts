import { useEffect } from 'react';
import { saveAccountProfile } from '../state/accounts';
import { mxcUrlToHttp } from '../utils/matrix';
import { getMediaAuthHeaders } from '../../sw-session';
import { useMatrixClient } from './useMatrixClient';
import { useMediaAuthentication } from './useMediaAuthentication';
import { useUserProfile } from './useUserProfile';

const AVATAR_SIZE = 64;
/** A server may answer with the original instead of a thumbnail; that has no place in storage. */
const MAX_AVATAR_BYTES = 48 * 1024;

const toDataUrl = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error ?? new Error('Could not read the picture'));
    reader.readAsDataURL(blob);
  });

const fetchAvatar = async (url: string, signal: AbortSignal): Promise<string | undefined> => {
  const res = await fetch(url, { headers: getMediaAuthHeaders(url), signal });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const blob = await res.blob();
  if (!blob.type.startsWith('image/') || blob.size > MAX_AVATAR_BYTES) return undefined;
  return toDataUrl(blob);
};

/** Keeps this account's name and picture on the device, for the list of accounts to show. */
export function SaveAccountProfile() {
  const mx = useMatrixClient();
  const useAuthentication = useMediaAuthentication();
  const userId = mx.getSafeUserId();
  const { displayName, avatarUrl: avatarMxc, loaded } = useUserProfile(userId);

  useEffect(() => {
    if (!loaded) return undefined;
    saveAccountProfile(userId, { displayName });

    const url = avatarMxc
      ? mxcUrlToHttp(mx, avatarMxc, useAuthentication, AVATAR_SIZE, AVATAR_SIZE, 'crop')
      : undefined;
    if (!url) {
      saveAccountProfile(userId, { avatar: undefined });
      return undefined;
    }
    const abort = new AbortController();
    fetchAvatar(url, abort.signal)
      .then((avatar) => saveAccountProfile(userId, { avatar }))
      // Offline, or the picture is gone: the one saved before still serves.
      .catch(() => undefined);
    return () => abort.abort();
  }, [mx, userId, displayName, avatarMxc, loaded, useAuthentication]);

  return null;
}
