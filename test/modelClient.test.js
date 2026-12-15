const test = require('node:test');
const assert = require('node:assert/strict');
const { generateContent } = require('../src/services/modelClient');

async function withModelConfig(config, fakeFetch, run) {
  const originalApiKey = process.env.GEMINI_API_KEY;
  const originalModelName = process.env.MODEL_NAME;
  const originalFetch = global.fetch;

  if (config.apiKey === undefined) {
    delete process.env.GEMINI_API_KEY;
  } else {
    process.env.GEMINI_API_KEY = config.apiKey;
  }
  if (config.modelName === undefined) {
    delete process.env.MODEL_NAME;
  } else {
    process.env.MODEL_NAME = config.modelName;
  }
  global.fetch = fakeFetch;

  try {
    await run();
  } finally {
    if (originalApiKey === undefined) {
      delete process.env.GEMINI_API_KEY;
    } else {
      process.env.GEMINI_API_KEY = originalApiKey;
    }
    if (originalModelName === undefined) {
      delete process.env.MODEL_NAME;
    } else {
      process.env.MODEL_NAME = originalModelName;
    }
    global.fetch = originalFetch;
  }
}

const request = {
  contents: [{ role: 'user', parts: [{ text: 'test question' }] }],
  tools: [],
  toolConfig: {},
  generationConfig: { temperature: 0 }
};

test('modelClient reports a missing API key without making a request', async () => {
  let fetchCalled = false;
  await withModelConfig({ apiKey: undefined }, async () => {
    fetchCalled = true;
  }, async () => {
    await assert.rejects(
      generateContent(request),
      (error) => error.code === 'MODEL_API_KEY_MISSING'
    );
    assert.strictEqual(fetchCalled, false);
  });
});

test('modelClient requests the default model and returns the provider JSON', async () => {
  const providerResponse = { candidates: [{ content: { parts: [{ text: 'ok' }] } }] };
  let requestUrl;
  let requestOptions;
  await withModelConfig({ apiKey: 'test-api-key' }, async (url, options) => {
    requestUrl = url;
    requestOptions = options;
    return {
      status: 200,
      ok: true,
      json: async () => providerResponse
    };
  }, async () => {
    assert.strictEqual(await generateContent(request), providerResponse);
  });

  assert.match(requestUrl, /models\/gemini-3\.5-flash-lite:generateContent$/);
  assert.strictEqual(requestOptions.method, 'POST');
  assert.strictEqual(requestOptions.headers['x-goog-api-key'], 'test-api-key');
  assert.deepStrictEqual(JSON.parse(requestOptions.body), {
    contents: request.contents,
    tools: request.tools,
    toolConfig: request.toolConfig,
    generationConfig: request.generationConfig
  });
  assert.strictEqual(requestOptions.signal.aborted, false);
});

test('modelClient supports a configured model and combines a caller signal', async () => {
  const controller = new AbortController();
  let capturedSignal;
  let requestUrl;
  await withModelConfig({ apiKey: 'test-api-key', modelName: 'custom/model' }, async (url, options) => {
    requestUrl = url;
    capturedSignal = options.signal;
    return { status: 200, ok: true, json: async () => ({}) };
  }, async () => {
    await generateContent({ ...request, signal: controller.signal });
  });

  assert.match(requestUrl, /models\/custom%2Fmodel:generateContent$/);
  assert.match(capturedSignal.constructor.name, /AbortSignal/);
  assert.strictEqual(capturedSignal.aborted, false);
});

