import { config } from '../../config.js';
import { AppError } from '../../lib/errors.js';

export function isGeminiConfigured() {
  return Boolean(config.gemini.apiKey);
}

function parseJsonResponse(text) {
  const raw = String(text ?? '').trim();
  if (!raw) return null;

  const withoutFence = raw
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '')
    .trim();
  const start = withoutFence.indexOf('{');
  const end = withoutFence.lastIndexOf('}');
  if (start < 0 || end <= start) return null;

  try {
    return JSON.parse(withoutFence.slice(start, end + 1));
  } catch {
    return null;
  }
}

export async function generateJson({ systemInstruction, userPrompt, maxOutputTokens = 6000 }) {
  if (!isGeminiConfigured()) {
    throw new AppError(
      'GEMINI_NOT_CONFIGURED',
      'Gemini API anahtarı yapılandırılmamış (GEMINI_API_KEY)',
      503
    );
  }

  const models = [...new Set([
    config.gemini.model.replace(/^models\//, ''),
    config.gemini.fallbackModel.replace(/^models\//, '')
  ].filter(Boolean))];

  const requestBody = JSON.stringify({
    systemInstruction: { parts: [{ text: systemInstruction }] },
    contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
    generationConfig: {
      temperature: 0.15,
      maxOutputTokens,
      responseMimeType: 'application/json'
    }
  });

  let response = null;
  let networkFailure = null;

  let lastInvalidJson = false;

  outer: for (const model of models) {
    const url = `${config.gemini.baseUrl}/models/${encodeURIComponent(model)}:generateContent`;
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      lastInvalidJson = false;
      try {
        response = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': config.gemini.apiKey
          },
          signal: AbortSignal.timeout(45_000),
          body: requestBody
        });
      } catch (error) {
        networkFailure = error;
        if (attempt < 3) {
          await new Promise((resolve) => setTimeout(resolve, 1200 * attempt));
          continue;
        }
        continue outer;
      }

      if (response.ok) {
        const payload = await response.json().catch(() => null);
        const blockReason = payload?.promptFeedback?.blockReason;
        if (blockReason) {
          throw new AppError('GEMINI_BLOCKED', `Gemini metni işlemedi (${blockReason})`, 422);
        }
        const text = (payload?.candidates?.[0]?.content?.parts ?? [])
          .map((part) => part?.text ?? '')
          .join('');
        const parsed = parseJsonResponse(text);
        if (parsed) return parsed;
        lastInvalidJson = true;
        if (attempt < 3) {
          await new Promise((resolve) => setTimeout(resolve, 700 * attempt));
          continue;
        }
        continue outer;
      }

      if ([400, 404].includes(response.status)) continue outer;
      if (![429, 500, 502, 503, 504].includes(response.status)) break outer;
      if (attempt < 3) {
        await new Promise((resolve) => setTimeout(resolve, 1500 * attempt));
      }
    }
  }

  if (lastInvalidJson) {
    throw new AppError('GEMINI_INVALID_JSON', 'Gemini geçerli JSON döndürmedi', 502);
  }

  if (!response) {
    if (networkFailure?.name === 'TimeoutError' || networkFailure?.name === 'AbortError') {
      throw new AppError('GEMINI_TIMEOUT', 'Gemini yanıtı zaman aşımına uğradı', 504);
    }
    throw new AppError('GEMINI_UNAVAILABLE', 'Gemini servisine ulaşılamadı', 502);
  }

  const payload = await response.json().catch(() => null);
  const status = response.status === 429 ? 429 : response.status === 403 ? 403 : 502;
  const code = response.status === 429 ? 'GEMINI_RATE_LIMIT' : 'GEMINI_API_ERROR';
  const baseMessage =
    response.status === 429
      ? 'Gemini kota sınırına ulaşıldı, biraz sonra tekrar deneyin'
      : 'Gemini isteği başarısız oldu';
  const apiMessage = payload?.error?.message ? `: ${payload.error.message}` : '';
  throw new AppError(code, `${baseMessage}${apiMessage}`, status);
}
