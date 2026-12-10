import assert from "node:assert/strict";
import test from "node:test";
import { toast } from "sonner";
import superjson from "superjson";
import { postAiLesson } from "../endpoints/ai/lesson_POST.schema";
import { aiErrorHandler } from "./aiError";

const lesson = {
  mode: "lesson" as const,
  topic: "Indices and logarithms",
  level: "intermediate" as const,
  length: "medium" as const,
  lessonCount: 6,
  notes: "",
  useWebSearch: true,
};

test("lesson request surfaces API failures in the notice and toast", async () => {
  const originalFetch = globalThis.fetch;
  let notice: string | null = null;
  try {
    globalThis.fetch = async (input, init) => {
      assert.equal(input, "/_api/ai/lesson");
      assert.deepEqual(superjson.parse(String(init?.body)), lesson);
      return new Response(superjson.stringify({ error: "The assistant is busy. Please try again." }), { status: 429 });
    };
    await postAiLesson(lesson).catch(aiErrorHandler((message) => { notice = message; }));
    assert.equal(notice, "The assistant is busy. Please try again.");
    assert.equal(toast.getHistory().at(-1)?.title, notice);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("validation and connection errors are readable", async () => {
  const messages: string[] = [];
  const onError = aiErrorHandler((message) => { if (message) messages.push(message); });
  try {
    postAiLesson({ ...lesson, topic: "" });
    assert.fail("A topic is required");
  } catch (error) {
    onError(error as Error);
  }
  onError(new TypeError("Failed to fetch"));
  assert.deepEqual(messages, [
    "Enter a topic",
    "Could not connect to the assistant. Check your connection and try again.",
  ]);
});
