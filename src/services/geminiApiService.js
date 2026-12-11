export const DEFAULT_GEMINI_MODEL = 'gemini-3.8-flash';

const getSafeProviderMessage = (message, apiKey) => {
    if (typeof message !== 'string') return undefined;
    return message
        .split(apiKey)
        .join('[REDACTED]')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 300);
};

const requestGeminiModel = async ({ apiKey, model, requestBody, fetchImpl }) => {
    const response = await fetchImpl(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
        {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'x-goog-api-key': apiKey
            },
            body: JSON.stringify(requestBody),
            signal: AbortSignal.timeout(20000)
        }
    );

    let responseBody;
    let providerResponseParseFailed = false;
    try {
        responseBody = await response.json();
    } catch {
        providerResponseParseFailed = true;
    }

    if (!response.ok) {
        const providerError = responseBody?.error;
        const providerReasons = Array.isArray(providerError?.details)
            ? providerError.details
                .map((detail) => detail?.reason)
                .filter((reason) => typeof reason === 'string')
                .slice(0, 3)
            : [];
        const error = new Error('Gemini request failed');
        error.code = response.status === 404 ? 'AI_MODEL_NOT_FOUND' : 'AI_PROVIDER_ERROR';
        error.model = model;
        error.providerHttpStatus = response.status;
        error.providerStatus = typeof providerError?.status === 'string'
            ? providerError.status
            : undefined;
        error.providerReasons = providerReasons;
        error.providerMessage = getSafeProviderMessage(providerError?.message, apiKey);
        error.providerResponseParseFailed = providerResponseParseFailed;
        throw error;
    }

    return responseBody;
};

export const generateGeminiContent = async ({
    apiKey,
    model,
    requestBody,
    requestId,
    fetchImpl = fetch
}) => {
    const fallbackModels = model === DEFAULT_GEMINI_MODEL ? [] : [DEFAULT_GEMINI_MODEL];
    const modelsToTry = [model, ...fallbackModels];

    for (let index = 0; index < modelsToTry.length; index += 1) {
        const currentModel = modelsToTry[index];
        try {
            return {
                result: await requestGeminiModel({
                    apiKey,
                    model: currentModel,
                    requestBody,
                    fetchImpl
                }),
                model: currentModel
            };
        } catch (error) {
            const fallbackModel = modelsToTry[index + 1];
            if (error.code !== 'AI_MODEL_NOT_FOUND' || !fallbackModel) throw error;

            console.warn('[Gemini] configured model not found; retrying with stable fallback', JSON.stringify({
                requestId: requestId || null,
                timestamp: new Date().toISOString(),
                requestedModel: currentModel,
                fallbackModel,
                providerHttpStatus: error.providerHttpStatus,
                providerStatus: error.providerStatus || null,
                providerMessage: error.providerMessage || null
            }));
        }
    }

    throw new Error('Gemini model selection failed');
};
