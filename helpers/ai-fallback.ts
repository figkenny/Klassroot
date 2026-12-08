// helpers/ai-fallback.ts
import OpenAI from "openai";

// 1. Mistral AI (Primary - Fast and generous free tier)
const mistralClient = new OpenAI({
  apiKey: process.env.MISTRAL_API_KEY,
  baseURL: "https://api.mistral.ai/v1",
  maxRetries: 0,
});

// 2. Groq (Secondary - The fastest AI on earth)
const groqClient = new OpenAI({
  apiKey: process.env.GROQ_API_KEY,
  baseURL: "https://api.groq.com/openai/v1",
  maxRetries: 0,
});

// 3. OpenRouter (Final Backup)
const openRouterClient = new OpenAI({
  apiKey: process.env.OPENROUTER_API_KEY,
  baseURL: "https://openrouter.ai/api/v1",
  defaultHeaders: { "HTTP-Referer": "https://www.klassroot.com", "X-Title": "Klassroot" },
  maxRetries: 0,
});

async function withTimeout<T>(promise: Promise<T>, ms: number, name: string): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error(`${name} timed out`)), ms)),
  ]);
}

export async function generateWithFallback(
  prompt: string,
  systemPrompt?: string
): Promise<{ provider: string; content: string }> {
  const messages = [
    ...(systemPrompt ? [{ role: "system" as const, content: systemPrompt }] : []),
    { role: "user" as const, content: prompt },
  ];

  // 1. Try Mistral (25 second timeout)
  try {
    const res = await withTimeout(
      mistralClient.chat.completions.create({
        model: "mistral-small-latest",
        messages,
        temperature: 0.7,
      }),
      25000,
      "Mistral"
    );
    return { provider: "mistral", content: res.choices[0].message.content || "" };
  } catch (err: any) {
    console.warn("Mistral failed:", err.message);
  }

  // 2. Try Groq (15 second timeout - it's usually instant)
  try {
    const res = await withTimeout(
      groqClient.chat.completions.create({
        model: "llama-3.1-8b-instant", 
        messages,
        temperature: 0.7,
      }),
      15000,
      "Groq"
    );
    return { provider: "groq", content: res.choices[0].message.content || "" };
  } catch (err: any) {
    console.warn("Groq failed:", err.message);
  }

  // 3. Try OpenRouter (20 second timeout)
  try {
    const res = await withTimeout(
      openRouterClient.chat.completions.create({
        model: "meta-llama/llama-3-8b-instruct:free",
        messages,
        temperature: 0.7,
      }),
      20000,
      "OpenRouter"
    );
    return { provider: "openrouter", content: res.choices[0].message.content || "" };
  } catch (err: any) {
    console.error("OpenRouter failed:", err.message);
  }

  throw new Error("All AI providers failed.");
}
