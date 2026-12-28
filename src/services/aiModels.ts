// Shared AI settings. To change models, edit only this list:
// the first is the main model, the rest are tried in order when the one before fails
// (e.g. 404 model_not_found, model retired, overloaded, unreadable answer).
// Check https://console.groq.com/docs/models and pick "Production" models.
export const AI_MODELS = ['openai/gpt-oss-120b', 'openai/gpt-oss-20b'];

// Shown in the UI when every model has failed.
export const AI_FAILED_TEXT = 'AI 分析暫時無法使用，請過幾分鐘再按「重試」。';

const URL = '/api/groq/openai/v1/chat/completions';

interface ChatOptions {
  prompt: string;
  temperature: number;
  max_tokens: number;
}

// Sends the prompt to each model in turn; returns the first answer that parse() accepts, or null.
export async function chatWithFallback<T>(opts: ChatOptions, parse: (text: string) => T | null): Promise<T | null> {
  for (const model of AI_MODELS) {
    try {
      const res = await fetch(URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          messages: [{ role: 'user', content: opts.prompt }],
          temperature: opts.temperature,
          max_tokens: opts.max_tokens,
        }),
      });
      if (!res.ok) {
        console.error(`[AI] ${model} HTTP error:`, res.status, res.statusText);
        // a missing or invalid API key will not be fixed by another model
        if (res.status === 401 || res.status === 403) return null;
        continue;
      }
      const json = await res.json();
      const text: string = json.choices?.[0]?.message?.content ?? '';
      const result = parse(text);
      if (result) return result;
      console.error(`[AI] ${model} returned an unreadable answer`);
    } catch (e) {
      console.error(`[AI] ${model} failed:`, e);
    }
  }
  return null;
}
