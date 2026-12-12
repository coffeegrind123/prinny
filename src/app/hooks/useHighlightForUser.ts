import { useEffect, useReducer } from 'react';
import { MatrixClient, MatrixEvent, MatrixEventEvent } from 'matrix-js-sdk';
import { isHighlightForUser } from '../utils/pushHighlight';

// The SDK caches an event's push actions at first sight. For an encrypted event that is the
// ciphertext, which never highlights, and it only corrects the cache on decryption while the
// event is unread. Recalculate on decryption and re-render, since nothing else re-renders the row.
export const useHighlightForUser = (mx: MatrixClient, mEvent: MatrixEvent): boolean => {
  const [, rerender] = useReducer((n: number) => n + 1, 0);

  useEffect(() => {
    const handleDecrypted = () => {
      mx.getPushActionsForEvent(mEvent, true);
      rerender();
    };
    mEvent.on(MatrixEventEvent.Decrypted, handleDecrypted);
    return () => {
      mEvent.removeListener(MatrixEventEvent.Decrypted, handleDecrypted);
    };
  }, [mx, mEvent]);

  return isHighlightForUser(mx, mEvent);
};
