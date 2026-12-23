/**
 * What opened an overlay, and where focus goes when it closes.
 *
 * The opener is what had focus. Safari does not focus a button when it is clicked, so with
 * nothing focused it is the control the pointer last pressed.
 */
const FOCUSABLE = 'a[href], button, input, textarea, select, [tabindex], [contenteditable=true]';

let pressed: Element | null = null;
let byPointer = false;

if (typeof window !== 'undefined') {
  window.addEventListener(
    'pointerdown',
    (evt) => {
      byPointer = true;
      pressed = evt.target instanceof Element ? evt.target.closest(FOCUSABLE) : null;
    },
    true,
  );
  window.addEventListener(
    'keydown',
    () => {
      byPointer = false;
    },
    true,
  );
}

export const openedByPointer = (): boolean => byPointer;

export type Layer = {
  container: () => HTMLElement | null;
  /** Nearest first. The opener is often a menu row that is gone by the time focus returns. */
  openers: HTMLElement[];
  /** Close this overlay, as pressing Escape in it would. */
  close?: () => void;
};

const layers: Layer[] = [];

export const findOpeners = (): HTMLElement[] => {
  const active = document.activeElement;
  const opener = active && active !== document.body ? active : pressed;
  if (!(opener instanceof HTMLElement)) return [];
  const parent = [...layers].reverse().find((layer) => layer.container()?.contains(opener));
  return [opener, ...(parent?.openers ?? [])];
};

/** The menu that opened this overlay, if one did: its row had focus. */
export const findParentMenu = (openers: HTMLElement[]): Layer | undefined =>
  layers.find(
    (layer) =>
      layer.container()?.getAttribute('role') === 'menu' &&
      openers[0] !== undefined &&
      layer.container()?.contains(openers[0]),
  );

export const addLayer = (layer: Layer): (() => void) => {
  layers.push(layer);
  return () => {
    layers.splice(layers.indexOf(layer), 1);
  };
};

const isEditable = (el: HTMLElement): boolean =>
  el.isContentEditable || el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement;

/**
 * Escape while typing in the overlay. An empty field closes it at once. A filled one is left
 * first and the next Escape closes, so that one key press cannot throw away what was typed.
 */
export const escapeFromField = (
  evt: KeyboardEvent,
  container: HTMLElement | null,
): boolean | undefined => {
  const field = document.activeElement;
  if (!(field instanceof HTMLElement) || !container?.contains(field) || !isEditable(field)) {
    return undefined;
  }
  if (evt.isComposing) return false;
  const text =
    field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement
      ? field.value
      : field.textContent;
  if (!text) {
    evt.stopPropagation();
    return true;
  }
  // After the field's own handler: a search field clears itself and keeps focus.
  setTimeout(() => {
    if (document.activeElement === field && container.isConnected) container.focus();
  });
  return false;
};

const isTouch = (): boolean => window.matchMedia('(pointer: coarse)').matches;

/**
 * Give focus back, unless something took it: a row that opened a dialog, Reply putting the caret
 * in the composer. On touch a text field is left alone, since focusing it brings up the keyboard.
 */
export const returnFocus = (openers: HTMLElement[]): void => {
  const active = document.activeElement;
  if (active && active !== document.body) return;
  const opener = openers.find((el) => el.isConnected && el.checkVisibility());
  if (!opener || (isTouch() && isEditable(opener))) return;
  opener.focus({ preventScroll: true });
};

/** Where focus starts inside an overlay. Undefined leaves it where it is. */
export const findInitialFocus = (container: HTMLElement): HTMLElement | undefined => {
  const active = document.activeElement;
  // An `autoFocus` field already took it.
  if (active instanceof HTMLElement && container.contains(active)) return active;

  const role = container.getAttribute('role');
  if (role === 'menu') {
    // After a click no row is highlighted until an arrow key asks for one.
    if (byPointer) return container;
    return (
      container.querySelector<HTMLElement>('[role=menuitemradio][aria-checked=true]') ??
      container.querySelector<HTMLElement>('[role^=menuitem]:not(:disabled)') ??
      container
    );
  }
  if (role === 'dialog') {
    // A field, when the dialog is for filling in; not the search field of one with pages.
    const field =
      !isTouch() && !container.querySelector('nav')
        ? container.querySelector<HTMLElement>(
            'input:not([type=checkbox], [type=radio], [type=range], [type=file], [type=hidden], :disabled), textarea:not(:disabled)',
          )
        : null;
    return field ?? container;
  }
  return undefined;
};

let inertCount = 0;

/** Make the app behind a modal dialog inert, until every such dialog is gone. */
export const holdAppInert = (): (() => void) => {
  const app = document.getElementById('root');
  inertCount += 1;
  if (app) app.inert = true;
  return () => {
    inertCount -= 1;
    if (app && inertCount === 0) app.inert = false;
  };
};
