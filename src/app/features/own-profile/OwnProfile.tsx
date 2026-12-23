import {
  ComponentProps,
  MouseEventHandler,
  ReactNode,
  RefObject,
  useEffect,
  useRef,
  useState,
} from 'react';
import { FocusTrap } from '../../components/focus-trap';
import { PopOut, RectCords } from 'folds';
import { Modal500 } from '../../components/Modal500';
import { Settings, SettingsPages } from '../settings';
import { useKeybind } from '../../hooks/useKeybind';
import { stopPropagation } from '../../utils/keyboard';
import { OwnProfileCard } from './OwnProfileCard';

// The focus trap closes the card on the same press that reaches the trigger,
// so a click on the trigger right after a close is that same press. A click
// from the keyboard (`detail` 0) never is.
const REOPEN_GUARD_MS = 300;

/** Whether a press landed in something opened from the card, such as the avatar's viewer. */
const isInLayerAbove = (target: Node, card: HTMLElement): boolean => {
  const portal = document.getElementById('portalContainer');
  if (!portal?.contains(target)) return false;
  const cardLayer = [...portal.children].find((layer) => layer.contains(card));
  return !cardLayer?.contains(target);
};

type OwnProfileProps = Pick<ComponentProps<typeof PopOut>, 'position' | 'align' | 'offset'> & {
  children: (props: {
    triggerRef: RefObject<HTMLButtonElement | null>;
    cardOpen: boolean;
    settingsOpen: boolean;
    toggleCard: MouseEventHandler<HTMLElement>;
    openSettings: () => void;
  }) => ReactNode;
};

/**
 * Your profile card and your settings, behind whatever button `children` draws: the avatar at the
 * bottom of the rail, or the profile in the top bar. Only one of the two is mounted, so this also
 * owns the `open-settings` shortcut.
 */
export function OwnProfile({ position, align, offset, children }: OwnProfileProps) {
  const [settings, setSettings] = useState<{ page?: SettingsPages }>();
  const [cardCords, setCardCords] = useState<RectCords>();
  const closedAtRef = useRef(0);
  const cardRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const closeCard = () => {
    closedAtRef.current = Date.now();
    setCardCords(undefined);
  };
  const openSettings = (page?: SettingsPages) => {
    setCardCords(undefined);
    setSettings({ page });
  };
  const closeSettings = () => setSettings(undefined);
  useKeybind('open-settings', () => setSettings((open) => (open ? undefined : {})));

  // Close on any press outside the card. The focus trap alone misses presses
  // on elements that swallow focus, such as the timeline's scroller.
  useEffect(() => {
    if (!cardCords) {
      return undefined;
    }
    const handlePress = (evt: PointerEvent) => {
      const target = evt.target as Node | null;
      const card = cardRef.current;
      if (!target || !card || card.contains(target) || triggerRef.current?.contains(target)) {
        return;
      }
      if (isInLayerAbove(target, card)) {
        return;
      }
      closedAtRef.current = Date.now();
      setCardCords(undefined);
    };
    document.addEventListener('pointerdown', handlePress, true);
    return () => document.removeEventListener('pointerdown', handlePress, true);
  }, [cardCords]);

  const toggleCard: MouseEventHandler<HTMLElement> = (evt) => {
    if (cardCords) {
      closeCard();
      return;
    }
    if (evt.detail > 0 && Date.now() - closedAtRef.current < REOPEN_GUARD_MS) {
      return;
    }
    setCardCords(evt.currentTarget.getBoundingClientRect());
  };

  return (
    <>
      <PopOut
        anchor={cardCords}
        position={position}
        align={align}
        offset={offset}
        content={
          <FocusTrap
            focusTrapOptions={{
              initialFocus: () => cardRef.current ?? false,
              onDeactivate: closeCard,
              clickOutsideDeactivates: true,
              setReturnFocus: () => triggerRef.current ?? false,
              escapeDeactivates: stopPropagation,
            }}
          >
            <OwnProfileCard ref={cardRef} requestClose={closeCard} openSettings={openSettings} />
          </FocusTrap>
        }
      >
        {children({
          triggerRef,
          cardOpen: !!cardCords,
          settingsOpen: !!settings,
          toggleCard,
          openSettings: () => openSettings(),
        })}
      </PopOut>
      {settings && (
        <Modal500 requestClose={closeSettings}>
          <Settings initialPage={settings.page} requestClose={closeSettings} />
        </Modal500>
      )}
    </>
  );
}
