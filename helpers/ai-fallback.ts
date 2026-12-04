// helpers/ai-fallback.ts
import OpenAI from "openai";

const geminiClient = new OpenAI({
  apiKey: process.env.GEMINI_API_KEY,
  baseURL: "https://generativelanguage.googleapis.com/v1beta/openai/",
  maxRetries: 0, // Disable built-in retries
});

const groqClient = new OpenAI({
  apiKey: process.env.GROQ_API_KEY,
  baseURL: "https://api.groq.com/openai/v1",
  maxRetries: 0,
});

const pollinationsClient = new OpenAI({
  apiKey: process.env.POLLINATIONS_API_KEY,
  baseURL: "https://gen.pollinations.ai/v1",
  maxRetries: 0,
});

// Helper to strictly abort if it takes too long
async function withTimeout<T>(promise: Promise<T>, ms: number, name: string): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) =>
      setTimeout(() => reject(new Error(`${name} timed out`)), ms)
    ),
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

  // 1. Try Gemini (Strict 35-second timeout)
  try {
    const res = await withTimeout(
      geminiClient.chat.completions.create({
        model: "gemini-2.0-flash",
        messages,
        temperature: 0.7,
      }),
      35000,
      "Gemini"
    );
    return { provider: "gemini", content: res.choices[0].message.content || "" };
  } catch (err: any) {
    console.warn("Gemini failed:", err.message);
  }

  // 2. Try Groq (Strict 35-second timeout)
  try {
    const res = await withTimeout(
      groqClient.chat.completions.create({
        model: "llama-3.1-8b-instant",
        messages,
        temperature: 0.7,
      }),
      35000,
      "Groq"
    );
    return { provider: "groq", content: res.choices[0].message.content || "" };
  } catch (err: any) {
    console.warn("Groq failed:", err.message);
  }

  // 3. Try Pollinations (Strict 35-second timeout)
  try {
    const res = await withTimeout(
      pollinationsClient.chat.completions.create({
        model: "openai",
        messages,
        temperature: 0.7,
      }),
      35000,
      "Pollinations"
    );
    const text = res.choices[0].message.content || "";
    if (!text || /error|rate.?limit|failed|unavailable/i.test(text)) {
      throw new Error("Pollinations returned error content");
    }
    return { provider: "pollinations", content: text };
  } catch (err: any) {
    console.error("Pollinations failed:", err.message);
  }

  throw new Error("All AI providers failed");
}
