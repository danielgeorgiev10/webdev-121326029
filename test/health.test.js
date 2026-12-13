const test = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const app = require('../src/app');
const db = require('../src/data/db');

let server;
let baseUrl;

test.before(async () => {
  await new Promise((resolve) => {
    server = http.createServer(app);
    server.listen(0, () => {
      baseUrl = `http://localhost:${server.address().port}`;
      resolve();
    });
  });
});

test.after(async () => {
  await new Promise((resolve) => server.close(resolve));
});

test('GET /health returns 200 and JSON when the database is connected', async () => {
  const response = await fetch(`${baseUrl}/health`);

  assert.strictEqual(response.status, 200);
  assert.strictEqual(response.headers.get('cache-control'), 'no-store');
  assert.deepStrictEqual(await response.json(), {
    status: 'ok',
    database: 'connected'
  });
});

test('GET /health returns 503 and JSON when the database is unavailable', async () => {
  const originalQuery = db.query;
  db.query = async () => {
    throw new Error('simulated database outage');
  };

  try {
    const response = await fetch(`${baseUrl}/health`);

    assert.strictEqual(response.status, 503);
    assert.strictEqual(response.headers.get('cache-control'), 'no-store');
    assert.deepStrictEqual(await response.json(), {
      status: 'unavailable',
      database: 'disconnected'
    });
  } finally {
    db.query = originalQuery;
  }
});
