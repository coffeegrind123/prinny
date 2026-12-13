import React from 'react';
import { Archive, ArchiveRestore, LucideIcon } from 'lucide-react';
import type { IconSrc } from 'folds';

// folds IconSrc render functions, drawn like the lucide icons in src/folds
const lucideIcon =
  (Comp: LucideIcon): IconSrc =>
  () =>
    React.createElement(Comp, {
      width: '100%',
      height: '100%',
      fill: 'none',
      stroke: 'currentColor',
    });

export const ArchiveIcon = lucideIcon(Archive);
export const UnarchiveIcon = lucideIcon(ArchiveRestore);
