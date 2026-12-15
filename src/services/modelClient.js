function modelError(code, message, httpStatus, providerReason) {
  const error = new Error(message);
  error.code = code;
  if (httpStatus !== undefined) {
    error.httpStatus = httpStatus;
  }
  if (providerReason !== undefined) {
    error.providerReason = providerReason;
  }
  return error;
}

function getProviderReason(errorBody) {
  const providerStatus = errorBody?.error?.status;
  const providerMessage = errorBody?.error?.message;
  if (typeof providerMessage === 'string') {
    const unknownField = providerMessage.match(/Unknown name ["']([A-Za-z][A-Za-z0-9_.-]*)["']/i);
    if (unknownField) {
      return `UNKNOWN_FIELD:${unknownField[1]}`;
    }
    if (/thought.?signature/i.test(providerMessage)) {
      return 'INVALID_THOUGHT_SIGNATURE';
    }
    if (/function.?response/i.test(providerMessage)) {
      return 'INVALID_FUNCTION_RESPONSE';
    }
    if (/tool.?call/i.test(providerMessage)) {
      return 'INVALID_TOOL_HISTORY';
    }
    if (/function.?call/i.test(providerMessage)) {
      return 'INVALID_FUNCTION_CALL';
    }
  }
  return typeof providerStatus === 'string' && /^[A-Z0-9_]+$/.test(providerStatus)
    ? providerStatus
    : undefined;
}

async function generateContent({
  contents,
  tools,
  toolConfig,
  generationConfig,
  signal,
  timeoutMs = 10000
}) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw modelError('MODEL_API_KEY_MISSING', 'Gemini API key is missing.');
  }

  const modelName = process.env.MODEL_NAME || 'gemini-3.5-flash-lite';
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  const requestSignal = signal
    ? AbortSignal.any([signal, timeoutSignal])
    : timeoutSignal;

  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelName)}:generateContent`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey
        },
        body: JSON.stringify({ contents, tools, toolConfig, generationConfig }),
        signal: requestSignal
      }
    );

    if (response.status === 429) {
      throw modelError('MODEL_RATE_LIMITED', 'Gemini rate limit reached.', response.status);
    }
    if (!response.ok) {
      let providerReason;
      if (typeof response.json === 'function') {
        try {
          providerReason = getProviderReason(await response.json());
        } catch {
          providerReason = undefined;
        }
      }
      throw modelError(
        'MODEL_PROVIDER_ERROR',
        `Gemini returned HTTP ${response.status}.`,
        response.status,
        providerReason
      );
    }

    return await response.json();
  } catch (error) {
    if (error && typeof error.code === 'string' && error.code.startsWith('MODEL_')) {
      throw error;
    }
    if (requestSignal.aborted) {
      throw modelError(
        'MODEL_TIMEOUT',
        'Gemini request timed out; regular group and meeting pages are available as a fallback.'
      );
    }
    throw modelError(
      'MODEL_UNAVAILABLE',
      'Gemini request failed; regular group and meeting pages are available as a fallback.'
    );
  }
}

module.exports = { generateContent };
