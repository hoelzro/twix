// Sync module — periodic push/pull with TiddlyWiki server.
// Uses browser.alarms for periodic sync and a push queue in
// browser.storage.local for offline-first operation.

import { annotationStore } from './store.js';

const SYNC_ALARM_NAME = 'twix-sync';
const SYNC_INTERVAL_MINUTES = 30;

async function getSyncState() {
  let result = await browser.storage.local.get([
    'twix_server_url',
    'twix_last_sync',
    'twix_push_queue',
  ]);

  return {
    serverURL: result.twix_server_url || null,
    lastSync: result.twix_last_sync || 0,
    pushQueue: result.twix_push_queue || [],
  };
}

async function performSync() {
  let { serverURL, lastSync, pushQueue } = await getSyncState();

  if (!serverURL) return;

  try {
    // 1. Pull
    let pullResponse = await fetch(serverURL + '/twix/sync?since=' + lastSync);
    if (!pullResponse.ok) {
      console.error('Twix sync pull failed:', pullResponse.status);
      return;
    }

    let { highlights: remoteHighlights, synced_at } = await pullResponse.json();

    // 2. Merge pulled highlights into local store
    for (let h of remoteHighlights) {
      await annotationStore.addAnnotation(h.url, {
        text: h.text,
        annotation: h.annotation,
        metadata: h.metadata,
        pageTitle: h.pageTitle,
      }, h.id);
    }

    // 3. Push
    let toPush;
    if (lastSync === 0) {
      // First sync: push all local annotations so the server gets everything
      let allAnnotations = await annotationStore.getAllAnnotations();
      toPush = allAnnotations.map(function(a) {
        return {
          id: a.id,
          url: a.url,
          pageTitle: a.pageTitle || null,
          text: a.text,
          annotation: a.annotation,
          metadata: a.metadata,
          modified: a.modified || parseInt(a.id, 10) || Date.now(),
        };
      });
    } else {
      toPush = pushQueue;
    }

    if (toPush.length > 0) {
      let pushResponse = await fetch(serverURL + '/twix/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(toPush),
      });

      if (!pushResponse.ok) {
        console.error('Twix sync push failed:', pushResponse.status);
        return;
      }
    }

    // 4. Clear queue and update timestamp
    await browser.storage.local.set({
      twix_push_queue: [],
      twix_last_sync: synced_at,
    });
  } catch (e) {
    // Network error or server unreachable — silently fail, retry next cycle
    console.error('Twix sync error:', e);
  }
}

// Add a highlight to the push queue
export async function enqueueHighlight(highlight) {
  let { twix_push_queue } = await browser.storage.local.get('twix_push_queue');
  let queue = twix_push_queue || [];
  queue.push(highlight);
  await browser.storage.local.set({ twix_push_queue: queue });
}

// Set up periodic sync
browser.alarms.create(SYNC_ALARM_NAME, { periodInMinutes: SYNC_INTERVAL_MINUTES });

browser.alarms.onAlarm.addListener(function(alarm) {
  if (alarm.name === SYNC_ALARM_NAME) {
    performSync().catch(function(e) {
      console.error('Twix sync alarm error:', e);
    });
  }
});

// Also sync on startup
performSync().catch(function(e) {
  console.error('Twix sync startup error:', e);
});
