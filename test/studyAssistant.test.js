const test = require('node:test');
const assert = require('node:assert/strict');
const { projectTools } = require('../mcp-server/projectTools');
const { createStudyAssistantService } = require('../src/services/studyAssistantService');

function createService({
  modelClient,
  handlers,
  timeoutMs,
  toolDefinitions = projectTools,
  logger = () => {}
} = {}) {
  return createStudyAssistantService({
    modelClient,
    toolDefinitions,
    createToolHandlers: () => handlers,
    timeoutMs,
    logger
  });
}

test('Study Assistant uses the default minimal thinking and only verified records from authorized MCP tools', async () => {
  const toolCalls = [];
  const modelCalls = [];
  const verifiedGroup = {
    id: 'group-1',
    name: 'Algorithms Circle',
    description: 'Weekly problem solving',
    course_name: 'Algorithms',
    course_code: 'ALG101',
    member_count: 3,
    max_capacity: 8,
    available_capacity: 5,
    owner_id: 'private-owner-id'
  };
  const service = createService({
    handlers: {
      search_open_groups: async (args) => {
        toolCalls.push(args);
        return [verifiedGroup];
      }
    },
    modelClient: {
      generateContent: async (request) => {
        modelCalls.push(request);
        if (modelCalls.length === 1) {
          return {
            candidates: [{
              content: {
                role: 'model',
                parts: [{
                  functionCall: {
                    name: 'search_open_groups',
                    args: { course: 'Algorithms' }
                  }
                }]
              }
            }]
          };
        }
        return {
          candidates: [{
            content: {
              role: 'model',
              parts: [{ text: JSON.stringify({ record_ids: ['group-1'] }) }]
            }
          }]
        };
      }
    }
  });

  const result = await service.answerQuestion('session-1', 'Find an algorithms study group');

  assert.deepStrictEqual(toolCalls, [{ course: 'Algorithms' }]);
  assert.strictEqual(modelCalls.length, 2);
  assert.strictEqual(modelCalls[0].toolConfig.functionCallingConfig.mode, 'ANY');
  assert.strictEqual(modelCalls[1].toolConfig, undefined);
  assert.deepStrictEqual(modelCalls[1].generationConfig, {
    responseMimeType: 'application/json'
  });
  assert.strictEqual(modelCalls[0].generationConfig, undefined);
  const selectionPrompt = modelCalls[1].contents[0].parts[0].text;
  assert.match(selectionPrompt, /"id":"group-1"/);
  assert.doesNotMatch(selectionPrompt, /functionResponse|owner_id|private-owner-id/);
  assert.deepStrictEqual(result.items, [{
    id: 'group-1',
    type: 'group',
    name: 'Algorithms Circle',
    description: 'Weekly problem solving',
    course_name: 'Algorithms',
    course_code: 'ALG101',
    member_count: 3,
    max_capacity: 8,
    available_capacity: 5
  }]);
  assert.doesNotMatch(JSON.stringify(result), /private-owner-id/);
});

test('Study Assistant logs Gemini and tool durations with round numbers without request data', async () => {
  const logged = [];
  const service = createService({
    handlers: {
      search_open_groups: async () => [{ id: 'group-1' }]
    },
    logger: (...args) => logged.push(args),
    modelClient: {
      generateContent: async (request) => {
        if (request.toolConfig?.functionCallingConfig.mode === 'ANY') {
          return {
            candidates: [{
              content: {
                parts: [{ functionCall: { name: 'search_open_groups' } }]
              }
            }]
          };
        }
        return {
          candidates: [{
            content: {
              parts: [{ text: JSON.stringify({ record_ids: ['group-1'] }) }]
            }
          }]
        };
      }
    }
  });

  await service.answerQuestion('session-1', 'private question text');

  const messages = logged.map(([message]) => message);
  assert.deepStrictEqual(messages, [
    '[Study Assistant] Gemini request started',
    '[Study Assistant] Gemini request completed',
    '[Study Assistant] tool execution started',
    '[Study Assistant] tool execution completed',
    '[Study Assistant] Gemini request started',
    '[Study Assistant] Gemini request completed'
  ]);
  assert.deepStrictEqual(logged.map(([, details]) => details.round), [1, 1, 1, 1, 2, 2]);
  assert.strictEqual(logged[0][1].timeoutMs, 24000);
  assert.strictEqual(logged[0][1].attempt, 1);
  assert.strictEqual(logged[1][1].outcome, 'success');
  assert.strictEqual(logged[3][1].outcome, 'success');
  assert.strictEqual(logged[2][1].toolIndex, 1);
  assert.strictEqual(logged[2][1].toolName, 'search_open_groups');
  assert.ok(Number.isInteger(logged[1][1].durationMs) && logged[1][1].durationMs >= 0);
  assert.ok(Number.isInteger(logged[3][1].durationMs) && logged[3][1].durationMs >= 0);
  assert.doesNotMatch(JSON.stringify(logged), /private question text|group-1/);
});

