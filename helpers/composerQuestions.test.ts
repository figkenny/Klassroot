import assert from "node:assert/strict";
import { test } from "node:test";
import { blankQuestion, questionProblem, toAssessmentQuestions } from "./composerQuestions";

const q = (over: Partial<ReturnType<typeof blankQuestion>>) => ({ ...blankQuestion(), ...over });

test("explains the first problem in plain words", () => {
  assert.match(questionProblem([blankQuestion()])!, /at least one question/);
  assert.match(questionProblem([q({ question: "What is 2+2?", options: ["4", "", "", ""] })])!, /at least two/);
  assert.match(questionProblem([q({ question: "What is 2+2?", options: ["4", "5", "", ""], correct: 2 })])!, /Question 1.*\(C\)/);
  assert.equal(questionProblem([q({ question: "What is 2+2?", options: ["4", "5", "", ""] })]), null);
});

test("drops empty cards and options and keeps the right answer", () => {
  const out = toAssessmentQuestions([blankQuestion(), q({ question: " Capital of France? ", options: ["Rome", "", "Paris", ""], correct: 2 })]);
  assert.equal(out.length, 1);
  assert.deepEqual(out[0].options, ["Rome", "Paris"]);
  assert.equal(out[0].correctIndex, 1);
});
