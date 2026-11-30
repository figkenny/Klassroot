import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Sparkles, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "./Badge";
import { Button } from "./Button";
import { Input } from "./Input";
import { Panel } from "./Panel";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./Select";
import { Skeleton } from "./Skeleton";
import { Textarea } from "./Textarea";
import { formatNaira } from "../helpers/formatNaira";
import { PQ_BODIES, bodyLabel, checkBankQuestion, parseQuestionLines, planLabel, type BankQuestion, type PqBody } from "../helpers/pastQuestions";
import { getAdminPqOverview } from "../endpoints/admin/pq_overview_GET.schema";
import { postAdminPqPrices } from "../endpoints/admin/pq_prices_POST.schema";
import { getAdminPqQuestions } from "../endpoints/admin/pq_questions_GET.schema";
import { postAdminPqQuestionsSave } from "../endpoints/admin/pq_questions_save_POST.schema";
import { postAdminPqQuestionsDelete } from "../endpoints/admin/pq_questions_delete_POST.schema";
import { postAdminPqAi } from "../endpoints/admin/pq_ai_POST.schema";
import styles from "./PastQuestions.module.css";

const LETTERS = ["A", "B", "C", "D", "E"];
const blank = { question: "", options: ["", "", "", ""], correct: 0, explanation: "" };

