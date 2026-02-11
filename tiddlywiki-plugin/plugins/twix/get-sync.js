/*\
title: $:/plugins/twix/routes/get-sync
type: application/javascript
module-type: route

GET /twix/sync?since=T — returns highlights from tiddlers modified since T

\*/
(function() {

"use strict";

exports.method = "GET";
exports.path = /^\/twix\/sync$/;

// Parse TiddlyWiki date string (e.g. "20240210120000000") to Unix ms
function twDateToUnix(twDate) {
  if (!twDate) return 0;
  var year = parseInt(twDate.substr(0, 4), 10);
  var month = parseInt(twDate.substr(4, 2), 10) - 1;
  var day = parseInt(twDate.substr(6, 2), 10);
  var hour = parseInt(twDate.substr(8, 2), 10);
  var min = parseInt(twDate.substr(10, 2), 10);
  var sec = parseInt(twDate.substr(12, 2), 10);
  var ms = parseInt(twDate.substr(14, 3), 10);
  return new Date(Date.UTC(year, month, day, hour, min, sec, ms)).getTime();
}

// Extract twix-annotation macro calls from a tiddler's parse tree
function extractHighlights(wiki, title) {
  var tiddler = wiki.getTiddler(title);
  if (!tiddler) return [];

  var parseTree = wiki.parseTiddler(title);
  if (!parseTree) return [];

  var metadata = {};
  try {
    var metadataField = tiddler.fields["twix-metadata"];
    if (metadataField) {
      metadata = JSON.parse(metadataField);
    }
  } catch (e) {
    // ignore malformed metadata
  }

  var highlights = [];

  function walk(nodes) {
    if (!nodes) return;
    for (var i = 0; i < nodes.length; i++) {
      var node = nodes[i];
      if (node.type === "macrocall" && node.name === "twix-annotation") {
        var params = {};
        if (node.params) {
          for (var j = 0; j < node.params.length; j++) {
            params[node.params[j].name] = node.params[j].value;
          }
        }
        if (params.id) {
          highlights.push({
            id: params.id,
            url: tiddler.fields.location,
            pageTitle: tiddler.fields.title,
            text: params.text || "",
            annotation: params.annotation || null,
            metadata: metadata[params.id] || null,
            modified: twDateToUnix(tiddler.fields.modified),
          });
        }
      }
      if (node.children) walk(node.children);
    }
  }

  walk(parseTree.tree);
  return highlights;
}

exports.handler = function(request, response, state) {
  var since = 0;
  var match = (request.url || "").match(/[?&]since=(\d+)/);
  if (match) {
    since = parseInt(match[1], 10);
  }

  var wiki = state.wiki;
  var allTiddlers = wiki.each(function() {});
  var results = [];

  wiki.each(function(tiddler, title) {
    if (!tiddler.fields.location) return;

    var modifiedMs = twDateToUnix(tiddler.fields.modified);
    if (modifiedMs <= since) return;

    var highlights = extractHighlights(wiki, title);
    results = results.concat(highlights);
  });

  var responseBody = JSON.stringify({
    highlights: results,
    synced_at: Date.now(),
  });

  response.writeHead(200, {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
  });
  response.end(responseBody);
};

})();
