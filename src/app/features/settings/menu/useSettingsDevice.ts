import { useMemo } from 'react';
import { ScreenSize, useScreenSizeContext } from '../../../hooks/useScreenSize';
import { useIsAndroid } from '../../../hooks/useIsAndroid';
import { useTauriDesktop } from '../../../hooks/useTauriDesktop';
import type { SettingsDevice } from './catalog';

export const useSettingsDevice = (): SettingsDevice => {
  const phone = useScreenSizeContext() === ScreenSize.Mobile;
  const android = useIsAndroid();
  const desktop = useTauriDesktop();

  return useMemo(() => ({ phone, android, desktop }), [phone, android, desktop]);
};
