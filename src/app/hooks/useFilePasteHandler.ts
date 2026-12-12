import { useCallback, ClipboardEventHandler } from 'react';
import { getDataTransferFiles } from '../utils/dom';
import { isLongPaste, longPasteFile } from '../utils/longTextPaste';
import { useSetting } from '../state/hooks/settings';
import { settingsAtom } from '../state/settings';

/**
 * Hands pasted files to `onPaste`; with the long-paste setting on, also pasted text too long to
 * insert (it would make the editor sluggish and the message a wall), as a text file.
 */
export const useFilePasteHandler = (onPaste: (file: File[]) => void): ClipboardEventHandler => {
  const [longPasteAsFile] = useSetting(settingsAtom, 'longPasteAsFile');
  return useCallback(
    (evt) => {
      const files = getDataTransferFiles(evt.clipboardData) ?? [];
      const text = evt.clipboardData.getData('text/plain');
      if (longPasteAsFile && isLongPaste(text)) {
        // Keeps the editor from inserting the text as well.
        evt.preventDefault();
        files.push(longPasteFile(text));
      }
      if (files.length > 0) {
        onPaste(files);
      }
    },
    [onPaste, longPasteAsFile],
  );
};
