import { Room } from 'matrix-js-sdk';
import { TUploadItem } from '../state/room/roomInputDrafts';
import { encryptFile } from './matrix';
import { safeFile } from './mimeTypes';
import { stripMetadata } from './stripMetadata';

/**
 * Turns picked/dropped/pasted/shared files into composer attachment items,
 * encrypting them first when the destination room is encrypted.
 *
 * Shared by every path that puts a file into a composer — the paperclip
 * button, drag-and-drop, paste, and the Android share sheet — so that the
 * encryption decision cannot be made in one place and forgotten in another.
 * Getting that wrong in a new caller would upload plaintext into an encrypted
 * room, which is not a failure anything downstream would report.
 *
 * `safeFile` first: the MIME type a picker (or another Android app) attaches to
 * a file is not trustworthy, and it is what decides how the file renders for
 * everyone in the room.
 *
 * Then `stripMetadata`: a photo's EXIF carries where it was taken, and the
 * upload has to be stripped before it is encrypted, since nothing can read it
 * afterwards. Thumbnails and dimensions come from the same stripped file.
 *
 * A file whose encryption rejects is never sent in the clear: it is left out
 * and returned in `failed`, for the caller to report.
 *
 * One file at a time: each is held in memory whole, more than once, and a
 * phone kills the WebView when a big selection is read in parallel.
 */
export const filesToUploadItems = async (
  room: Room,
  files: File[],
): Promise<{ items: TUploadItem[]; failed: File[] }> => {
  const encrypt = room.hasEncryptionStateEvent();
  const items: TUploadItem[] = [];
  const failed: File[] = [];

  for (const picked of files) {
    const file = await stripMetadata(safeFile(picked));
    const metadata = { markedAsSpoiler: false };
    if (!encrypt) {
      items.push({ file, originalFile: file, encInfo: undefined, metadata });
      continue;
    }
    try {
      items.push({ ...(await encryptFile(file)), metadata });
    } catch (error) {
      console.error(`Could not encrypt ${picked.name}`, error);
      failed.push(picked);
    }
  }

  return { items, failed };
};
