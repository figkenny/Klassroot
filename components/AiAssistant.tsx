import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Copy, Sparkles, PenLine } from "lucide-react";
import { toast } from "sonner";
import { Button } from "./Button";
import { Input } from "./Input";
import { Switch } from "./Switch";
import { Textarea } from "./Textarea";
import { postAiResearch, type OutputType as ResearchOut } from "../endpoints/ai/research_POST.schema";
import { postAiLesson, type OutputType as LessonOut } from "../endpoints/ai/lesson_POST.schema";
import { postAiQuestions, type OutputType as QuestionsOut } from "../endpoints/ai/questions_POST.schema";
import { postAiTeach, type OutputType as TeachOut } from "../endpoints/ai/teach_POST.schema";
import { AiDiagram } from "./AiDiagram";
import { PostToClass } from "./PostToClass";
import { useAuth } from "../helpers/useAuth";
import { useBatchedDrafting } from "../helpers/useBatchedDrafting";
import styles from "./AiAssistant.module.css";

export const aiErrorHandler = (setNotice: (s: string | null) => void) => (e: Error) => {
  if (e.message.startsWith("AI features are temporarily unavailable")) setNotice(e.message);
  else toast.error(e.message);
};

const copy = async (text: string) => {
  try {
    await navigator.clipboard.writeText(text);
    toast.success("Copied");
  } catch {
    toast.error("Couldn't copy. Please select the text and copy it by hand.");
  }
};

const renderMarkdownText = (text: string) => {
  if (!text) return null;
  const parts = text.split(/(!\[.*?\]\(.*?\)|\*\*.*?\*\*)/g);
  return parts.map((part, i) => {
    const imgMatch = part.match(/!\[(.*?)\]\((.*?)\)/);
    if (imgMatch) {
      return <img key={i} src={imgMatch[2]} alt={imgMatch[1]} style={{ maxWidth: "100%", borderRadius: "8px", margin: "10px 0" }} />;
    }
    const boldMatch = part.match(/\*\*(.*?)\*\*/);
    if (boldMatch) {
      return <strong key={i}>{boldMatch[1]}</strong>;
    }
    return <span key={i}>{part}</span>;
  });
};

const Sources = ({ list }: { list: string[] }) =>
  list.length === 0 ? null : (
    <div className={styles.sources}>
      <strong>Sources</strong>
      {list.map((s) => (
        <a key={s} href={s} target="_blank" rel="noreferrer">{s}</a>
      ))}
    </div>
  );

