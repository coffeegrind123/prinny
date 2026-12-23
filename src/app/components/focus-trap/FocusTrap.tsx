import {
  cloneElement,
  ComponentProps,
  createContext,
  ReactElement,
  ReactNode,
  Ref,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
// eslint-disable-next-line no-restricted-imports -- this is the wrapper the rule points to
import { FocusTrap as BaseFocusTrap } from 'focus-trap-react';
import { Design } from '../../design/scope';
import { useDesign } from '../../design/useDesign';
import { stopPropagation } from '../../utils/keyboard';
import {
  addLayer,
  escapeFromField,
  findInitialFocus,
  findOpeners,
  findParentMenu,
  holdAppInert,
  returnFocus,
} from './opener';

type FocusTrapProps = Omit<ComponentProps<typeof BaseFocusTrap>, 'children'> & {
  children: ReactNode;
  /** Escape belongs to what is focused, such as an editor that discards its change with it. */
  keepsEscape?: (evt: KeyboardEvent) => boolean;
};

const OpenerContext = createContext<HTMLElement | undefined>(undefined);

/** The control that opened the overlay this is in. */
export const useOpener = (): HTMLElement | undefined => useContext(OpenerContext);

/**
 * focus-trap-react, with the parts every menu and dialog here needs:
 *
 *   open   ─► focus moves in: a field, the current row, or the overlay itself
 *   close  ─► focus goes back to the opener, unless something else took it
 *
 * The child must be the overlay's own element, or forward its ref to it.
 */
export function FocusTrap({ children, focusTrapOptions, keepsEscape, ...props }: FocusTrapProps) {
  const child = children as ReactElement<{ ref?: Ref<HTMLElement> }>;
  const [openers] = useState(findOpeners);
  const containerRef = useRef<HTMLElement | null>(null);

  // Prinny closes a menu that opened a dialog (it is hidden meanwhile, see PrinnyComponents);
  // in Classic the menu is there again after the dialog.
  const menuCloses = useDesign() === Design.Prinny;
  const closeRef = useRef<() => void>(undefined);
  useLayoutEffect(() => {
    const { onDeactivate } = focusTrapOptions ?? {};
    closeRef.current = onDeactivate && (() => onDeactivate({} as never));
  });

  useLayoutEffect(() => {
    const container = containerRef.current;
    const removeLayer = addLayer({
      container: () => containerRef.current,
      openers,
      close: () => closeRef.current?.(),
    });
    const modal = container?.getAttribute('aria-modal') === 'true';
    const releaseApp = modal ? holdAppInert() : undefined;
    const menu = modal && menuCloses ? findParentMenu(openers) : undefined;
    return () => {
      removeLayer();
      releaseApp?.();
      // Once the commit is over, and before anything is painted. The dialog may only have been
      // redrawn, or gone because the menu went.
      queueMicrotask(() => {
        if (menu && !container?.isConnected && menu.container()?.isConnected) {
          menu.close?.();
        }
      });
      // After React's commit: slate ignores focus events that arrive during one.
      setTimeout(() => returnFocus(openers));
    };
  }, [openers, menuCloses]);

  const options = focusTrapOptions ?? {};
  const { initialFocus, isKeyForward, isKeyBackward, escapeDeactivates } = options;
  // A menu moves by arrow keys itself, with Home, End and letters; here only Tab is left.
  const unlessMenu = (isKey: ((evt: KeyboardEvent) => boolean) | undefined, shift: boolean) =>
    isKey &&
    ((evt: KeyboardEvent) =>
      containerRef.current?.getAttribute('role') === 'menu'
        ? evt.key === 'Tab' && evt.shiftKey === shift
        : isKey(evt));

  const childRef = child.props.ref;

  return (
    <OpenerContext.Provider value={openers[0]}>
      <BaseFocusTrap
        {...props}
        focusTrapOptions={{
          ...options,
          initialFocus:
            initialFocus === false || initialFocus === undefined
              ? () => (containerRef.current && findInitialFocus(containerRef.current)) ?? false
              : initialFocus,
          returnFocusOnDeactivate: false,
          escapeDeactivates:
            escapeDeactivates === stopPropagation
              ? (evt) =>
                  !keepsEscape?.(evt) &&
                  (escapeFromField(evt, containerRef.current) ?? stopPropagation(evt))
              : escapeDeactivates,
          ...(isKeyForward ? { isKeyForward: unlessMenu(isKeyForward, false) } : {}),
          ...(isKeyBackward ? { isKeyBackward: unlessMenu(isKeyBackward, true) } : {}),
        }}
      >
        {cloneElement(child, {
          ref: (node: HTMLElement | null) => {
            containerRef.current = node;
            if (typeof childRef === 'function') childRef(node);
            else if (childRef) childRef.current = node;
          },
        })}
      </BaseFocusTrap>
    </OpenerContext.Provider>
  );
}