// Admin: set the subscription prices, and fill the question bank (one by one, pasted in bulk, or drafted by the assistant and reviewed).
export const AdminPastQuestions = () => {
  const qc = useQueryClient();
  const overview = useQuery({ queryKey: ["admin", "pq", "overview"], queryFn: getAdminPqOverview, staleTime: 15 * 1000 });

  // prices (in Naira)
  const [prices, setPrices] = useState<Record<number, string> | null>(null);
  const priceVal = (m: number) => prices?.[m] ?? String((overview.data?.prices.find((p) => p.months === m)?.priceKobo ?? 0) / 100);
  const savePrices = useMutation({
    mutationFn: postAdminPqPrices,
    onSuccess: () => {
      toast.success("Prices saved. They apply to new purchases.");
      setPrices(null);
      qc.invalidateQueries({ queryKey: ["admin", "pq"] });
      qc.invalidateQueries({ queryKey: ["pq"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  // where new questions go
  const [body, setBody] = useState<PqBody>("jamb");
  const [subject, setSubject] = useState("");
  const [year, setYear] = useState("");
  const [topic, setTopic] = useState("");
  const [school, setSchool] = useState("");
  const [status, setStatus] = useState<"published" | "draft">("published");
  const meta = { body, subject: subject.trim(), year: year ? Number(year) : null, topic, school, status };
  const metaOk = meta.subject.length >= 2 && (meta.year === null || (Number.isInteger(meta.year) && meta.year >= 1980 && meta.year <= 2100));

  const afterSave = () => {
    qc.invalidateQueries({ queryKey: ["admin", "pq"] });
    qc.invalidateQueries({ queryKey: ["pq"] });
  };
  const save = useMutation({
    mutationFn: postAdminPqQuestionsSave,
    onSuccess: (r) => {
      toast.success(`${r.saved} question${r.saved === 1 ? "" : "s"} saved`);
      afterSave();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  // one question
  const [editId, setEditId] = useState<number | null>(null);
  const [one, setOne] = useState(blank);
  const oneQ: BankQuestion = { question: one.question, options: one.options.filter((o) => o.trim()), correctIndex: one.correct, explanation: one.explanation };
  const oneProblem = checkBankQuestion(oneQ);

  // bulk paste
  const [paste, setPaste] = useState("");
  const parsed = useMemo(() => parseQuestionLines(paste), [paste]);

  // assistant drafts
  const [aiTopic, setAiTopic] = useState("");
  const [aiCount, setAiCount] = useState("10");
  const [drafts, setDrafts] = useState<BankQuestion[]>([]);
  const ai = useMutation({
    mutationFn: postAdminPqAi,
    onSuccess: (r) => setDrafts(r.questions.map((x) => ({ question: x.question, options: x.options, correctIndex: x.correctIndex, explanation: x.explanation ?? "" }))),
    onError: (e: Error) => toast.error(e.message),
  });

  // the bank
  const [fBody, setFBody] = useState("all");
  const [fStatus, setFStatus] = useState("all");
  const [fText, setFText] = useState("");
  const bank = useQuery({
    queryKey: ["admin", "pq", "bank", fBody, fStatus, fText],
    queryFn: () => getAdminPqQuestions({ body: fBody as never, status: fStatus as never, q: fText }),
    staleTime: 10 * 1000,
  });
  const del = useMutation({
    mutationFn: postAdminPqQuestionsDelete,
    onSuccess: () => {
      toast.success("Deleted");
      afterSave();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const o = overview.data;
  const priceKobo = (m: number) => Math.round(Number(priceVal(m)) * 100);

  return (
    <div className={styles.col}>
      <Panel title="Subscriptions">
        {!o ? (
          <Skeleton style={{ height: 80 }} />
        ) : (
          <div className={styles.col}>
            <p className={styles.muted}>
              {o.activeSubscribers} active subscriber{o.activeSubscribers === 1 ? "" : "s"} · {formatNaira(o.revenueKobo)} earned in total. Questions in the bank:{" "}
              {o.questionsByBody.map((b) => `${bodyLabel(b.body)} ${b.published}${b.draft ? ` (+${b.draft} draft)` : ""}`).join(" · ")}
            </p>
            <div className={styles.plans}>
              {o.prices.map((p) => (
                <label key={p.months} className={styles.field}>
                  <span className={styles.label}>{planLabel(p.months)} (₦)</span>
                  <Input type="number" inputMode="decimal" value={priceVal(p.months)} onChange={(e) => setPrices({ ...(prices ?? {}), [p.months]: e.target.value })} />
                </label>
              ))}
            </div>
            <div>
              <Button
                disabled={savePrices.isPending || prices === null}
                onClick={() => savePrices.mutate({ oneMonthKobo: priceKobo(1), threeMonthsKobo: priceKobo(3), twelveMonthsKobo: priceKobo(12) })}
              >
                {savePrices.isPending ? "Saving…" : "Save prices"}
              </Button>
            </div>
          </div>
        )}
      </Panel>

      <Panel title="Add questions">
        <div className={styles.col}>
          <p className={styles.muted}>
            Only add questions you have the right to use: your own, or ones you have permission to publish. Real WAEC, NECO and JAMB papers are copyrighted. Each question needs the right answer and the reason.
          </p>
          <div className={styles.chips}>
            {PQ_BODIES.map((b) => (
              <Button key={b.key} size="sm" variant={body === b.key ? "primary" : "outline"} onClick={() => setBody(b.key)}>{b.label}</Button>
            ))}
          </div>
          <div className={styles.row}>
            <Input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Subject, e.g. Mathematics" aria-label="Subject" style={{ maxWidth: 240 }} />
            <Input type="number" value={year} onChange={(e) => setYear(e.target.value)} placeholder="Year (optional)" aria-label="Exam year" style={{ maxWidth: 150 }} />
            <Input value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="Topic (optional)" aria-label="Topic" style={{ maxWidth: 220 }} />
            {body === "post_utme" && <Input value={school} onChange={(e) => setSchool(e.target.value)} placeholder="School (optional)" aria-label="School" style={{ maxWidth: 220 }} />}
            <Select value={status} onValueChange={(v) => setStatus(v as "published" | "draft")}>
              <SelectTrigger style={{ minWidth: 140 }}><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="published">Published</SelectItem>
                <SelectItem value="draft">Draft (hidden)</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className={styles.card}>
            <span className={styles.label}>{editId ? `Changing question #${editId}` : "One question"}</span>
            <Textarea value={one.question} onChange={(e) => setOne({ ...one, question: e.target.value })} placeholder="The question" aria-label="Question" />
            {one.options.map((opt, i) => (
              <div key={i} className={styles.row}>
                <Button size="sm" variant={one.correct === i ? "primary" : "outline"} onClick={() => setOne({ ...one, correct: i })} aria-label={`Mark ${LETTERS[i]} as correct`}>{LETTERS[i]}</Button>
                <Input value={opt} onChange={(e) => setOne({ ...one, options: one.options.map((x, j) => (j === i ? e.target.value : x)) })} placeholder={`Option ${LETTERS[i]}`} aria-label={`Option ${LETTERS[i]}`} style={{ flex: 1, minWidth: 200 }} />
              </div>
            ))}
            <p className={styles.muted}>The highlighted letter is the correct answer.</p>
            <Textarea value={one.explanation} onChange={(e) => setOne({ ...one, explanation: e.target.value })} placeholder="Why this answer is right (students see this after they submit)" aria-label="Explanation" />
            {oneProblem && one.question && <p className={styles.muted}>{oneProblem}</p>}
            <div className={styles.row}>
              <Button
                disabled={save.isPending || !metaOk || !!oneProblem}
                onClick={() =>
                  save.mutate(
                    { ...meta, id: editId ?? undefined, questions: [oneQ] },
                    { onSuccess: () => { setOne(blank); setEditId(null); } }
                  )
                }
              >
                {editId ? "Save changes" : "Add question"}
              </Button>
              {editId && <Button variant="ghost" onClick={() => { setEditId(null); setOne(blank); }}>Cancel</Button>}
            </div>
          </div>

          <div className={styles.card}>
            <span className={styles.label}>Paste many at once</span>
            <p className={styles.muted}>One question per line: question | option A | option B | option C | option D | correct letter | explanation</p>
            <Textarea className={styles.textarea} value={paste} onChange={(e) => setPaste(e.target.value)} aria-label="Questions to paste" />
            {parsed.errors.map((e) => <p key={e} className={styles.muted}>{e}</p>)}
            <div className={styles.row}>
              <Button
                disabled={save.isPending || !metaOk || parsed.questions.length === 0 || parsed.questions.length > 200}
                onClick={() => save.mutate({ ...meta, questions: parsed.questions }, { onSuccess: () => setPaste("") })}
              >
                Add {parsed.questions.length} question{parsed.questions.length === 1 ? "" : "s"}
              </Button>
              {parsed.errors.length > 0 && <span className={styles.muted}>Lines with problems are skipped.</span>}
            </div>
          </div>

          <div className={styles.card}>
            <span className={styles.label}>Draft with the assistant</span>
            <p className={styles.muted}>Writes new practice questions in the style of the exam (not copies of real papers). Check every answer and reason before you add them.</p>
            <div className={styles.row}>
              <Input value={aiTopic} onChange={(e) => setAiTopic(e.target.value)} placeholder="Topic, e.g. Quadratic equations" aria-label="Topic for the assistant" style={{ maxWidth: 280 }} />
              <Input type="number" value={aiCount} onChange={(e) => setAiCount(e.target.value)} aria-label="How many" style={{ maxWidth: 90 }} />
              <Button
                variant="outline"
                disabled={ai.isPending || meta.subject.length < 2 || aiTopic.trim().length < 3}
                onClick={() => ai.mutate({ body, subject: meta.subject, topic: aiTopic, count: Math.min(15, Math.max(1, Math.floor(Number(aiCount)) || 10)) })}
              >
                <Sparkles size={16} /> {ai.isPending ? "Drafting…" : "Draft questions"}
              </Button>
            </div>
            {drafts.map((d, i) => (
              <div key={i} className={styles.card}>
                <p className={styles.qText}>{i + 1}. {d.question}</p>
                {d.options.map((opt, oi) => <div key={oi} className={`${styles.option} ${oi === d.correctIndex ? styles.optionRight : ""}`}><span className={styles.letter}>{LETTERS[oi]}</span><span>{opt}</span></div>)}
                <p className={styles.explain}>{d.explanation}</p>
                <div><Button size="sm" variant="ghost" onClick={() => setDrafts(drafts.filter((_, j) => j !== i))}><Trash2 size={14} /> Remove</Button></div>
              </div>
            ))}
            {drafts.length > 0 && (
              <div className={styles.row}>
                <Button disabled={save.isPending || !metaOk} onClick={() => save.mutate({ ...meta, questions: drafts }, { onSuccess: () => setDrafts([]) })}>
                  Add {drafts.length} reviewed question{drafts.length === 1 ? "" : "s"}
                </Button>
                <Button variant="ghost" onClick={() => setDrafts([])}>Discard all</Button>
              </div>
            )}
          </div>
        </div>
      </Panel>

      <Panel title="Question bank">
        <div className={styles.col}>
          <div className={styles.row}>
            <Select value={fBody} onValueChange={setFBody}>
              <SelectTrigger style={{ minWidth: 150 }}><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All exams</SelectItem>
                {PQ_BODIES.map((b) => <SelectItem key={b.key} value={b.key}>{b.label}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={fStatus} onValueChange={setFStatus}>
              <SelectTrigger style={{ minWidth: 130 }}><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Any status</SelectItem>
                <SelectItem value="published">Published</SelectItem>
                <SelectItem value="draft">Draft</SelectItem>
              </SelectContent>
            </Select>
            <Input value={fText} onChange={(e) => setFText(e.target.value)} placeholder="Search the question or topic" aria-label="Search questions" style={{ maxWidth: 260 }} />
          </div>
          {!bank.data ? (
            <Skeleton style={{ height: 120 }} />
          ) : bank.data.items.length === 0 ? (
            <p className={styles.muted}>No questions match. {bank.data.total === 0 ? "The bank is empty: add some above." : ""}</p>
          ) : (
            <ul className={styles.list}>
              {bank.data.items.map((it) => (
                <li key={it.id} className={styles.item}>
                  <div>
                    <div className={styles.row}>
                      <Badge variant="secondary">{bodyLabel(it.body)}</Badge>
                      <Badge variant="outline">{it.subject}{it.year ? ` · ${it.year}` : ""}</Badge>
                      {it.status === "draft" && <Badge variant="warning">Draft</Badge>}
                    </div>
                    <div>{it.question.length > 140 ? `${it.question.slice(0, 140)}…` : it.question}</div>
                  </div>
                  <div className={styles.row}>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setEditId(it.id);
                        setBody(it.body);
                        setSubject(it.subject);
                        setYear(it.year ? String(it.year) : "");
                        setTopic(it.topic);
                        setSchool(it.school);
                        setStatus(it.status);
                        setOne({ question: it.question, options: [...it.options, "", "", "", ""].slice(0, Math.max(4, it.options.length)), correct: it.correctIndex, explanation: it.explanation });
                        window.scrollTo({ top: 0, behavior: "smooth" });
                      }}
                    >
                      Edit
                    </Button>
                    <Button size="sm" variant="ghost" aria-label="Delete question" disabled={del.isPending} onClick={() => window.confirm("Delete this question?") && del.mutate({ ids: [it.id] })}><Trash2 size={14} /></Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
          {bank.data && <p className={styles.muted}>Showing the latest {bank.data.items.length} of {bank.data.total} in the bank.</p>}
        </div>
      </Panel>
    </div>
  );
};
