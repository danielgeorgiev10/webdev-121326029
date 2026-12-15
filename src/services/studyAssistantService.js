const FALLBACK_MESSAGE = 'The Study Assistant is temporarily unavailable. Please use the Groups and Upcoming Meetings pages.';
const MAX_TOOL_ROUNDS = 4;
const MAX_SELECTED_RECORDS = 20;

function assistantError(
  status,
  message,
  code,
  httpStatus,
  providerReason,
  round,
  thoughtSignaturePresent,
  functionCallHasThoughtSignature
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
  if (typeof thoughtSignaturePresent === 'boolean') {
    error.thoughtSignaturePresent = thoughtSignaturePresent;
  }
  if (typeof functionCallHasThoughtSignature === 'boolean') {
    error.functionCallHasThoughtSignature = functionCallHasThoughtSignature;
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
  return typeof error.code === 'string' && /^[A-Z0-9_]+$/.test(error.code)
    ? error.code
    : 'UNCLASSIFIED';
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
    let thoughtSignaturePresent;
    let functionCallHasThoughtSignature;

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
      const contents = [{
        role: 'user',
        parts: [{
          text: `Answer this student's question only by selecting relevant records returned by the available tools. Call one or more tools first. Never invent record IDs. The final response must be JSON with a record_ids array containing only IDs from tool results; do not include explanatory facts in the JSON. Question: ${question.trim()}`
        }]
      }];
      const recordsById = new Map();
      const allowedFunctionNames = toolDefinitions.map((tool) => tool.name);

      for (let round = 0; round < MAX_TOOL_ROUNDS; round += 1) {
        currentRound = round + 1;
        phase = 'model_request';
        const requestTimeoutMs = Math.max(1, timeoutMs - 1000);
        const requestStartedAt = Date.now();
        logger('[Study Assistant] Gemini request started', {
          round: round + 1,
          timeoutMs: requestTimeoutMs
        });
        let response;
        try {
          response = await modelClient.generateContent({
            contents,
            tools: [{ functionDeclarations: allowedTools }],
            toolConfig: {
              functionCallingConfig: {
                mode: round === 0 ? 'VALIDATED' : 'AUTO',
                allowedFunctionNames
              }
            },
            signal: abortController.signal,
            timeoutMs: requestTimeoutMs
          });
          logger('[Study Assistant] Gemini request completed', {
            round: round + 1,
            durationMs: Date.now() - requestStartedAt,
            outcome: 'success'
          });
        } catch (error) {
          logger('[Study Assistant] Gemini request completed', {
            round: round + 1,
            durationMs: Date.now() - requestStartedAt,
            outcome: 'failure',
            code: getSafeErrorCode(error)
          });
          error.round = currentRound;
          error.thoughtSignaturePresent = thoughtSignaturePresent;
          error.functionCallHasThoughtSignature = functionCallHasThoughtSignature;
          throw error;
        }

        phase = 'model_response';
        const candidate = response?.candidates?.[0]?.content;
        const parts = candidate?.parts;
        if (!Array.isArray(parts)) {
          throw new Error('The model returned no candidate content.');
        }

        const functionCalls = parts
          .filter((part) => part?.functionCall)
          .map((part) => part.functionCall);
        thoughtSignaturePresent = parts.some((part) =>
          typeof part?.thoughtSignature === 'string' && part.thoughtSignature.length > 0
        );
        functionCallHasThoughtSignature = parts.some((part) =>
          part?.functionCall
          && typeof part.thoughtSignature === 'string'
          && part.thoughtSignature.length > 0
        );

        if (functionCalls.length === 0) {
          phase = 'record_selection';
          const text = parts.find((part) => typeof part?.text === 'string')?.text;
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

          const items = [...new Set(selection.record_ids)]
            .map((id) => recordsById.get(id));
          const groupCount = items.filter((item) => item.type === 'group').length;
          const meetingCount = items.filter((item) => item.type === 'meeting').length;
          const answer = items.length
            ? `I found ${groupCount} study group(s) and ${meetingCount} upcoming meeting(s) relevant to your question.`
            : 'I could not find a relevant study group or upcoming meeting in the available data.';

          answerResult = { answer, items };
          break;
        }

        const functionResponses = [];
        phase = 'tool_execution';
        for (const [toolIndex, call] of functionCalls.entries()) {
          if (!allowedFunctionNames.includes(call.name)
            || typeof toolHandlers[call.name] !== 'function') {
            throw new Error('The model requested a tool that is not available.');
          }

          let result;
          const toolStartedAt = Date.now();
          logger('[Study Assistant] tool execution started', {
            round: round + 1,
            toolIndex: toolIndex + 1,
            toolName: call.name
          });
          try {
            result = await toolHandlers[call.name](call.args || {});
            logger('[Study Assistant] tool execution completed', {
              round: round + 1,
              toolIndex: toolIndex + 1,
              toolName: call.name,
              durationMs: Date.now() - toolStartedAt,
              outcome: 'success'
            });
          } catch (error) {
            logger('[Study Assistant] tool execution completed', {
              round: round + 1,
              toolIndex: toolIndex + 1,
              toolName: call.name,
              durationMs: Date.now() - toolStartedAt,
              outcome: 'failure',
              code: getSafeErrorCode(error)
            });
            result = { error: error.message || 'The requested data could not be loaded.' };
          }

          let modelResult = result;
          if (Array.isArray(result)) {
            modelResult = result
              .filter((record) => record && typeof record.id === 'string')
              .map((record) => toDisplayedRecord(call.name, record));
            for (const record of modelResult) {
              recordsById.set(record.id, record);
            }
          }

          functionResponses.push({
            functionResponse: {
              name: call.name,
              response: { result: modelResult }
            }
          });
        }

        contents.push(candidate, { role: 'user', parts: functionResponses });
      }

      if (!answerResult) {
        throw new Error('The model exceeded the tool-call limit.');
      }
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
          error.thoughtSignaturePresent,
          error.functionCallHasThoughtSignature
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
