export async function runAi(args: {
  actor: Actor;
  kind: string;
  instructions: string;
  input: string;
  webSearch?: boolean;
  effort?: "none" | "low" | "medium";
  maxOutputTokens?: number;
}): Promise<{ text: string; sources: string[] }> {
  try {
    const finalInput = args.webSearch 
      ? `${args.input}\n\n(Note: Use your knowledge to answer.)` 
      : args.input;

    const { provider, content } = await generateWithFallback(finalInput, args.instructions);
    
    if (!content) {
      throw new HttpError(502, "The assistant returned an empty answer.");
    }

    await db
      .insertInto("aiUsage")
      .values({ userId: args.actor.id, kind: args.kind, creditsMilli: 0 })
      .execute();

    return { text: content, sources: [] };
  } catch (e: any) {
    if (e instanceof HttpError) throw e;
    console.error("AI Fallback failed:", e.message);
    // This will show the REAL error on the frontend so we know what is wrong
    throw new HttpError(502, `AI Error: ${e.message}`);
  }
}