test('Study Assistant rejects model-selected IDs not present in tool results', async () => {
  const service = createService({
    handlers: {
      list_my_groups: async () => [{ id: 'real-group' }]
    },
    modelClient: {
      generateContent: async (request) => {
        if (request.toolConfig?.functionCallingConfig.mode === 'ANY') {
          return {
            candidates: [{
              content: {
                role: 'model',
                parts: [{
                  functionCall: {
                    name: 'list_my_groups',
                    args: {}
                  }
                }]
              }
            }]
          };
        }
        return {
          candidates: [{
            content: {
              role: 'model',
              parts: [{ text: JSON.stringify({ record_ids: ['invented-group'] }) }]
            }
          }]
        };
      }
    }
  });

  await assert.rejects(
    service.answerQuestion('session-1', 'What groups have I joined?'),
    (error) => error.status === 503 && /temporarily unavailable/i.test(error.message)
  );
});

test('Study Assistant gives a clear fallback when the model key is missing', async () => {
  const service = createService({
    handlers: {},
    modelClient: {
      generateContent: async () => {
        const error = new Error('missing');
        error.code = 'MODEL_API_KEY_MISSING';
        throw error;
      }
    }
  });

  await assert.rejects(
    service.answerQuestion('session-1', 'What meetings are coming up?'),
    (error) => error.status === 503 && /not configured/i.test(error.message)
  );
});

test('Study Assistant logs provider status without logging prompt or provider message', async () => {
  const logged = [];
  const providerError = new Error('sensitive provider response');
  providerError.code = 'MODEL_PROVIDER_ERROR';
  providerError.httpStatus = 403;
  providerError.providerReason = 'PERMISSION_DENIED';
  const service = createService({
    handlers: {},
    logger: (...args) => logged.push(args),
    modelClient: {
      generateContent: async () => {
        throw providerError;
      }
    }
  });

  await assert.rejects(
    service.answerQuestion('session-1', 'private question text'),
    (error) => error.status === 503
      && error.code === 'MODEL_PROVIDER_ERROR'
      && error.httpStatus === 403
      && error.providerReason === 'PERMISSION_DENIED'
      && error.round === 1
      && error.phase === 'model_request'
      && error.errorName === 'Error'
      && error.sourceLocation === undefined
  );
  assert.deepStrictEqual(logged.at(-1), [
    '[Study Assistant] request failed',
    {
      code: 'MODEL_PROVIDER_ERROR',
      phase: 'model_request',
      round: 1,
      terminationReason: 'MODEL_PROVIDER_ERROR',
      httpStatus: 403,
      errorName: 'Error',
      sourceLocation: undefined
    }
  ]);
  assert.doesNotMatch(JSON.stringify(logged), /private question text|sensitive provider response/);
});

test('Study Assistant sanitizes malformed diagnostic metadata', async () => {
  const logged = [];
  const service = createService({
    handlers: {},
    logger: (...args) => logged.push(args),
    modelClient: {
      generateContent: async () => {
        throw {
          code: 'UNSAFE PROVIDER CODE',
          httpStatus: '403',
          name: 7,
          message: 'private error text'
        };
      }
    }
  });

  await assert.rejects(
    service.answerQuestion('session-1', 'private question'),
    (error) => error.status === 503
  );
  assert.deepStrictEqual(logged.at(-1), [
    '[Study Assistant] request failed',
    {
      code: 'UNCLASSIFIED',
      phase: 'model_request',
      round: 1,
      terminationReason: 'UNCLASSIFIED',
      httpStatus: undefined,
      errorName: 'Error',
      sourceLocation: undefined
    }
  ]);
});

test('Study Assistant aborts a slow model call and returns a timeout fallback', async () => {
  const logged = [];
  const service = createService({
    handlers: {},
    timeoutMs: 10,
    logger: (...args) => logged.push(args),
    modelClient: {
      generateContent: ({ signal }) => new Promise((resolve, reject) => {
        signal.addEventListener('abort', () => {
          const error = new Error('aborted');
          error.name = 'AbortError';
          reject(error);
        }, { once: true });
      })
    }
  });

  await assert.rejects(
    service.answerQuestion('session-1', 'Find open groups'),
    (error) => error.status === 503
      && error.code === 'SERVICE_TIMEOUT'
      && /timed out/i.test(error.message)
  );
  assert.strictEqual(logged.at(-1)[1].terminationReason, 'SERVICE_TIMEOUT');
  assert.strictEqual(logged.at(-2)[1].code, 'UNCLASSIFIED');
});

