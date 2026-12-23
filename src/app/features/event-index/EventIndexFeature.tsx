import { useEffect, useRef, useState } from 'react';
import { useMatrixClient } from '../../hooks/useMatrixClient';
import { useSetting } from '../../state/hooks/settings';
import { settingsAtom } from '../../state/settings';
import { accountStorage } from '../../state/accounts';
import { eventIndexSupported, tauriIndexBackend } from '../../utils/eventIndex/api';
import { EventIndexer } from '../../utils/eventIndex/EventIndexer';
import { getActiveIndexer, setActiveIndexer } from '../../utils/eventIndex/activeIndexer';

/**
 * Runs the desktop search index while the `encryptedSearchIndex` setting is on
 * (Settings › General › Message Search). Renders nothing.
 *
 * Unmounting (logout, a client restart) only closes the index; deleting it is
 * the settings switch's job, and logout's (`logoutClient`).
 */
export function EventIndexFeature() {
  const mx = useMatrixClient();
  const [enabled] = useSetting(settingsAtom, 'encryptedSearchIndex');
  const [tokenizer] = useSetting(settingsAtom, 'eventIndexTokenizer');
  const [crawlDelay] = useSetting(settingsAtom, 'eventIndexCrawlDelay');
  const [supported, setSupported] = useState(false);

  // Read by the indexer before each request and at open, so neither change
  // has to restart it.
  const crawlDelayRef = useRef(crawlDelay);
  const tokenizerRef = useRef(tokenizer);
  useEffect(() => {
    crawlDelayRef.current = crawlDelay;
  }, [crawlDelay]);

  useEffect(() => {
    let live = true;
    eventIndexSupported()
      .then((value) => {
        if (live) setSupported(value);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    if (!supported || !enabled) return undefined;

    const indexer = new EventIndexer(mx, {
      backend: tauriIndexBackend,
      tokenizer: tokenizerRef.current,
      crawlDelay: () => crawlDelayRef.current,
      storage: accountStorage,
    });
    setActiveIndexer(indexer);
    indexer.open().catch((e) => {
      // The status carries the error to the settings page.
      console.warn('[event-index] could not open the search index', e);
    });

    return () => {
      if (getActiveIndexer() === indexer) setActiveIndexer(null);
      indexer.close().catch(() => undefined);
    };
  }, [mx, supported, enabled]);

  useEffect(() => {
    tokenizerRef.current = tokenizer;
    getActiveIndexer()
      ?.setTokenizer(tokenizer)
      .catch((e) => console.warn('[event-index] could not change the tokenizer', e));
  }, [tokenizer]);

  return null;
}
