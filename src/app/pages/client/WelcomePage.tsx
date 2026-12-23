import { lazy, Suspense } from 'react';
import { Page } from '../../components/page';

// Carries all of CHANGELOG.md, which grows with every release, so it loads with this page
// instead of with the app.
const Changelog = lazy(() =>
  import('../../features/changelog/Changelog').then((module) => ({ default: module.Changelog })),
);

// Used to be a Cinny-logo + Source/Support buttons hero. Replaced with the
// changelog viewer so the empty-state screen always tells the user what's
// new since the last release. Source lives at cinny/CHANGELOG.md (baked
// in via Vite `?raw` import).
export function WelcomePage() {
  return (
    <Suspense fallback={<Page />}>
      <Changelog />
    </Suspense>
  );
}
