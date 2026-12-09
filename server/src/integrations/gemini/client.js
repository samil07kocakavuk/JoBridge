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

  const model = config.gemini.model.replace(/^models\//, '');
  const url = `${config.gemini.baseUrl}/models/${encodeURIComponent(model)}:generateContent`;
  const timeout = AbortSignal.timeout(45_000);

  let response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': config.gemini.apiKey
      },
      signal: timeout,
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemInstruction }] },
        contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
        generationConfig: {
          temperature: 0.15,
          maxOutputTokens,
          responseMimeType: 'application/json'
        }
      })
    });
  } catch (error) {
    if (error?.name === 'TimeoutError' || error?.name === 'AbortError') {
      throw new AppError('GEMINI_TIMEOUT', 'Gemini yanıtı zaman aşımına uğradı', 504);
    }
    throw new AppError('GEMINI_UNAVAILABLE', 'Gemini servisine ulaşılamadı', 502);
  }

  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const status = response.status === 429 ? 429 : response.status === 403 ? 403 : 502;
    const code = response.status === 429 ? 'GEMINI_RATE_LIMIT' : 'GEMINI_API_ERROR';
    const message =
      response.status === 429
        ? 'Gemini kota sınırına ulaşıldı, biraz sonra tekrar deneyin'
        : 'Gemini isteği başarısız oldu';
    throw new AppError(code, message, status);
  }

  const blockReason = payload?.promptFeedback?.blockReason;
  if (blockReason) {
    throw new AppError('GEMINI_BLOCKED', `Gemini metni işlemedi (${blockReason})`, 422);
  }

  const text = (payload?.candidates?.[0]?.content?.parts ?? [])
    .map((part) => part?.text ?? '')
    .join('');
  const parsed = parseJsonResponse(text);
  if (!parsed) {
    throw new AppError('GEMINI_INVALID_JSON', 'Gemini geçerli JSON döndürmedi', 502);
  }
  return parsed;
}
