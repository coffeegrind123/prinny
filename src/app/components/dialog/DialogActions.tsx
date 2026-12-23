import { ReactNode } from 'react';
import { Box, Button, Text } from 'folds';
import { Design } from '../../design/scope';
import { useDesign } from '../../design/useDesign';

type DialogActionsProps = {
  onCancel: () => void;
  /** The button that does what the dialog is for. */
  children: ReactNode;
};

/**
 * The end of a dialog: Cancel, then the action, at the right. Classic keeps the action alone
 * across the whole width, with the cross in the corner as the way out.
 */
export function DialogActions({ onCancel, children }: DialogActionsProps) {
  if (useDesign() === Design.Classic) {
    return children;
  }
  return (
    <Box data-dialog-actions shrink="No" gap="200" justifyContent="End" wrap="Wrap">
      <Button type="button" variant="Secondary" fill="Soft" onClick={() => onCancel()}>
        <Text size="B400">Cancel</Text>
      </Button>
      {children}
    </Box>
  );
}