test('Study Assistant distinguishes a Gemini request timeout from the service timeout', async () => {
  const logged = [];
  const service = createService({
    handlers: {},
    logger: (...args) => logged.push(args),
    modelClient: {
      generateContent: async () => {
        const error = new Error('provider timeout');
        error.code = 'MODEL_TIMEOUT';
        throw error;
      }
    }
  });

  await assert.rejects(
    service.answerQuestion('session-1', 'Find open groups'),
    (error) => error.status === 503
      && error.code === 'MODEL_TIMEOUT'
      && /timed out/i.test(error.message)
  );
  assert.strictEqual(logged.at(-1)[1].terminationReason, 'GEMINI_REQUEST_TIMEOUT');
  assert.strictEqual(logged.at(-2)[1].code, 'MODEL_TIMEOUT');
});

test('Study Assistant retries transient Gemini failures once without retrying invalid requests', async () => {
  for (const transientError of [
    Object.assign(new Error('temporarily unavailable'), {
      code: 'MODEL_PROVIDER_ERROR',
      httpStatus: 503
    }),
    Object.assign(new Error('rate limited'), {
      code: 'MODEL_PROVIDER_ERROR',
      httpStatus: 429
    }),
    Object.assign(new Error('network unavailable'), {
      code: 'MODEL_UNAVAILABLE'
    }),
    new Error('unclassified provider failure')
  ]) {
    let transientCalls = 0;
    const transientService = createService({
      handlers: {},
      modelClient: {
        generateContent: async () => {
          transientCalls += 1;
          if (transientCalls === 1) {
            throw transientError;
          }
          return {
            candidates: [{
              content: {
                parts: [{ text: JSON.stringify({ record_ids: [] }) }]
              }
            }]
          };
        }
      }
    });

    await transientService.answerQuestion('session-1', 'Find open groups');
    assert.strictEqual(transientCalls, 2);
  }

  let repeatedFailureCalls = 0;
  const repeatedFailureService = createService({
    handlers: {},
    modelClient: {
      generateContent: async () => {
        repeatedFailureCalls += 1;
        const error = new Error('temporarily unavailable');
        error.code = 'MODEL_PROVIDER_ERROR';
        error.httpStatus = 503;
        throw error;
      }
    }
  });

  await assert.rejects(
    repeatedFailureService.answerQuestion('session-1', 'Find open groups'),
    (error) => error.status === 503 && error.httpStatus === 503
  );
  assert.strictEqual(repeatedFailureCalls, 2);

  let invalidCalls = 0;
  const invalidService = createService({
    handlers: {},
    modelClient: {
      generateContent: async () => {
        invalidCalls += 1;
        const error = new Error('invalid request');
        error.code = 'MODEL_PROVIDER_ERROR';
        error.httpStatus = 400;
        throw error;
      }
    }
  });

  await assert.rejects(
    invalidService.answerQuestion('session-1', 'Find open groups'),
    (error) => error.status === 503 && error.httpStatus === 400
  );
  assert.strictEqual(invalidCalls, 1);
});

test('Study Assistant normalizes primitive Gemini failures', async () => {
  const service = createService({
    handlers: {},
    modelClient: {
      generateContent: async () => {
        throw null;
      }
    }
  });

  await assert.rejects(
    service.answerQuestion('session-1', 'Find open groups'),
    (error) => error.status === 503
      && error.code === 'UNCLASSIFIED'
      && error.round === 1
  );
});

test('Study Assistant allows up to 60 seconds overall for Gemini calls', async () => {
  let providerTimeoutMs;
  const service = createService({
    handlers: {},
    modelClient: {
      generateContent: async ({ timeoutMs }) => {
        providerTimeoutMs = timeoutMs;
        return {
          candidates: [{
            content: {
              parts: [{ text: JSON.stringify({ record_ids: [] }) }]
            }
          }]
        };
      }
    }
  });

  await service.answerQuestion('session-1', 'Find groups');
  assert.strictEqual(providerTimeoutMs, 24000);
});

