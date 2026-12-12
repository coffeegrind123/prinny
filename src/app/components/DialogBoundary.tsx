import { ReactNode, useEffect } from 'react';
import { ErrorBoundary } from './ErrorBoundary';

function Dismiss({ dismiss }: { dismiss: () => void }) {
  useEffect(() => {
    dismiss();
  }, [dismiss]);
  return null;
}

type DialogBoundaryProps = {
  /** Closes the dialog. It must unmount the boundary, which resets it for the next opening. */
  dismiss: () => void;
  children: ReactNode;
};

/**
 * An app-level dialog (settings, a profile card, create room) is mounted beside the client, so a
 * render error in one unmounted the whole client, a running call with it. A dialog that cannot
 * render closes instead.
 */
export function DialogBoundary({ dismiss, children }: DialogBoundaryProps) {
  return <ErrorBoundary fallback={<Dismiss dismiss={dismiss} />}>{children}</ErrorBoundary>;
}
