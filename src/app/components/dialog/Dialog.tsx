import { ComponentProps, createContext, ReactNode, useContext, useId } from 'react';
import classNames from 'classnames';
// eslint-disable-next-line no-restricted-imports -- this is the wrapper the rule points to
import { as, Dialog as BaseDialog, Modal as BaseModal, Text } from 'folds';
import { InMenuContext } from '../menu';
import { Overlay } from '../menu/styles.css';

const TitleIdContext = createContext<string | undefined>(undefined);

/** Whether this is drawn in a dialog, and so is no page of its own. */
export const useInDialog = (): boolean => useContext(TitleIdContext) !== undefined;

function DialogContext({ titleId, children }: { titleId: string; children: ReactNode }) {
  return (
    <InMenuContext.Provider value={false}>
      <TitleIdContext.Provider value={titleId}>{children}</TitleIdContext.Provider>
    </InMenuContext.Provider>
  );
}

const useDialogProps = (label: string | undefined, titleId: string) => ({
  role: 'dialog',
  'aria-modal': true,
  'aria-label': label,
  'aria-labelledby': label ? undefined : titleId,
  tabIndex: -1,
});

/** folds' Dialog, announced as one. Named by the `DialogTitle` inside it, or by `aria-label`. */
export const Dialog = as<'div', Pick<ComponentProps<typeof BaseDialog>, 'variant'>>(
  ({ 'aria-label': label, className, ...props }, ref) => {
    const titleId = useId();
    return (
      <DialogContext titleId={titleId}>
        <BaseDialog
          {...useDialogProps(label, titleId)}
          className={classNames(Overlay, className)}
          {...props}
          ref={ref}
        />
      </DialogContext>
    );
  },
);

/** folds' Modal, likewise. */
export const Modal = as<
  'div',
  Pick<ComponentProps<typeof BaseModal>, 'variant' | 'size' | 'flexHeight'>
>(({ 'aria-label': label, className, ...props }, ref) => {
  const titleId = useId();
  return (
    <DialogContext titleId={titleId}>
      <BaseModal
        {...useDialogProps(label, titleId)}
        className={classNames(Overlay, className)}
        {...props}
        ref={ref}
      />
    </DialogContext>
  );
});

/** The heading that names the dialog it is in. */
export const DialogTitle = as<'h2', ComponentProps<typeof Text>>(
  ({ as: AsTitle = 'h2', ...props }, ref) => (
    <Text as={AsTitle} size="H4" id={useContext(TitleIdContext)} {...props} ref={ref} />
  ),
);
