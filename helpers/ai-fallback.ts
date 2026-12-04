// helpers/ai-fallback.ts
import OpenAI from "openai";

// Gemini (via OpenAI-compatible endpoint)
const geminiClient = new OpenAI({
  apiKey: process.env.GEMINI_API_KEY,
  baseURL: "https://generativelanguage.googleapis.com/v1beta/openai/",
});

// Groq
const groqClient = new OpenAI({
  apiKey: process.env.GROQ_API_KEY,
  baseURL: "https://api.groq.com/openai/v1",
});

// Pollinations (requires key, note the baseURL)
const pollinationsClient = new OpenAI({
  apiKey: process.env.POLLINATIONS_API_KEY, // sk_... key
  baseURL: "https://gen.pollinations.ai/v1",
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

  // 1. Gemini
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

  // 2. Groq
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

  // 3. Pollinations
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
