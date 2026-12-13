const test = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const app = require('../src/app');
const db = require('../src/data/db');
const healthService = require('../src/services/healthService');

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

test('GET / redirects visitors to the login page', async () => {
  const response = await fetch(`${baseUrl}/`, { redirect: 'manual' });

  assert.strictEqual(response.status, 302);
  assert.strictEqual(response.headers.get('location'), '/login.html');
});

test('GET /health returns 200 and JSON when the database is connected', async () => {
  const originalQuery = db.query;
  let queryText;
  db.query = async (text) => {
    queryText = text;
    return { rows: [{ '?column?': 1 }] };
  };

  try {
    const response = await fetch(`${baseUrl}/health`);

    assert.strictEqual(queryText, 'SELECT 1');
    assert.strictEqual(response.status, 200);
    assert.strictEqual(response.headers.get('cache-control'), 'no-store');
    assert.deepStrictEqual(await response.json(), { status: 'ok', db: 'ok' });
  } finally {
    db.query = originalQuery;
  }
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
    assert.deepStrictEqual(await response.json(), { status: 'error', db: 'down' });
  } finally {
    db.query = originalQuery;
  }
});

test('health service returns a down result when its database query times out', async () => {
  const originalQuery = db.query;
  const originalSetTimeout = global.setTimeout;
  let triggerTimeout;
  db.query = () => new Promise(() => {});
  global.setTimeout = (callback, timeoutMs) => {
    assert.strictEqual(timeoutMs, 5000);
    triggerTimeout = callback;
    return 1;
  };

  try {
    const healthCheck = healthService.checkDatabaseHealth();
    triggerTimeout();
    assert.deepStrictEqual(
      await healthCheck,
      { status: 'error', db: 'down' }
    );
  } finally {
    db.query = originalQuery;
    global.setTimeout = originalSetTimeout;
  }
});

test('health service returns down when starting its database query throws', async () => {
  const originalQuery = db.query;
  db.query = () => {
    throw new Error('query could not start');
  };

  try {
    assert.deepStrictEqual(
      await healthService.checkDatabaseHealth(),
      { status: 'error', db: 'down' }
    );
  } finally {
    db.query = originalQuery;
  }
});

test('unknown paths return a short 404 response', async () => {
  const response = await fetch(`${baseUrl}/does-not-exist`);

  assert.strictEqual(response.status, 404);
  assert.deepStrictEqual(await response.json(), { error: 'Not found' });
});

test('malformed JSON returns 400 without exposing a stack trace', async () => {
  const originalConsoleError = console.error;
  let loggedError;
  console.error = (error) => {
    loggedError = error;
  };

  try {
    const response = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"email":'
    });
    const body = await response.text();

    assert.strictEqual(response.status, 400);
    assert.deepStrictEqual(JSON.parse(body), { error: 'The request could not be read.' });
    assert.doesNotMatch(body, /SyntaxError|at .*:\d+:\d+/);
    assert.strictEqual(loggedError.type, 'entity.parse.failed');
    assert.strictEqual(loggedError.status, 400);
  } finally {
    console.error = originalConsoleError;
  }
});

test('unexpected errors are logged and return a generic 500 without a stack trace', async () => {
  const originalCheck = healthService.checkDatabaseHealth;
  const originalConsoleError = console.error;
  const failure = new Error('private database detail');
  let loggedError;
  healthService.checkDatabaseHealth = async () => {
    throw failure;
  };
  console.error = (error) => {
    loggedError = error;
  };

  try {
    const response = await fetch(`${baseUrl}/health`);
    const body = await response.text();

    assert.strictEqual(response.status, 500);
    assert.deepStrictEqual(JSON.parse(body), { error: 'An unexpected error occurred.' });
    assert.strictEqual(loggedError, failure);
    assert.doesNotMatch(body, /private database detail|Error:|at .*:\d+:\d+/);
  } finally {
    healthService.checkDatabaseHealth = originalCheck;
    console.error = originalConsoleError;
  }
});
