// helpers/ai-fallback.ts
import OpenAI from "openai";

// 1. Gemini (via OpenAI-compatible endpoint)
const geminiClient = new OpenAI({
  apiKey: process.env.GEMINI_API_KEY,
  baseURL: "https://generativelanguage.googleapis.com/v1beta/openai/",
  timeout: 40000, // Force timeout after 40 seconds
  maxRetries: 0,  // Disable automatic retries to avoid doubling the wait
});

// 2. Groq
const groqClient = new OpenAI({
  apiKey: process.env.GROQ_API_KEY,
  baseURL: "https://api.groq.com/openai/v1",
  timeout: 40000,
  maxRetries: 0,
});

// 3. Pollinations
const pollinationsClient = new OpenAI({
  apiKey: process.env.POLLINATIONS_API_KEY,
  baseURL: "https://gen.pollinations.ai/v1",
  timeout: 40000,
  maxRetries: 0,
});

export async function generateWithFallback(
  prompt: string,
  systemPrompt?: string
): Promise<{ provider: string; content: string }> {
  const messages = [
    ...(systemPrompt
      ? [{ role: "system" as const, content: systemPrompt }]
      : []),
    { role: "user" as const, content: prompt },
  ];

  // 1. Try Gemini
  try {
    const res = await geminiClient.chat.completions.create({
      model: "gemini-2.0-flash",
      messages,
      temperature: 0.7,
    });
    return {
      provider: "gemini",
      content: res.choices[0].message.content || "",
    };
  } catch (err: any) {
    console.warn("Gemini failed:", err.message);
  }

  // 2. Try Groq
  try {
    const res = await groqClient.chat.completions.create({
      model: "llama-3.1-8b-instant",
      messages,
      temperature: 0.7,
    });
    return {
      provider: "groq",
      content: res.choices[0].message.content || "",
    };
  } catch (err: any) {
    console.warn("Groq failed:", err.message);
  }

  // 3. Try Pollinations
  try {
    const res = await pollinationsClient.chat.completions.create({
      model: "openai",
      messages,
      temperature: 0.7,
    });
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