test('Study Assistant validates empty and oversized questions before calling the model', async () => {
  let modelCalled = false;
  const service = createService({
    handlers: {},
    modelClient: {
      generateContent: async () => {
        modelCalled = true;
        throw new Error('must not run');
      }
    }
  });

  await assert.rejects(service.answerQuestion('session-1', '  '), (error) => error.status === 400);
  await assert.rejects(
    service.answerQuestion('session-1', 'x'.repeat(1001)),
    (error) => error.status === 400
  );
  assert.strictEqual(modelCalled, false);
});

test('Study Assistant rejects requests without a session or string question', async () => {
  let modelCalled = false;
  const service = createService({
    handlers: {},
    modelClient: {
      generateContent: async () => {
        modelCalled = true;
        return {};
      }
    }
  });

  await assert.rejects(service.answerQuestion(null, 'Find groups'), (error) => error.status === 401);
  await assert.rejects(service.answerQuestion('session-1', null), (error) => error.status === 400);
  assert.strictEqual(modelCalled, false);
});

test('Study Assistant returns a clear fallback when the model omits candidate parts', async () => {
  const service = createService({
    handlers: {},
    modelClient: { generateContent: async () => ({ candidates: [{ content: {} }] }) }
  });

  await assert.rejects(
    service.answerQuestion('session-1', 'Find groups'),
    (error) => error.status === 503 && /temporarily unavailable/i.test(error.message)
  );
});

test('Study Assistant handles a response without a candidate list', async () => {
  for (const response of [{}, null]) {
    const service = createService({
      handlers: {},
      modelClient: { generateContent: async () => response }
    });

    await assert.rejects(
      service.answerQuestion('session-1', 'Find groups'),
      (error) => error.status === 503 && /temporarily unavailable/i.test(error.message)
    );
  }
});

test('Study Assistant supports tools with no input properties', async () => {
  const service = createService({
    handlers: {},
    toolDefinitions: [{
      name: 'empty_tool',
      description: 'A tool without input properties',
      inputSchema: { type: 'object' }
    }],
    modelClient: {
      generateContent: async () => ({
        candidates: [{
          content: {
            parts: [{ text: JSON.stringify({ record_ids: [] }) }]
          }
        }]
      })
    }
  });

  const result = await service.answerQuestion('session-1', 'Find groups');
  assert.deepStrictEqual(result.items, []);
  assert.match(result.answer, /could not find/i);
});

test('Study Assistant validates model selection JSON, IDs, count and types', async () => {
  for (const text of [
    undefined,
    JSON.stringify(null),
    JSON.stringify({}),
    JSON.stringify({ record_ids: Array(21).fill('id') }),
    JSON.stringify({ record_ids: [4] })
  ]) {
    const service = createService({
      handlers: {},
      modelClient: {
        generateContent: async () => ({
          candidates: [{
            content: {
              parts: text === undefined ? [{}] : [{ text }]
            }
          }]
        })
      }
    });

    await assert.rejects(
      service.answerQuestion('session-1', 'Find groups'),
      (error) => error.status === 503 && /temporarily unavailable/i.test(error.message)
    );
  }
});

test('Study Assistant rejects unknown tools and allowed tools without handlers', async () => {
  for (const toolName of ['unknown_tool', 'search_open_groups']) {
    const service = createService({
      handlers: {},
      modelClient: {
        generateContent: async () => ({
          candidates: [{
            content: {
              parts: [{ functionCall: { name: toolName } }]
            }
          }]
        })
      }
    });

    await assert.rejects(
      service.answerQuestion('session-1', 'Find groups'),
      (error) => error.status === 503 && /temporarily unavailable/i.test(error.message)
    );
  }
});

test('Study Assistant safely returns meeting records and deduplicates selected IDs', async () => {
  let modelCalls = 0;
  const meeting = {
    id: 'meeting-1',
    group_name: 'Algorithms Circle',
    meeting_at: '2030-01-01T10:00:00.000Z',
    location: 'Library'
  };
  const service = createService({
    handlers: {
      list_upcoming_meetings: async () => [null, {}, { id: 4 }, meeting]
    },
    modelClient: {
      generateContent: async () => {
        modelCalls += 1;
        if (modelCalls === 1) {
          return {
            candidates: [{
              content: {
                role: 'model',
                parts: [{ functionCall: { name: 'list_upcoming_meetings' } }]
              }
            }]
          };
        }
        return {
          candidates: [{
            content: {
              parts: [{
                text: JSON.stringify({ record_ids: ['meeting-1', 'meeting-1'] })
              }]
            }
          }]
        };
      }
    }
  });

  const result = await service.answerQuestion('session-1', 'What meetings are coming up?');
  assert.deepStrictEqual(result.items, [{
    id: 'meeting-1',
    type: 'meeting',
    group_name: 'Algorithms Circle',
    meeting_at: '2030-01-01T10:00:00.000Z',
    location: 'Library'
  }]);
  assert.match(result.answer, /0 study group\(s\) and 1 upcoming meeting\(s\)/);
});

