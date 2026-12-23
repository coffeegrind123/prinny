import { AppWindow, Brush, Key, Keyboard, Palette, PanelLeft } from 'lucide-react';
import { outline } from '../../../../folds/icons';

/** Icons only the settings menu uses. folds' `Icons` is a fixed set of names. */
export const menuIcons = {
  AppWindow: outline(AppWindow),
  Brush: outline(Brush),
  Key: outline(Key),
  Keyboard: outline(Keyboard),
  Palette: outline(Palette),
  PanelLeft: outline(PanelLeft),
};
