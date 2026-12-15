const FALLBACK_MESSAGE = 'The Study Assistant is temporarily unavailable. Please use the Groups and Upcoming Meetings pages.';
const MAX_SELECTED_RECORDS = 20;

function assistantError(
  status,
  message,
  code,
  httpStatus,
  providerReason,
  round,
  phase,
  errorName,
  sourceLocation
) {
  const error = new Error(message);
  error.status = status;
  error.code = code;
  if (Number.isInteger(httpStatus)) {
    error.httpStatus = httpStatus;
  }
  if (typeof providerReason === 'string') {
    error.providerReason = providerReason;
  }
  if (Number.isInteger(round)) {
    error.round = round;
  }
  if (typeof phase === 'string') {
    error.phase = phase;
  }
  if (typeof errorName === 'string') {
    error.errorName = errorName;
  }
  if (typeof sourceLocation === 'string') {
    error.sourceLocation = sourceLocation;
  }
  return error;
}

function toDisplayedRecord(toolName, record) {
  if (toolName === 'list_upcoming_meetings') {
    return {
      id: record.id,
      type: 'meeting',
      group_name: record.group_name,
      meeting_at: record.meeting_at,
      location: record.location
    };
  }

  return {
    id: record.id,
    type: 'group',
    name: record.name,
    description: record.description,
    course_name: record.course_name,
    course_code: record.course_code,
    member_count: record.member_count ?? null,
    max_capacity: record.max_capacity ?? null,
    available_capacity: record.available_capacity ?? null
  };
}

function getSourceLocation(error) {
  const stack = typeof error.stack === 'string' ? error.stack : '';
  return stack.match(/(?:src[\\/][\w./\\-]+:\d+:\d+)/)?.[0];
}

function getSafeErrorCode(error) {
  return error && typeof error.code === 'string' && /^[A-Z0-9_]+$/.test(error.code)
    ? error.code
    : 'UNCLASSIFIED';
}

function isTransientModelError(error) {
  const code = getSafeErrorCode(error);
  return code === 'MODEL_UNAVAILABLE'
    || code === 'UNCLASSIFIED'
    || (code === 'MODEL_PROVIDER_ERROR' && [429, 503].includes(error.httpStatus));
}

function parseSelectedItems(text, recordsById) {
  let selection;
  try {
    selection = JSON.parse(text);
  } catch {
    throw new Error('The model returned an invalid record selection.');
  }

  if (!selection || typeof selection !== 'object' || Array.isArray(selection)
    || !Array.isArray(selection.record_ids)
    || selection.record_ids.length > MAX_SELECTED_RECORDS
    || selection.record_ids.some((id) => typeof id !== 'string')) {
    throw new Error('The model returned an invalid record selection.');
  }
  if (selection.record_ids.some((id) => !recordsById.has(id))) {
    throw new Error('The model selected a record that was not returned by an authorized tool.');
  }

  return [...new Set(selection.record_ids)].map((id) => recordsById.get(id));
}

function createAnswer(items) {
  const groupCount = items.filter((item) => item.type === 'group').length;
  const meetingCount = items.filter((item) => item.type === 'meeting').length;
  const answer = items.length
    ? `I found ${groupCount} study group(s) and ${meetingCount} upcoming meeting(s) relevant to your question.`
    : 'I could not find a relevant study group or upcoming meeting in the available data.';

  return { answer, items };
}

