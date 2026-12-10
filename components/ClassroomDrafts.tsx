import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bold, FileUp, Heading, List, ListOrdered, Pencil, Plus, Send, Trash2, Underline } from "lucide-react";
import { toast } from "sonner";
import { Button } from "./Button";
import { Input } from "./Input";
import { Textarea } from "./Textarea";
import { DRAFT_KINDS, DRAFT_LABEL, IMPORT_EXTENSIONS, MAX_DRAFT_CHARS, MAX_DRAFT_TITLE, appendDraftText, htmlToDraftText, type DraftKind } from "../helpers/draftRules";
import { readImportedFile } from "../helpers/draftImport";
import { prefixLines, wrapSelection, type Edit } from "../helpers/lessonFormat";
import { getClassDrafts, type DraftItem } from "../endpoints/class/draft_list_GET.schema";
import { saveClassDraft } from "../endpoints/class/draft_save_POST.schema";
import { deleteClassDraft } from "../endpoints/class/draft_delete_POST.schema";
import { publishClassDraft } from "../endpoints/class/draft_publish_POST.schema";
import styles from "./Classroom.module.css";
import draftStyles from "./ClassroomDrafts.module.css";

const AUTOSAVE_MS = 2000;

// A verified tutor's private drafts for one classroom: write, paste or import text, autosave, then post it to the class.
// The server checks the tutor again on every call; if it says no, this panel stays out of the way.
export function ClassroomDrafts({ classId, onClose }: { classId: number; onClose: () => void }) {
  const qc = useQueryClient();
  const list = useQuery({ queryKey: ["classroom", "drafts", classId], queryFn: () => getClassDrafts(classId), retry: false });
  const [editing, setEditing] = useState<DraftItem | null>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: ["classroom", "drafts", classId] });
  const remove = useMutation({ mutationFn: deleteClassDraft, onSuccess: () => { toast.success("Draft deleted"); refresh(); }, onError: (e: Error) => toast.error(e.message) });

  if (list.isError) return <section className={styles.card}><div className={styles.row}><p className={styles.muted} style={{ flex: 1 }}>{list.error.message}</p><Button size="sm" variant="outline" onClick={onClose}>Close</Button></div></section>;
  if (editing) return <DraftEditor classId={classId} start={editing} onDone={() => { setEditing(null); refresh(); }} />;
  const drafts = list.data?.drafts ?? [];
  return (
    <section className={styles.card} aria-label="Saved drafts">
      <div className={styles.row}>
        <h2 style={{ margin: 0, flex: 1 }}>Saved drafts</h2>
        <Button size="sm" onClick={() => setEditing({ id: 0, title: "", kind: "lesson", content: "", status: "draft", createdAt: "", updatedAt: "" })}><Plus size={14} /> New draft</Button>
        <Button size="sm" variant="outline" onClick={onClose}>Close</Button>
      </div>
      <p className={styles.muted}>Only you can see your drafts. They are saved as you type and don't reach students until you post them.</p>
      {list.isLoading ? <p className={styles.muted}>Loading…</p> : drafts.length === 0 ? <p className={styles.muted}>No drafts yet.</p> : (
        <div className={draftStyles.list}>
          {drafts.map((d) => (
            <div key={d.id} className={draftStyles.item}>
              <div className={draftStyles.itemMain}>
                <span className={draftStyles.itemTitle}>{d.title || "Untitled draft"}</span>
                <span className={styles.muted}>{DRAFT_LABEL[d.kind]} · edited {new Date(d.updatedAt).toLocaleString()}</span>
              </div>
              <Button size="sm" variant="outline" onClick={() => setEditing(d)}><Pencil size={14} /> Edit</Button>
              <Button size="sm" variant="outline" disabled={remove.isPending} onClick={() => { if (window.confirm("Delete this draft?")) remove.mutate(d.id); }}><Trash2 size={14} /> Delete</Button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function DraftEditor({ classId, start, onDone }: { classId: number; start: DraftItem; onDone: () => void }) {
  const qc = useQueryClient();
  const [draftId, setDraftId] = useState(start.id);
  const [title, setTitle] = useState(start.title);
  const [kind, setKind] = useState<DraftKind>(start.kind);
  const [content, setContent] = useState(start.content);
  const [dirty, setDirty] = useState(false);
  const [status, setStatus] = useState("");
  const area = useRef<HTMLTextAreaElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const saving = useRef(false);
  const revision = useRef(0);

  const save = useMutation({
    mutationFn: saveClassDraft,
    onSuccess: (d) => { setDraftId(d.id); },
    onError: (e: Error) => { setStatus("Not saved"); toast.error(e.message); },
  });
  const publish = useMutation({
    mutationFn: publishClassDraft,
    onSuccess: () => { toast.success("Posted to the classroom. Students have been notified."); qc.invalidateQueries({ queryKey: ["classroom"] }); onDone(); },
    onError: (e: Error) => toast.error(e.message),
  });

  const saveNow = async () => {
    if (saving.current) return null;
    saving.current = true;
    const savedRevision = revision.current;
    try {
      const d = await save.mutateAsync({ classId, ...(draftId ? { draftId } : {}), title, kind, content });
      if (revision.current !== savedRevision) {
        setStatus("Unsaved changes");
        return null;
      }
      setDirty(false);
      setStatus("Saved");
      return d;
    } catch {
      return null;
    } finally {
      saving.current = false;
    }
  };
  const change = (fn: () => void) => { revision.current++; fn(); setDirty(true); setStatus(""); };

  // autosave a moment after the tutor stops typing (a brand-new empty draft isn't saved until something is written)
  useEffect(() => {
    if (!dirty || save.isPending || (!draftId && !title.trim() && !content.trim())) return;
    const t = setTimeout(() => { void saveNow(); }, AUTOSAVE_MS);
    return () => clearTimeout(t);
  }, [dirty, title, kind, content, draftId, save.isPending]);

  const apply = (e: Edit) => {
    change(() => setContent(e.text));
    requestAnimationFrame(() => { area.current?.focus(); area.current?.setSelectionRange(e.selStart, e.selEnd); });
  };
  const sel = () => [area.current?.selectionStart ?? content.length, area.current?.selectionEnd ?? content.length] as const;
  const insert = (text: string) => {
    const [s, e] = sel();
    const next = appendOrInsert(content, s, e, text);
    change(() => setContent(next.text));
    if (next.truncated) toast.error("That's more than a draft can hold, so the end was left out.");
  };

  // pasted formatted text keeps its headings, bullets and bold; everything else (scripts, styles, links) is dropped
  const onPaste = (ev: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const html = ev.clipboardData.getData("text/html");
    if (!html) return;
    ev.preventDefault();
    insert(htmlToDraftText(html));
  };

  const onFile = async (ev: React.ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    ev.target.value = "";
    if (!file) return;
    try {
      const text = await readImportedFile(file);
      const joined = appendDraftText(content, text);
      change(() => { setContent(joined.text); if (!title.trim()) setTitle(file.name.replace(/\.[^.]+$/, "").slice(0, MAX_DRAFT_TITLE)); });
      toast.success(joined.truncated ? "Imported, but the end was left out because it is too long." : `Imported "${file.name}". You can edit it now.`);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const post = async () => {
    const d = await saveNow();
    if (d) publish.mutate(d.id);
  };

  return (
    <section className={styles.card} aria-label="Edit draft">
      <div className={styles.row}>
        <h2 style={{ margin: 0, flex: 1 }}>{draftId ? "Edit draft" : "New draft"}</h2>
        <span className={draftStyles.count}>{save.isPending ? "Saving…" : status}</span>
      </div>
      <Input placeholder="Title, e.g. Quadratic equations" value={title} maxLength={MAX_DRAFT_TITLE} onChange={(e) => change(() => setTitle(e.target.value))} />
      <div className={styles.row}>
        <select className={draftStyles.select} aria-label="Content type" value={kind} onChange={(e) => change(() => setKind(e.target.value as DraftKind))}>
          {DRAFT_KINDS.map((k) => <option key={k} value={k}>{DRAFT_LABEL[k]}</option>)}
        </select>
        <Button size="sm" variant="outline" aria-label="Heading" onClick={() => apply(prefixLines(content, ...sel(), "heading"))}><Heading size={14} /></Button>
        <Button size="sm" variant="outline" aria-label="Bold" onClick={() => apply(wrapSelection(content, ...sel(), "**"))}><Bold size={14} /></Button>
        <Button size="sm" variant="outline" aria-label="Underline" onClick={() => apply(wrapSelection(content, ...sel(), "__"))}><Underline size={14} /></Button>
        <Button size="sm" variant="outline" aria-label="Bullet list" onClick={() => apply(prefixLines(content, ...sel(), "ul"))}><List size={14} /></Button>
        <Button size="sm" variant="outline" aria-label="Numbered list" onClick={() => apply(prefixLines(content, ...sel(), "ol"))}><ListOrdered size={14} /></Button>
        <Button size="sm" variant="outline" onClick={() => fileInput.current?.click()}><FileUp size={14} /> Import document</Button>
        <input ref={fileInput} className={draftStyles.hidden} type="file" accept={IMPORT_EXTENSIONS.map((e) => "." + e).join(",")} onChange={onFile} />
      </div>
      <Textarea ref={area} rows={14} value={content} maxLength={MAX_DRAFT_CHARS} placeholder="Write here, paste text, or import a .txt, .md, .docx or .pdf file." onPaste={onPaste} onChange={(e) => change(() => setContent(e.target.value))} />
      <span className={draftStyles.count}>{content.length} / {MAX_DRAFT_CHARS} characters</span>
      <div className={styles.row}>
        <Button disabled={save.isPending || publish.isPending || (!title.trim() && !content.trim())} onClick={async () => { if (await saveNow()) onDone(); }}>Save and close</Button>
        <Button variant="outline" disabled={publish.isPending || save.isPending || !title.trim() || !content.trim()} onClick={post}><Send size={14} /> {publish.isPending ? "Posting…" : `Post as ${DRAFT_LABEL[kind].toLowerCase()}`}</Button>
        <Button variant="outline" onClick={onDone}>Close</Button>
      </div>
    </section>
  );
}

function appendOrInsert(current: string, start: number, end: number, text: string) {
  const next = current.slice(0, start) + text + current.slice(end);
  return next.length > MAX_DRAFT_CHARS ? { text: next.slice(0, MAX_DRAFT_CHARS), truncated: true } : { text: next, truncated: false };
}