test('modelClient converts provider rate-limit and HTTP failures into model errors', async () => {
  await withModelConfig({ apiKey: 'test-api-key' }, async () => ({
    status: 429,
    ok: false
  }), async () => {
    await assert.rejects(
      generateContent(request),
      (error) => error.code === 'MODEL_RATE_LIMITED'
    );
  });

  await withModelConfig({ apiKey: 'test-api-key' }, async () => ({
    status: 502,
    ok: false,
    json: async () => ({
      error: {
        status: 'INVALID_ARGUMENT',
        message: 'Invalid JSON payload received. Unknown name "unsupportedField"'
      }
    })
  }), async () => {
    await assert.rejects(
      generateContent(request),
      (error) => error.code === 'MODEL_PROVIDER_ERROR'
        && error.httpStatus === 502
        && error.providerReason === 'UNKNOWN_FIELD:unsupportedField'
        && /HTTP 502/.test(error.message)
    );
  });

  await withModelConfig({ apiKey: 'test-api-key' }, async () => ({
    status: 400,
    ok: false,
    json: async () => ({
      error: {
        status: 'INVALID_ARGUMENT',
        message: 4
      }
    })
  }), async () => {
    await assert.rejects(
      generateContent(request),
      (error) => error.code === 'MODEL_PROVIDER_ERROR'
        && error.providerReason === 'INVALID_ARGUMENT'
    );
  });

  for (const [message, providerReason] of [
    ['Invalid thought signature in tool history', 'INVALID_THOUGHT_SIGNATURE'],
    ['Invalid function response payload', 'INVALID_FUNCTION_RESPONSE'],
    ['Invalid tool call history', 'INVALID_TOOL_HISTORY'],
    ['Invalid function call payload', 'INVALID_FUNCTION_CALL']
  ]) {
    await withModelConfig({ apiKey: 'test-api-key' }, async () => ({
      status: 400,
      ok: false,
      json: async () => ({
        error: {
          status: 'INVALID_ARGUMENT',
          message
        }
      })
    }), async () => {
      await assert.rejects(
        generateContent(request),
        (error) => error.providerReason === providerReason
      );
    });
  }

  await withModelConfig({ apiKey: 'test-api-key' }, async () => ({
    status: 500,
    ok: false,
    json: async () => {
      throw new Error('invalid provider error response');
    }
  }), async () => {
    await assert.rejects(
      generateContent(request),
      (error) => error.code === 'MODEL_PROVIDER_ERROR'
        && error.providerReason === undefined
    );
  });

  await withModelConfig({ apiKey: 'test-api-key' }, async () => ({
    status: 500,
    ok: false
  }), async () => {
    await assert.rejects(
      generateContent(request),
      (error) => error.code === 'MODEL_PROVIDER_ERROR'
        && error.providerReason === undefined
    );
  });

  await withModelConfig({ apiKey: 'test-api-key' }, async () => ({
    status: 400,
    ok: false,
    json: async () => ({
      error: {
        status: 'invalid-status'
      }
    })
  }), async () => {
    await assert.rejects(
      generateContent(request),
      (error) => error.code === 'MODEL_PROVIDER_ERROR'
        && error.providerReason === undefined
    );
  });
});

test('modelClient reports unavailable provider and response parsing failures', async () => {
  await withModelConfig({ apiKey: 'test-api-key' }, async () => {
    throw new Error('network unavailable');
  }, async () => {
    await assert.rejects(
      generateContent(request),
      (error) => error.code === 'MODEL_UNAVAILABLE'
    );
  });

  await withModelConfig({ apiKey: 'test-api-key' }, async () => ({
    status: 200,
    ok: true,
    json: async () => {
      throw new Error('invalid provider response');
    }
  }), async () => {
    await assert.rejects(
      generateContent(request),
      (error) => error.code === 'MODEL_UNAVAILABLE'
    );
  });
});

test('modelClient safely handles non-Error rejection values', async () => {
  const nonStringCode = new Error('unexpected error code');
  nonStringCode.code = 403;
  for (const rejection of [null, undefined, nonStringCode]) {
    await withModelConfig({ apiKey: 'test-api-key' }, async () => {
      throw rejection;
    }, async () => {
      await assert.rejects(
        generateContent(request),
        (error) => error.code === 'MODEL_UNAVAILABLE'
      );
    });
  }
});

test('modelClient reports a timeout when the request signal aborts', async () => {
  const controller = new AbortController();
  await withModelConfig({ apiKey: 'test-api-key' }, async (_url, options) => {
    const pendingRequest = new Promise((resolve, reject) => {
      options.signal.addEventListener('abort', () => {
        reject(new DOMException('aborted', 'AbortError'));
      }, { once: true });
    });
    controller.abort();
    return pendingRequest;
  }, async () => {
    await assert.rejects(
      generateContent({ ...request, signal: controller.signal, timeoutMs: 1000 }),
      (error) => error.code === 'MODEL_TIMEOUT'
    );
  });
});
