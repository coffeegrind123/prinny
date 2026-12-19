import { useMemo } from 'react';
import { useSpecVersions } from './useSpecVersions';
import { ReportApi, roomReportApi, userReportApi } from '../utils/report';

/** Which room and user report APIs the homeserver serves; undefined when it serves none. */
export const useReportSupport = (): { room?: ReportApi; user?: ReportApi } => {
  const specs = useSpecVersions();

  return useMemo(() => ({ room: roomReportApi(specs), user: userReportApi(specs) }), [specs]);
};
