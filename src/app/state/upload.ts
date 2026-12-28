import { atom, useAtom } from 'jotai';
import { atomFamily } from 'jotai-family';
import { MatrixClient, UploadProgress, MatrixError } from 'matrix-js-sdk';
import { useCallback, useEffect, useRef } from 'react';
import { useThrottle } from '../hooks/useThrottle';
import { uploadContent, TUploadContent } from '../utils/matrix';
import { createTaskQueue } from '../utils/taskQueue';

export enum UploadStatus {
  Idle = 'idle',
  Loading = 'loading',
  Success = 'success',
  Error = 'error',
}

export type UploadIdle = {
  file: TUploadContent;
  status: UploadStatus.Idle;
};

export type UploadLoading = {
  file: TUploadContent;
  status: UploadStatus.Loading;
  abortController: AbortController;
  progress: UploadProgress;
};

export type UploadSuccess = {
  file: TUploadContent;
  status: UploadStatus.Success;
  mxc: string;
};

export type UploadError = {
  file: TUploadContent;
  status: UploadStatus.Error;
  error: MatrixError;
};

export type Upload = UploadIdle | UploadLoading | UploadSuccess | UploadError;

export type UploadAtomAction =
  | {
      abortController: AbortController;
    }
  | {
      progress: UploadProgress;
    }
  | {
      mxc: string;
    }
  | {
      error: MatrixError;
    };

export const createUploadAtom = (file: TUploadContent) => {
  const baseUploadAtom = atom<Upload>({
    file,
    status: UploadStatus.Idle,
  });
  return atom<Upload, [UploadAtomAction], undefined>(
    (get) => get(baseUploadAtom),
    (get, set, update) => {
      const uploadState = get(baseUploadAtom);
      if ('abortController' in update) {
        set(baseUploadAtom, {
          status: UploadStatus.Loading,
          file,
          abortController: update.abortController,
          progress: { loaded: 0, total: file.size },
        });
        return;
      }
      if ('progress' in update && uploadState.status === UploadStatus.Loading) {
        set(baseUploadAtom, {
          ...uploadState,
          progress: update.progress,
        });
        return;
      }
      if ('mxc' in update) {
        set(baseUploadAtom, {
          status: UploadStatus.Success,
          file,
          mxc: update.mxc,
        });
        return;
      }
      if ('error' in update) {
        set(baseUploadAtom, {
          status: UploadStatus.Error,
          file,
          error: update.error,
        });
      }
    },
  );
};
export type TUploadAtom = ReturnType<typeof createUploadAtom>;

/**
 * The SDK drops an upload that makes no progress for 30 s, counted from the call, not from when
 * the browser gets to it. Over HTTP/1.1 a browser sends six requests per host and holds the rest,
 * so with every file started at once the held ones timed out unsent. Three leaves room for sync,
 * message sends and downloads.
 */
const MAX_CONCURRENT_UPLOADS = 3;
const enqueueUpload = createTaskQueue(MAX_CONCURRENT_UPLOADS);

type StartUploadOptions = {
  hideFilename?: boolean;
  onUpdate: (update: UploadAtomAction) => void;
  onProgress: (progress: UploadProgress) => void;
};

export const queueUpload = async (
  mx: MatrixClient,
  file: TUploadContent,
  { hideFilename, onUpdate, onProgress }: StartUploadOptions,
): Promise<void> => {
  const abortController = new AbortController();
  onUpdate({ abortController });
  await enqueueUpload(
    () =>
      uploadContent(mx, file, {
        hideFilename,
        abortController,
        onProgress,
        onSuccess: (mxc) => onUpdate({ mxc }),
        onError: (error) => onUpdate({ error }),
      }),
    abortController.signal,
  );
};

export const useBindUploadAtom = (
  mx: MatrixClient,
  uploadAtom: TUploadAtom,
  hideFilename?: boolean,
) => {
  const [upload, setUpload] = useAtom(uploadAtom);
  const { file } = upload;

  const handleProgress = useThrottle(
    useCallback((progress: UploadProgress) => setUpload({ progress }), [setUpload]),
    { immediate: true, wait: 200 },
  );

  const startUpload = useCallback(
    () => queueUpload(mx, file, { hideFilename, onUpdate: setUpload, onProgress: handleProgress }),
    [mx, file, hideFilename, setUpload, handleProgress],
  );

  const cancelUpload = useCallback(() => {
    if (upload.status === UploadStatus.Loading) {
      upload.abortController.abort();
    }
  }, [upload]);

  return {
    upload,
    startUpload,
    cancelUpload,
  };
};

export const createUploadAtomFamily = () =>
  atomFamily<TUploadContent, TUploadAtom>(createUploadAtom);
export type TUploadAtomFamily = ReturnType<typeof createUploadAtomFamily>;

export const createUploadFamilyObserverAtom = (
  uploadFamily: TUploadAtomFamily,
  uploads: TUploadContent[],
) => atom<Upload[]>((get) => uploads.map((upload) => get(uploadFamily(upload))));
export type TUploadFamilyObserverAtom = ReturnType<typeof createUploadFamilyObserverAtom>;

/**
 * Starts an upload that is still idle. It runs from an effect, not during render: a render can be
 * replayed (StrictMode, a suspended or interrupted render), and starting there sent the file
 * twice. The ref stops a second start while the first is in flight, StrictMode's double effect
 * run included.
 */
export const useStartIdleUpload = (
  status: UploadStatus,
  skip: boolean,
  startUpload: () => unknown,
) => {
  const started = useRef(false);
  useEffect(() => {
    if (status !== UploadStatus.Idle) {
      started.current = false;
      return;
    }
    if (skip || started.current) return;
    started.current = true;
    startUpload();
  }, [status, skip, startUpload]);
};
