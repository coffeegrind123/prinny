import { useSetting } from '../state/hooks/settings';
import { settingsAtom } from '../state/settings';
import { SegmentedPicker } from '../features/settings/menu/SegmentedPicker';
import { useDesign } from './useDesign';
import { Design } from './scope';

export function DesignSelector() {
  const design = useDesign();
  const [, setDesign] = useSetting(settingsAtom, 'uiDesign');

  return (
    <SegmentedPicker
      label="Design"
      options={[
        { value: Design.Prinny, name: 'Prinny' },
        { value: Design.Classic, name: 'Prinny Classic' },
      ]}
      value={design}
      onChange={setDesign}
    />
  );
}
