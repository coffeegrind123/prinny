import { useMatch } from 'react-router-dom';
import { getDirectArchivedPath, getDirectCreatePath, getDirectPath } from '../../pages/pathUtils';

export const useDirectSelected = (): boolean => {
  const directMatch = useMatch({
    path: getDirectPath(),
    caseSensitive: true,
    end: false,
  });

  return !!directMatch;
};

export const useDirectCreateSelected = (): boolean => {
  const match = useMatch({
    path: getDirectCreatePath(),
    caseSensitive: true,
    end: false,
  });

  return !!match;
};

export const useDirectArchivedSelected = (): boolean => {
  const match = useMatch({
    path: getDirectArchivedPath(),
    caseSensitive: true,
    end: false,
  });

  return !!match;
};
