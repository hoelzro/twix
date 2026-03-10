import { annotationStore } from './store.js';
import { enqueueHighlight } from './sync.js';
import { prompt } from './prompt.js';

const FOLLOW_UP_ID = 'follow-up';
const HIGHLIGHT_ID = 'highlight';
const ANNOTATE_ID  = 'annotate';

if (browser.menus) {
  browser.menus.create({
    id: FOLLOW_UP_ID,
    title: 'Follow Up',
    contexts: ['link'],
  });

  browser.menus.create({
    id: HIGHLIGHT_ID,
    title: 'Highlight',
    contexts: ['selection'],
  });

  browser.menus.create({
    id: ANNOTATE_ID,
    title: 'Annotate',
    contexts: ['selection'],
  });
}

function addAsyncListener(event, listener) {
  event.addListener(function(...args) {
    return listener.apply(this, args).catch(function(e) {
      console.error(e);
    });
  });
}

if (browser.menus) addAsyncListener(browser.menus.onClicked, async function(info, tab) {
  let newAnnotationId = null;

  switch(info.menuItemId) {
    case FOLLOW_UP_ID:
      await annotationStore.addFollowUp(tab.url, info.linkUrl);
      break;
    case HIGHLIGHT_ID:
      {
        let selectionMetadata = await browser.tabs.sendMessage(tab.id, {
          type: 'getSelectionMetadata',
        }, {
          frameId: info.frameId,
        });

        newAnnotationId = await annotationStore.addAnnotation(tab.url, {
          annotation: null,
          text: info.selectionText,
          metadata: selectionMetadata,
          pageTitle: tab.title,
        });

        await enqueueHighlight({
          id: newAnnotationId,
          url: tab.url,
          pageTitle: tab.title,
          text: info.selectionText,
          annotation: null,
          metadata: selectionMetadata,
          modified: Date.now(),
        });
      }

      break;
    case ANNOTATE_ID:
      {
        let selectionMetadata = await browser.tabs.sendMessage(tab.id, {
          type: 'getSelectionMetadata',
        }, {
          frameId: info.frameId,
        });

        let annotation = await prompt('Annotation');
        newAnnotationId = await annotationStore.addAnnotation(tab.url, {
          annotation,
          text: info.selectionText,
          metadata: selectionMetadata,
          pageTitle: tab.title,
        });

        await enqueueHighlight({
          id: newAnnotationId,
          url: tab.url,
          pageTitle: tab.title,
          text: info.selectionText,
          annotation,
          metadata: selectionMetadata,
          modified: Date.now(),
        });
      }
      break;
  }

  let annotations = await annotationStore.getAnnotations(tab.url);

  if(newAnnotationId && info.targetElementId) {
    let newAnnotation = annotations.find(a => a.id == newAnnotationId);
    if(newAnnotation) {
      newAnnotation.expectedElementId = info.targetElementId;
    }
  }

  let followUps = await annotationStore.getFollowUps(tab.url);

  browser.tabs.sendMessage(tab.id, {
    type: 'annotationUpdate',
    annotations: annotations,
    followUps: followUps,
  }, {
    frameId: info.frameId,
  });
});

addAsyncListener(browser.runtime.onMessage, async function(request, sender) {
  if(request.type == 'ready') {
    browser.tabs.sendMessage(sender.tab.id, {
      type: 'annotationUpdate',
      annotations: await annotationStore.getAnnotations(sender.url),
      followUps: await annotationStore.getFollowUps(sender.url),
    }, {
      frameId: sender.frameId,
    });

    return {
      ok: true,
    };
  } else if(request.type == 'showNotification') {
    let { annotation, message } = request;
    let title = 'Annotation Match Issue';

    if (browser.notifications) {
      browser.notifications.create({
        type: 'basic',
        iconUrl: browser.runtime.getURL('icons/48.png'),
        title: title,
        message: message,
      });
    }
  }
});
