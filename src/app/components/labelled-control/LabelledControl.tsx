import { ComponentProps, createContext, forwardRef, useContext } from 'react';
// eslint-disable-next-line no-restricted-imports -- these are the wrappers the rule points to
import { Checkbox as BaseCheckbox, Switch as BaseSwitch } from 'folds';

/** The ID of the text that names the controls beside it, such as a setting's title. */
export const ControlLabelContext = createContext<string | undefined>(undefined);

const useLabel = (label: string | undefined, labelledBy: string | undefined) => {
  const contextId = useContext(ControlLabelContext);
  return label ? undefined : (labelledBy ?? contextId);
};

/** folds' Switch, named by the title of the setting it is in. */
export const Switch = forwardRef<HTMLButtonElement, ComponentProps<typeof BaseSwitch>>(
  ({ 'aria-labelledby': labelledBy, ...props }, ref) => (
    <BaseSwitch aria-labelledby={useLabel(props['aria-label'], labelledBy)} {...props} ref={ref} />
  ),
);

/** folds' Checkbox, likewise. */
export const Checkbox = forwardRef<HTMLInputElement, ComponentProps<typeof BaseCheckbox>>(
  ({ 'aria-labelledby': labelledBy, ...props }, ref) => (
    <BaseCheckbox
      aria-labelledby={useLabel(props['aria-label'], labelledBy)}
      {...props}
      ref={ref}
    />
  ),
);
