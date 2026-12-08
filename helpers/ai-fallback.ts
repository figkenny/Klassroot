// helpers/ai-fallback.ts
import OpenAI from "openai";

const mistralClient = new OpenAI({
  apiKey: process.env.MISTRAL_API_KEY,
  baseURL: "https://api.mistral.ai/v1",
  maxRetries: 0,
});

const groqClient = new OpenAI({
  apiKey: process.env.GROQ_API_KEY,
  baseURL: "https://api.groq.com/openai/v1",
  maxRetries: 0,
});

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

  // 1. Mistral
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

  // 2. Groq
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

  // 3. OpenRouter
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
