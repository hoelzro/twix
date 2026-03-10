/*\
title: $:/plugins/twix/routes/post-sync
type: application/javascript
module-type: route

POST /twix/sync — receives highlights and upserts them into tiddlers

\*/
(function() {

"use strict";

exports.method = "POST";
exports.path = /^\/twix\/sync$/;

// Convert Unix ms to TiddlyWiki date string
function unixToTwDate(ms) {
  var d = new Date(ms);
  return d.getUTCFullYear().toString() +
    (d.getUTCMonth() + 1).toString().padStart(2, "0") +
    d.getUTCDate().toString().padStart(2, "0") +
    d.getUTCHours().toString().padStart(2, "0") +
    d.getUTCMinutes().toString().padStart(2, "0") +
    d.getUTCSeconds().toString().padStart(2, "0") +
    d.getUTCMilliseconds().toString().padStart(3, "0");
}

// Build a <<twix-annotation>> macro call string
function buildMacroCall(id, text, annotation) {
  // Escape double quotes in parameters by using triple-double-quote syntax
  function quoteParam(value) {
    if (value === null || value === undefined) return '""';
    var str = String(value);
    if (str.indexOf('"') !== -1) {
      return '"""' + str + '"""';
    }
    return '"' + str + '"';
  }

  return "<<twix-annotation id:" + quoteParam(id) +
    " text:" + quoteParam(text) +
    " annotation:" + quoteParam(annotation) + ">>";
}

// Extract existing macro call IDs and their positions from tiddler text
function parseMacroCalls(text) {
  if (!text) return [];

  var results = [];
  // Match <<twix-annotation ...>> calls
  // This is a simplified parser — it finds macro calls and extracts the id parameter
  var re = /<<twix-annotation\s[^>]*?id:"([^"]*)"[^>]*?>>/g;
  var match;
  while ((match = re.exec(text)) !== null) {
    results.push({
      id: match[1],
      start: match.index,
      end: match.index + match[0].length,
      fullMatch: match[0],
    });
  }
  return results;
}

// Find a tiddler with location field matching the given URL
function findTiddlerByLocation(wiki, url) {
  var found = null;
  wiki.each(function(tiddler, title) {
    if (tiddler.fields.location === url) {
      found = title;
    }
  });
  return found;
}

exports.handler = function(request, response, state) {
  // Read the request body
  var body = "";
  request.on("data", function(chunk) {
    body += chunk.toString();
  });

  request.on("end", function() {
    try {
      var highlights = JSON.parse(body);

      if (!Array.isArray(highlights)) {
        response.writeHead(400, { "Content-Type": "application/json" });
        response.end(JSON.stringify({ error: "Expected array of highlights" }));
        return;
      }

      var wiki = state.wiki;

      // Group highlights by URL
      var byURL = Object.create(null);
      for (var i = 0; i < highlights.length; i++) {
        var h = highlights[i];
        if (!byURL[h.url]) {
          byURL[h.url] = [];
        }
        byURL[h.url].push(h);
      }

      for (var url in byURL) {
        var pageHighlights = byURL[url];
        var existingTitle = findTiddlerByLocation(wiki, url);
        var tiddler, title, existingText, existingMetadata;

        if (existingTitle) {
          title = existingTitle;
          tiddler = wiki.getTiddler(title);
          existingText = tiddler.fields.text || "";
          try {
            existingMetadata = JSON.parse(tiddler.fields["twix-metadata"] || "{}");
          } catch (e) {
            existingMetadata = {};
          }
        } else {
          // Create new tiddler — use page title from first highlight, or URL as fallback
          var pageTitle = pageHighlights[0].pageTitle || url;
          title = wiki.generateNewTitle(pageTitle);
          existingText = "";
          existingMetadata = {};
        }

        var existingCalls = parseMacroCalls(existingText);
        var existingIds = {};
        for (var j = 0; j < existingCalls.length; j++) {
          existingIds[existingCalls[j].id] = existingCalls[j];
        }

        var newText = existingText;

        for (var k = 0; k < pageHighlights.length; k++) {
          var highlight = pageHighlights[k];
          var macroCall = buildMacroCall(highlight.id, highlight.text, highlight.annotation);

          if (existingIds[highlight.id]) {
            // Replace existing macro call
            newText = newText.replace(existingIds[highlight.id].fullMatch, macroCall);
          } else {
            // Append new macro call
            if (newText.length > 0 && !newText.endsWith("\n")) {
              newText += "\n";
            }
            newText += "\n" + macroCall;
          }

          // Update metadata
          if (highlight.metadata) {
            existingMetadata[highlight.id] = highlight.metadata;
          }
        }

        var fields = {
          title: title,
          text: newText,
          location: url,
          "twix-metadata": JSON.stringify(existingMetadata),
          modified: unixToTwDate(Date.now()),
        };

        wiki.addTiddler(new $tw.Tiddler(
          tiddler || {},
          fields
        ));
      }

      var responseBody = JSON.stringify({ ok: true });

      response.writeHead(200, {
        "Content-Type": "application/json",
        "Access-Control-Allow-Origin": "*",
      });
      response.end(responseBody);

    } catch (e) {
      response.writeHead(500, { "Content-Type": "application/json" });
      response.end(JSON.stringify({ error: e.message }));
    }
  });
};

})();
