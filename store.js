// Select the appropriate storage backend based on platform capabilities.
// Firefox for Android doesn't support the bookmarks API, so we fall back
// to browser.storage.local there.

let storeModule;

if (typeof browser.bookmarks !== 'undefined') {
  storeModule = await import('./bookmarks-store.js');
} else {
  storeModule = await import('./local-storage-store.js');
}

export const annotationStore = storeModule.annotationStore;
