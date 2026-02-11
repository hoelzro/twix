/*\
title: $:/plugins/twix/routes/options-sync
type: application/javascript
module-type: route

OPTIONS /twix/sync — CORS preflight handler for extension cross-origin requests

\*/
(function() {

"use strict";

exports.method = "OPTIONS";
exports.path = /^\/twix\/sync$/;

exports.handler = function(request, response, state) {
  response.writeHead(204, {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
  });
  response.end();
};

})();
