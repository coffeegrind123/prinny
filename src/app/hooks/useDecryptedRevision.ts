import { useEffect, useState } from 'react';
import { MatrixEvent, MatrixEventEvent } from 'matrix-js-sdk';

/** Re-renders when `mEvent` is decrypted, now or when its key arrives later. */
export const useDecryptedRevision = (mEvent: MatrixEvent): void => {
  const [, setRevision] = useState(0);
  // What this render draws. Decryption can end before the effect below listens for it.
  const drawnType = mEvent.getType();

  useEffect(() => {
    if (!mEvent.isEncrypted()) return undefined;
    const redraw = () => setRevision((n) => n + 1);
    if (mEvent.getType() !== drawnType) redraw();
    mEvent.on(MatrixEventEvent.Decrypted, redraw);
    return () => {
      mEvent.removeListener(MatrixEventEvent.Decrypted, redraw);
    };
  }, [mEvent, drawnType]);
};
