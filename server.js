'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { generateHandover, parseProse } = require('./src/handover');

const publicDirectory = path.join(__dirname, 'public');
const MAX_BODY_BYTES = 1024 * 1024;

function sendJson(response, statusCode, data) {
  response.writeHead(statusCode, { 'Content-Type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify(data));
}

function app(request, response) {
  if (request.method === 'GET' && request.url === '/') {
    fs.readFile(path.join(publicDirectory, 'index.html'), (error, content) => {
      if (error) {
        sendJson(response, 500, { error: 'Unable to load the browser application.' });
        return;
      }
      response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      response.end(content);
    });
    return;
  }
  if (request.method !== 'POST' || request.url !== '/handover') {
    sendJson(response, 404, { error: 'Not found.' });
    return;
  }

  const startedAt = Date.now();
  const chunks = [];
  let bytes = 0;
  let completed = false;
  request.on('data', chunk => {
    bytes += chunk.length;
    if (bytes > MAX_BODY_BYTES) {
      completed = true;
      logRequest(null, null, 0, 0, [], startedAt, 'request body too large');
      sendJson(response, 413, { error: 'Request body is too large.' });
      request.resume();
      return;
    }
    chunks.push(chunk);
  });
  request.on('error', error => {
    if (!completed) {
      completed = true;
      logRequest(null, null, 0, 0, [], startedAt, error.message);
      if (!response.headersSent) sendJson(response, 400, { error: 'Unable to read request body.' });
    }
  });
  request.on('end', () => {
    if (completed) return;
    let input;
    try {
      input = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    } catch (error) {
      completed = true;
      logRequest(null, null, 0, 0, [], startedAt, 'malformed JSON');
      sendJson(response, 400, { error: 'Malformed JSON body.' });
      return;
    }
    try {
      const result = generateHandover(input);
      completed = true;
      const counts = result.items.reduce((summary, item) => {
        summary[item.priority] = (summary[item.priority] || 0) + 1;
        return summary;
      }, {});
      logRequest(input.hotel?.id || null, input.morningDate || null, input.events?.length || 0,
        parseProse(input.proseText, input.morningDate).length, counts, startedAt, null, result.warnings);
      sendJson(response, 200, result);
    } catch (error) {
      completed = true;
      const status = error.statusCode || 500;
      logRequest(input?.hotel?.id || null, input?.morningDate || null, input?.events?.length || 0,
        0, [], startedAt, error.message);
      sendJson(response, status, { error: status === 400 ? error.message : 'Handover generation failed.' });
    }
  });
}

function logRequest(hotelId, morningDate, eventCount, proseEntries, itemCounts, startedAt, reason, warnings = []) {
  const record = {
    ts: new Date().toISOString(),
    hotelId,
    morningDate,
    eventCount,
    proseEntries,
    itemCounts,
    warnings,
    durationMs: Date.now() - startedAt
  };
  if (reason) record.reason = reason;
  process.stdout.write(`${JSON.stringify(record)}\n`);
}

if (require.main === module) {
  const port = Number(process.env.PORT) || 3000;
  http.createServer(app).listen(port, () => {
    process.stdout.write(`Night-Shift Handover listening on port ${port}\n`);
  });
}

module.exports = { app };