test('Study Assistant fills missing group display fields with null', async () => {
  let modelCalls = 0;
  const service = createService({
    handlers: { list_my_groups: async () => [{ id: 'group-without-capacity' }] },
    modelClient: {
      generateContent: async () => {
        modelCalls += 1;
        if (modelCalls === 1) {
          return {
            candidates: [{
              content: {
                role: 'model',
                parts: [{ functionCall: { name: 'list_my_groups' } }]
              }
            }]
          };
        }
        return {
          candidates: [{
            content: {
              parts: [{
                text: JSON.stringify({ record_ids: ['group-without-capacity'] })
              }]
            }
          }]
        };
      }
    }
  });

  const result = await service.answerQuestion('session-1', 'What groups have I joined?');
  assert.deepStrictEqual(result.items[0], {
    id: 'group-without-capacity',
    type: 'group',
    name: undefined,
    description: undefined,
    course_name: undefined,
    course_code: undefined,
    member_count: null,
    max_capacity: null,
    available_capacity: null
  });
});

test('Study Assistant handles tool errors and non-array tool results without sending tool history', async () => {
  let modelCalls = 0;
  let handlerCalls = 0;
  let finalRequest;
  const service = createService({
    handlers: {
      search_open_groups: async () => {
        handlerCalls += 1;
        throw new Error(handlerCalls === 1 ? 'tool unavailable' : '');
      }
    },
    modelClient: {
      generateContent: async (request) => {
        modelCalls += 1;
        if (modelCalls === 1) {
          return {
            candidates: [{
              content: {
                role: 'model',
                parts: [
                  { functionCall: { name: 'search_open_groups' } },
                  { functionCall: { name: 'search_open_groups', args: {} } }
                ]
              }
            }]
          };
        }
        finalRequest = request;
        return {
          candidates: [{
            content: {
              parts: [{ text: JSON.stringify({ record_ids: [] }) }]
            }
          }]
        };
      }
    }
  });

  const result = await service.answerQuestion('session-1', 'Find groups');
  assert.deepStrictEqual(result.items, []);
  assert.strictEqual(handlerCalls, 2);
  assert.match(result.answer, /could not find/i);
  assert.strictEqual(finalRequest.toolConfig, undefined);
  assert.ok(finalRequest.contents[0].parts[0].text.includes('Available records: []'));
  assert.doesNotMatch(JSON.stringify(finalRequest.contents), /functionResponse/);
});

test('Study Assistant completes a clean selection request after tool execution', async () => {
  let modelCalls = 0;
  const service = createService({
    handlers: { search_open_groups: async () => [] },
    modelClient: {
      generateContent: async () => ({
        candidates: [{
          content: {
            role: 'model',
            parts: modelCalls++ === 0
              ? [{ functionCall: { name: 'search_open_groups' } }]
              : [{ text: JSON.stringify({ record_ids: [] }) }]
          }
        }]
      })
    }
  });

  const result = await service.answerQuestion('session-1', 'Find open groups');
  assert.deepStrictEqual(result.items, []);
  assert.strictEqual(modelCalls, 2);
});

test('Study Assistant maps provider timeout and rate-limit errors to service errors', async () => {
  for (const [code, message] of [
    ['MODEL_TIMEOUT', /timed out/i],
    ['MODEL_RATE_LIMITED', /rate-limited/i]
  ]) {
    const service = createService({
      handlers: {},
      modelClient: {
        generateContent: async () => {
          const error = new Error(code);
          error.code = code;
          throw error;
        }
      }
    });

    await assert.rejects(
      service.answerQuestion('session-1', 'Find groups'),
      (error) => error.status === 503 && message.test(error.message)
    );
  }
});

test('Study Assistant preserves status-bearing errors from tool-handler setup', async () => {
  const service = createStudyAssistantService({
    modelClient: { generateContent: async () => ({}) },
    toolDefinitions: projectTools,
    logger: () => {},
    createToolHandlers: () => {
      const error = new Error('Tool setup failed');
      error.status = 400;
      throw error;
    }
  });

  await assert.rejects(
    service.answerQuestion('session-1', 'Find groups'),
    (error) => error.status === 400 && error.message === 'Tool setup failed'
  );
});
