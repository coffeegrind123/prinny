import { useSetting } from '../state/hooks/settings';
import { settingsAtom } from '../state/settings';
import { Design, resolveDesign } from './scope';

export const useDesign = (): Design => {
  const [uiDesign] = useSetting(settingsAtom, 'uiDesign');
  return resolveDesign(uiDesign);
};
