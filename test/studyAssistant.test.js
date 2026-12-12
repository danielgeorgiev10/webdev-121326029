const test = require('node:test');
const assert = require('node:assert/strict');
const { projectTools } = require('../mcp-server/projectTools');
const { createStudyAssistantService } = require('../src/services/studyAssistantService');

function createService({ modelClient, handlers, timeoutMs } = {}) {
  return createStudyAssistantService({
    modelClient,
    toolDefinitions: projectTools,
    createToolHandlers: () => handlers,
    timeoutMs
  });
}

test('Study Assistant uses a fake model client, an authorized MCP tool, and only verified records', async () => {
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
  assert.ok(modelCalls[1].contents.some((content) =>
    content.parts?.some((part) => part.functionResponse?.name === 'search_open_groups')
  ));
  const toolResponse = modelCalls[1].contents
    .flatMap((content) => content.parts || [])
    .find((part) => part.functionResponse)?.functionResponse.response.result;
  assert.strictEqual(toolResponse[0].owner_id, undefined);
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

test('Study Assistant rejects model-selected IDs not present in tool results', async () => {
  const service = createService({
    handlers: {
      list_my_groups: async () => [{ id: 'real-group' }]
    },
    modelClient: {
      generateContent: async (request) => {
        if (request.toolConfig.functionCallingConfig.mode === 'ANY') {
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

test('Study Assistant aborts a slow model call and returns a timeout fallback', async () => {
  const service = createService({
    handlers: {},
    timeoutMs: 10,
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
    (error) => error.status === 503 && /timed out/i.test(error.message)
  );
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
