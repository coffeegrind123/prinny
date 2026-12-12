import { describe, expect, it, vi } from 'vitest';
import { onTabPress } from './keyboard';

const tab = (defaultPrevented = false) => ({
  key: 'Tab',
  which: 9,
  altKey: false,
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  defaultPrevented,
  preventDefault: vi.fn(),
});

describe('onTabPress', () => {
  it('runs on Tab', () => {
    const callback = vi.fn();
    onTabPress(tab(), callback);
    expect(callback).toHaveBeenCalledTimes(1);
  });

  it('does not run on a press an earlier handler already took', () => {
    // The menu's window capture listener and the focused item's onKeyDown both see one press.
    const callback = vi.fn();
    onTabPress(tab(true), callback);
    expect(callback).not.toHaveBeenCalled();
  });
});