export const AiAssistant = () => {
  const { authState } = useAuth();
  const isAdmin = authState.type === "authenticated" && authState.user.role === "admin";
  
  // Toggle State (Defaults to AI so existing behavior is kept)
  const [draftMode, setDraftMode] = useState<"ai" | "manual">("ai");

  // Manual State
  const [manualTitle, setManualTitle] = useState("");
  const [manualText, setManualText] = useState("");

  // AI State
  const [tab, setTab] = useState<"research" | "lesson" | "exam" | "teach">("research");
  const [tTopic, setTTopic] = useState("");
  const [tSubject, setTSubject] = useState<"maths" | "chemistry" | "science" | "other" | "drawing">("maths");
  const [tLevel, setTLevel] = useState<"beginner" | "intermediate" | "advanced">("intermediate");
  const [tDiagram, setTDiagram] = useState(true);
  const [taught, setTaught] = useState<TeachOut | null>(null);
  const TOPIC_IDEAS: { label: string; subject: typeof tSubject; topic: string }[] = [
    { label: "Angles", subject: "maths", topic: "Angles on a straight line, at a point and in parallel lines" },
    { label: "Circles", subject: "maths", topic: "Circle theorems: angle at the centre, angles in the same segment, tangents" },
    { label: "Quadratics", subject: "maths", topic: "Solving quadratic equations by factorising, completing the square and the formula" },
    { label: "Polynomials", subject: "maths", topic: "Polynomials: addition, multiplication, division, factor and remainder theorems" },
    { label: "Binomials", subject: "maths", topic: "Binomial expansion using Pascal's triangle and the binomial theorem" },
    { label: "Chemical equations", subject: "chemistry", topic: "Writing and balancing chemical equations" },
    ...(isAdmin
      ? [
          { label: "Draw a house", subject: "drawing" as const, topic: "A house with a garden" },
          { label: "Draw a lion", subject: "drawing" as const, topic: "A friendly lion" },
          { label: "Draw a car", subject: "drawing" as const, topic: "A bus on the road" },
        ]
      : []),
  ];
  const [notice, setNotice] = useState<string | null>(null);
  const onError = aiErrorHandler(setNotice);
  
  const doTeach = useMutation({ mutationFn: postAiTeach, onSuccess: setTaught, onError });

  const [query, setQuery] = useState("");
  const [research, setResearch] = useState<ResearchOut | null>(null);
  const doResearch = useMutation({ mutationFn: postAiResearch, onSuccess: setResearch, onError });

  const [mode, setMode] = useState<"outline" | "lesson">("outline");
  const [topic, setTopic] = useState("");
  const [level, setLevel] = useState<"beginner" | "intermediate" | "advanced">("beginner");
  const [length, setLength] = useState<"short" | "medium" | "long">("medium");
  const [count, setCount] = useState("6");
  const [notes, setNotes] = useState("");
  const [web, setWeb] = useState(false);
  const [lesson, setLesson] = useState<LessonOut | null>(null);
  const doLesson = useMutation({ mutationFn: postAiLesson, onSuccess: setLesson, onError });

  const [material, setMaterial] = useState("");
  const [qCount, setQCount] = useState("8");
  const [difficulty, setDifficulty] = useState<"easy" | "medium" | "hard">("medium");
  const [questions, setQuestions] = useState<QuestionsOut | null>(null);
  const draftQs = useBatchedDrafting<QuestionsOut["questions"][number]>({
    batchSize: 20,
    run: async (batch, avoid) => (await postAiQuestions({ material, count: Math.max(3, batch), difficulty, avoid })).questions,
    textOf: (q) => q.question,
    onItems: (items) => setQuestions((prev) => ({ questions: [...(prev?.questions ?? []), ...items] })),
    onError,
  });

  const questionsText = (q: QuestionsOut) =>
    q.questions
      .map((x, i) => `${i + 1}. ${x.question}\n${x.options.map((o, k) => `   ${String.fromCharCode(65 + k)}. ${o}`).join("\n")}\n   Answer: ${String.fromCharCode(65 + x.correctIndex)}`)
      .join("\n\n");

  return (
    <div className={styles.wrap}>
      {/* --- THE TOGGLE AT THE TOP OF THE AI BOX --- */}
      <div className={styles.seg} style={{ marginBottom: "20px" }}>
        <Button 
          size="sm" 
          variant={draftMode === "ai" ? "primary" : "outline"} 
          onClick={() => setDraftMode("ai")}
        >
          <Sparkles size={14} style={{ marginRight: "6px" }} /> Tutor Assistant (AI)
        </Button>
        <Button 
          size="sm" 
          variant={draftMode === "manual" ? "primary" : "outline"} 
          onClick={() => setDraftMode("manual")}
        >
          <PenLine size={14} style={{ marginRight: "6px" }} /> Manual Draft
        </Button>
      </div>

      {draftMode === "manual" ? (
        <div style={{ display: "flex", flexDirection: "column", gap: "15px" }}>
          <Input 
            placeholder="Post Title (e.g., Introduction to Sets)" 
            value={manualTitle} 
            onChange={(e) => setManualTitle(e.target.value)} 
          />
          <Textarea 
            rows={10} 
            placeholder="Type or paste your lesson, classwork, test, or homework here..." 
            value={manualText} 
            onChange={(e) => setManualText(e.target.value)} 
          />
          <PostToClass title={manualTitle} body={manualText} />
        </div>
      ) : (
        <>
          <p className={styles.muted}>
            <Sparkles size={14} /> Your Tutor Assistant drafts lessons and exam questions and researches topics on the web. It is powered by
            AI and can make mistakes, so always check facts and answers yourself before publishing.
          </p>
          <div className={styles.seg}>
            <Button size="sm" variant={tab === "research" ? "primary" : "outline"} onClick={() => setTab("research")}>Research</Button>
            <Button size="sm" variant={tab === "lesson" ? "primary" : "outline"} onClick={() => setTab("lesson")}>Lesson writer</Button>
            <Button size="sm" variant={tab === "exam" ? "primary" : "outline"} onClick={() => setTab("exam")}>Exam builder</Button>
            <Button size="sm" variant={tab === "teach" ? "primary" : "outline"} onClick={() => setTab("teach")}>Teach &amp; draw</Button>
          </div>
          {notice && <p className={styles.notice}>{notice}</p>}

          {tab === "research" && (
            <>
              <Input placeholder="What do you want to find out? e.g. key topics in WAEC Biology 2025" value={query} onChange={(e) => setQuery(e.target.value)} maxLength={300} />
              <Button disabled={doResearch.isPending} onClick={() => doResearch.mutate({ query })}>
                {doResearch.isPending ? "Searching…" : "Search the web"}
              </Button>
              {research && (
                <div className={styles.result}>
                  <div className={styles.text}>{research.answer}</div>
                  <Sources list={research.sources} />
                  <div><Button size="sm" variant="outline" onClick={() => copy(research.answer)}><Copy size={14} /> Copy</Button></div>
                </div>
              )}
            </>
          )}

          {tab === "lesson" && (
            <>
              <div className={styles.seg}>
                <Button size="sm" variant={mode === "outline" ? "primary" : "outline"} onClick={() => setMode("outline")}>Course outline</Button>
                <Button size="sm" variant={mode === "lesson" ? "primary" : "outline"} onClick={() => setMode("lesson")}>One full lesson</Button>
              </div>
              <Input placeholder={mode === "outline" ? "Course topic, e.g. Introduction to Digital Marketing" : "Lesson topic, e.g. How social media ads are priced"} value={topic} onChange={(e) => setTopic(e.target.value)} maxLength={200} />
              <div className={styles.grid}>
                <div>
                  <label className={styles.label}>Level</label>
                  <select className={styles.select} value={level} onChange={(e) => setLevel(e.target.value as typeof level)}>
                    <option value="beginner">Beginner</option>
                    <option value="intermediate">Intermediate</option>
                    <option value="advanced">Advanced</option>
                  </select>
                </div>
                {mode === "outline" ? (
                  <div>
                    <label className={styles.label}>Number of lessons</label>
                    <Input type="number" inputMode="numeric" value={count} onChange={(e) => setCount(e.target.value)} />
                  </div>
                ) : (
                  <div>
                    <label className={styles.label}>Length</label>
                    <select className={styles.select} value={length} onChange={(e) => setLength(e.target.value as typeof length)}>
                      <option value="short">Short (~300 words)</option>
                      <option value="medium">Medium (~700 words)</option>
                      <option value="long">Long (~1,200 words)</option>
                    </select>
                  </div>
                )}
              </div>
              <Textarea rows={2} placeholder="Extra notes (optional): audience, things to include or avoid" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={1000} />
              <div className={styles.toggle}>
                <span>Check the web while writing (slower, uses more credits)</span>
                <Switch checked={web} onCheckedChange={setWeb} />
              </div>
              <Button
                disabled={doLesson.isPending}
                onClick={() => doLesson.mutate({ mode, topic, level, length, lessonCount: Math.round(Number(count) || 6), notes, useWebSearch: web })}
              >
                {doLesson.isPending ? "Writing…" : mode === "outline" ? "Draft the outline" : "Write the lesson"}
              </Button>
              {lesson && lesson.mode === "outline" && (
                <div className={styles.result}>
                  {lesson.lessons.map((l, i) => (
                    <div key={i} className={styles.q}>
                      <strong>{i + 1}. {l.title}</strong>
                      <span className={styles.muted}>{l.summary}</span>
                    </div>
                  ))}
                  <Sources list={lesson.sources} />
                  <div>
                    <Button size="sm" variant="outline" onClick={() => copy(lesson.lessons.map((l, i) => `${i + 1}. ${l.title}: ${l.summary}`).join("\n"))}>
                      <Copy size={14} /> Copy outline
                    </Button>
                  </div>
                </div>
              )}
              {lesson && lesson.mode === "lesson" && (
                <div className={styles.result}>
                  <strong>{lesson.title}</strong>
                  <div className={styles.text}>{renderMarkdownText(lesson.content)}</div>
                  <Sources list={lesson.sources} />
                  <div>
                    <Button size="sm" variant="outline" onClick={() => copy(`${lesson.title}\n\n${lesson.content}`)}><Copy size={14} /> Copy lesson</Button>
                  </div>
                  <PostToClass title={lesson.title} body={lesson.content} />
                </div>
              )}
            </>
          )}

          {tab === "teach" && (
            <>
              <div className={styles.seg}>
                {TOPIC_IDEAS.map((t) => (
                  <Button key={t.label} size="sm" variant="outline" onClick={() => { setTSubject(t.subject); setTTopic(t.topic); }}>{t.label}</Button>
                ))}
              </div>
              <Input placeholder="Topic to teach, e.g. Circle theorems, or Balancing combustion equations" value={tTopic} onChange={(e) => setTTopic(e.target.value)} maxLength={200} />
              <div className={styles.grid}>
                <div>
                  <label className={styles.label}>Subject</label>
                  <select className={styles.select} value={tSubject} onChange={(e) => setTSubject(e.target.value as typeof tSubject)}>
                    <option value="maths">Mathematics</option>
                    <option value="chemistry">Chemistry</option>
                    <option value="science">Other science</option>
                    <option value="other">Other</option>
                    {isAdmin && <option value="drawing">Drawing for children (any object, in colour)</option>}
                  </select>
                </div>
                <div>
                  <label className={styles.label}>Level</label>
                  <select className={styles.select} value={tLevel} onChange={(e) => setTLevel(e.target.value as typeof tLevel)}>
                    <option value="beginner">Beginner</option>
                    <option value="intermediate">Intermediate</option>
                    <option value="advanced">Advanced</option>
                  </select>
                </div>
              </div>
              <div className={styles.toggle}>
                <span>Draw and label a diagram</span>
                <Switch checked={tDiagram} onCheckedChange={setTDiagram} />
              </div>
              <Button disabled={doTeach.isPending} onClick={() => doTeach.mutate({ topic: tTopic, subject: tSubject, level: tLevel, withDiagram: tDiagram })}>
                {doTeach.isPending ? "Preparing the lesson…" : "Teach me this topic"}
              </Button>
              {taught && (
                <div className={styles.result}>
                  <strong>{taught.title}</strong>
                  {taught.diagram && <AiDiagram diagram={taught.diagram} />}
                  {tDiagram && !taught.diagram && <p className={styles.muted}>The assistant couldn't draw a usable diagram this time. Press the button again to retry.</p>}
                  <div className={styles.text}>{renderMarkdownText(taught.explanation)}</div>
                  <div><Button size="sm" variant="outline" onClick={() => copy(`${taught.title}\n\n${taught.explanation}`)}><Copy size={14} /> Copy lesson text</Button></div>
                  <PostToClass title={taught.title} body={taught.explanation} diagram={taught.diagram} />
                </div>
              )}
            </>
          )}

          {tab === "exam" && (
            <>
              <Textarea rows={7} placeholder="Paste the lesson text the exam should cover" value={material} onChange={(e) => setMaterial(e.target.value)} maxLength={12000} />
              <div className={styles.grid}>
                <div>
                  <label className={styles.label}>Number of questions</label>
                  <Input type="number" inputMode="numeric" value={qCount} onChange={(e) => setQCount(e.target.value)} />
                </div>
                <div>
                  <label className={styles.label}>Difficulty</label>
                  <select className={styles.select} value={difficulty} onChange={(e) => setDifficulty(e.target.value as typeof difficulty)}>
                    <option value="easy">Easy</option>
                    <option value="medium">Medium</option>
                    <option value="hard">Hard</option>
                  </select>
                </div>
              </div>
              <div className={styles.seg}>
                <Button
                  disabled={draftQs.busy || material.trim().length < 30}
                  onClick={() => {
                    setQuestions({ questions: [] });
                    draftQs.start(Math.max(1, Math.round(Number(qCount) || 8)));
                  }}
                >
                  {draftQs.busy ? `Preparing ${draftQs.done} of ${draftQs.total}…` : "Prepare exam questions"}
                </Button>
                {draftQs.busy && <Button variant="outline" onClick={draftQs.stop}>Stop</Button>}
              </div>
              {questions && (
                <div className={styles.result}>
                  {questions.questions.map((q, i) => (
                    <div key={i} className={styles.q}>
                      <strong>{i + 1}. {q.question}</strong>
                      {q.options.map((o, k) => (
                        <span key={k} className={k === q.correctIndex ? styles.correct : undefined}>
                          {String.fromCharCode(65 + k)}. {o}{k === q.correctIndex ? "  ✔" : ""}
                        </span>
                      ))}
                    </div>
                  ))}
                  <div><Button size="sm" variant="outline" onClick={() => copy(questionsText(questions))}><Copy size={14} /> Copy questions</Button></div>
                  {!draftQs.busy && questions.questions.length > 0 && (
                    <PostToClass title="Test" body="Answer every question." questions={questions.questions} />
                  )}
                </div>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
};