function createStudyAssistantService({
  modelClient,
  toolDefinitions,
  createToolHandlers,
  timeoutMs = 60000,
  logger = console.error
}) {
  async function answerQuestion(sessionId, question) {
    if (!sessionId) {
      throw assistantError(401, 'Authentication is required.', 'AUTH_REQUIRED');
    }
    if (typeof question !== 'string' || question.trim() === '' || question.length > 1000) {
      throw assistantError(400, 'Enter a question of 1 to 1000 characters.', 'INVALID_REQUEST');
    }

    const abortController = new AbortController();
    let serviceTimeoutTriggered = false;
    const deadline = setTimeout(() => {
      serviceTimeoutTriggered = true;
      abortController.abort();
    }, timeoutMs);
    let answerResult;
    let serviceError;
    let phase = 'tool_setup';
    let currentRound;

    try {
      const toolHandlers = createToolHandlers(sessionId);
      const allowedTools = toolDefinitions.map(({ name, description, inputSchema }) => ({
        name,
        description,
        parameters: {
          ...inputSchema,
          type: inputSchema.type.toUpperCase(),
          properties: Object.fromEntries(
            Object.entries(inputSchema.properties || {}).map(([propertyName, property]) => [
              propertyName,
              { ...property, type: property.type.toUpperCase() }
            ])
          )
        }
      }));
      const toolSelectionContents = [{
        role: 'user',
        parts: [{
          text: `Call one or more available tools to find records relevant to this student's question. Never invent record IDs. Question: ${question.trim()}`
        }]
      }];
      const recordsById = new Map();
      const allowedFunctionNames = toolDefinitions.map((tool) => tool.name);

      async function requestModel(round, request) {
        currentRound = round;
        phase = 'model_request';
        const requestTimeoutMs = Math.max(1, Math.floor(timeoutMs / 2) - 6000);

        for (let attempt = 1; attempt <= 2; attempt += 1) {
          const requestStartedAt = Date.now();
          logger('[Study Assistant] Gemini request started', {
            round,
            attempt,
            timeoutMs: requestTimeoutMs
          });
          try {
            const response = await modelClient.generateContent({
              ...request,
              signal: abortController.signal,
              timeoutMs: requestTimeoutMs
            });
            logger('[Study Assistant] Gemini request completed', {
              round,
              attempt,
              durationMs: Date.now() - requestStartedAt,
              outcome: 'success'
            });
            return response;
          } catch (error) {
            logger('[Study Assistant] Gemini request completed', {
              round,
              attempt,
              durationMs: Date.now() - requestStartedAt,
              outcome: 'failure',
              code: getSafeErrorCode(error)
            });
            if (attempt === 1 && !abortController.signal.aborted && isTransientModelError(error)) {
              await new Promise((resolve) => setTimeout(resolve, 250));
              continue;
            }

            const diagnosticError = error instanceof Object
              ? error
              : new Error('Gemini returned an unclassified failure.');
            diagnosticError.round = round;
            throw diagnosticError;
          }
        }
      }

      const toolSelectionResponse = await requestModel(1, {
        contents: toolSelectionContents,
        tools: [{ functionDeclarations: allowedTools }],
        toolConfig: {
          functionCallingConfig: {
            mode: 'ANY',
            allowedFunctionNames
          }
        }
      });

      phase = 'model_response';
      const toolSelectionParts = toolSelectionResponse?.candidates?.[0]?.content?.parts;
      if (!Array.isArray(toolSelectionParts)) {
        throw new Error('The model returned no candidate content.');
      }

      const functionCalls = toolSelectionParts
        .filter((part) => part?.functionCall)
        .map((part) => part.functionCall);

      if (functionCalls.length > 0) {
        phase = 'tool_execution';
        for (const [toolIndex, call] of functionCalls.entries()) {
          if (!allowedFunctionNames.includes(call.name)
            || typeof toolHandlers[call.name] !== 'function') {
            throw new Error('The model requested a tool that is not available.');
          }

          let result;
          const toolStartedAt = Date.now();
          logger('[Study Assistant] tool execution started', {
            round: 1,
            toolIndex: toolIndex + 1,
            toolName: call.name
          });
          try {
            result = await toolHandlers[call.name](call.args || {});
            logger('[Study Assistant] tool execution completed', {
              round: 1,
              toolIndex: toolIndex + 1,
              toolName: call.name,
              durationMs: Date.now() - toolStartedAt,
              outcome: 'success'
            });
          } catch (error) {
            logger('[Study Assistant] tool execution completed', {
              round: 1,
              toolIndex: toolIndex + 1,
              toolName: call.name,
              durationMs: Date.now() - toolStartedAt,
              outcome: 'failure',
              code: getSafeErrorCode(error)
            });
            result = { error: error.message || 'The requested data could not be loaded.' };
          }

          if (Array.isArray(result)) {
            const displayedRecords = result
              .filter((record) => record && typeof record.id === 'string')
              .map((record) => toDisplayedRecord(call.name, record));
            for (const record of displayedRecords) {
              recordsById.set(record.id, record);
            }
          }
        }
      }

      phase = 'record_selection';
      let selectionResponse = toolSelectionResponse;
      if (functionCalls.length > 0) {
        const records = [...recordsById.values()];
        const selectionContents = [{
          role: 'user',
          parts: [{
            text: `Select relevant records for this student's question. Return only JSON with a record_ids array containing IDs from the available records. Never invent IDs. Question: ${question.trim()} Available records: ${JSON.stringify(records)}`
          }]
        }];
        selectionResponse = await requestModel(2, {
          contents: selectionContents,
          generationConfig: { responseMimeType: 'application/json' }
        });
      }

      const selectionText = selectionResponse?.candidates?.[0]?.content?.parts
        ?.find((part) => typeof part?.text === 'string')?.text;
      const items = parseSelectedItems(selectionText, recordsById);
      answerResult = createAnswer(items);
    } catch (error) {
      const code = getSafeErrorCode(error);
      logger('[Study Assistant] request failed', {
        code,
        phase,
        round: currentRound,
        terminationReason: serviceTimeoutTriggered
          ? 'SERVICE_TIMEOUT'
          : code === 'MODEL_TIMEOUT'
            ? 'GEMINI_REQUEST_TIMEOUT'
            : code,
        httpStatus: Number.isInteger(error.httpStatus) ? error.httpStatus : undefined,
        errorName: typeof error.name === 'string' ? error.name : 'Error',
        sourceLocation: getSourceLocation(error)
      });

      if (abortController.signal.aborted || error.code === 'MODEL_TIMEOUT') {
        serviceError = assistantError(
          503,
          'The Study Assistant timed out. Please use the Groups and Upcoming Meetings pages.',
          serviceTimeoutTriggered ? 'SERVICE_TIMEOUT' : 'MODEL_TIMEOUT'
        );
      } else if (error.code === 'MODEL_API_KEY_MISSING') {
        serviceError = assistantError(
          503,
          'The Study Assistant is not configured. Please use the Groups and Upcoming Meetings pages.',
          'MODEL_API_KEY_MISSING'
        );
      } else if (error.code === 'MODEL_RATE_LIMITED') {
        serviceError = assistantError(
          503,
          'The Study Assistant is rate-limited. Please use the Groups and Upcoming Meetings pages.',
          'MODEL_RATE_LIMITED',
          error.httpStatus
        );
      } else if (error.status) {
        serviceError = error;
      } else {
        serviceError = assistantError(
          503,
          FALLBACK_MESSAGE,
          code,
          error.httpStatus,
          error.providerReason,
          error.round,
          phase,
          typeof error.name === 'string' ? error.name : 'Error',
          getSourceLocation(error)
        );
      }
    }

    clearTimeout(deadline);
    if (serviceError) {
      throw serviceError;
    }
    return answerResult;
  }

  return { answerQuestion };
}

module.exports = {
  createStudyAssistantService
};
