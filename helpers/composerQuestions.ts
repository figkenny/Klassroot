export type ComposerQuestion = { question: string; options: string[]; correct: number; marks: string; note: string; explanation: string };

export const blankQuestion = (): ComposerQuestion => ({ question: "", options: ["", "", "", ""], correct: 0, marks: "1", note: "", explanation: "" });

const isBlank = (q: ComposerQuestion) => !q.question.trim() && q.options.every((o) => !o.trim());
const letter = (i: number) => String.fromCharCode(65 + i);

// Empty question cards are ignored; the first real problem is described in plain words for the tutor.
export function questionProblem(questions: ComposerQuestion[]): string | null {
  const filled = questions.map((q, i) => ({ q, n: i + 1 })).filter(({ q }) => !isBlank(q));
  if (filled.length === 0) return "Add at least one question, or turn off auto-marked questions.";
  for (const { q, n } of filled) {
    if (q.question.trim().length < 3) return `Question ${n}: write the question.`;
    if (q.options.filter((o) => o.trim()).length < 2) return `Question ${n}: give at least two answer options.`;
    if (!q.options[q.correct]?.trim()) return `Question ${n}: the answer marked correct (${letter(q.correct)}) is empty. Select a filled option.`;
  }
  return null;
}

// Drops empty question cards and empty options, keeping the correct answer pointed at the same text.
export function toAssessmentQuestions(questions: ComposerQuestion[]) {
  return questions.filter((q) => !isBlank(q)).map((q) => {
    const kept = q.options.map((text, index) => ({ text: text.trim(), index })).filter((o) => o.text);
    return {
      question: q.question.trim(),
      options: kept.map((o) => o.text),
      correctIndex: Math.max(0, kept.findIndex((o) => o.index === q.correct)),
      marks: Math.min(10, Math.max(1, Math.round(Number(q.marks) || 1))),
      note: q.note,
      explanation: q.explanation,
    };
  });
}
