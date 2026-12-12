import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Copy, Download, Mail, MonitorPlay, Pencil, Plus, Share2, UserPlus } from "lucide-react";
import { Badge } from "./Badge";
import { Button } from "./Button";
import { ClassroomBoard } from "./ClassroomBoard";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "./Dialog";
import { Input } from "./Input";
import { Panel } from "./Panel";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./Select";
import { Skeleton } from "./Skeleton";
import { Switch } from "./Switch";
import { HolidayShare } from "./HolidayShare";
import { Textarea } from "./Textarea";
import { getAdminHoliday, type AdminHolidayProgram } from "../endpoints/admin/holiday_GET.schema";
import { postAdminHolidayProgramSave } from "../endpoints/admin/holiday_program_save_POST.schema";
import { postAdminHolidayRemind } from "../endpoints/admin/holiday_remind_POST.schema";
import { postAdminHolidayAdd } from "../endpoints/admin/holiday_add_POST.schema";
import { formatNaira } from "../helpers/formatNaira";
import { positiveId, usePageQuery } from "../helpers/usePageQuery";
import styles from "./AdminHoliday.module.css";

const KEY = ["admin", "holiday"];
const PUBLIC_LINK = "https://www.klassroot.com/holiday";
const isoDay = (d: Date) => new Date(d).toISOString().slice(0, 10);
const fmtDay = (d: Date) => new Date(d).toLocaleDateString("en-NG", { timeZone: "UTC", day: "numeric", month: "short" });

const programInput = (p: AdminHolidayProgram) => ({
  id: p.id,
  title: p.title,
  description: p.description,
  ageMin: p.ageMin,
  ageMax: p.ageMax,
  mode: p.mode,
  venue: p.venue,
  startDate: isoDay(p.startDate),
  endDate: isoDay(p.endDate),
  schedule: p.schedule,
  priceKobo: p.priceKobo,
  seats: p.seats,
  whatsappLink: p.whatsappLink ?? "",
  classLink: p.classLink ?? "",
  active: p.active,
});

// Admin tab: holiday classes for children. Only the Klassroot admin posts programmes and sets their prices.
export const AdminHoliday = () => {
  const qc = useQueryClient();
  const { data, isFetching, error } = useQuery({ queryKey: KEY, queryFn: getAdminHoliday, placeholderData: (p) => p });
  const [editing, setEditing] = useState<AdminHolidayProgram | "new" | null>(null);
  const [reminding, setReminding] = useState<AdminHolidayProgram | null>(null);
  const [adding, setAdding] = useState<AdminHolidayProgram | null>(null);
  const [filter, setFilter] = useState("all");
  const [showUnpaid, setShowUnpaid] = useState(false);
  const { params, update } = usePageQuery();
  const board = positiveId(params.get("class"));
  const setBoard = (id: number | null) => update({ class: id, lesson: null });

  // opens the programme's class channel, creating it first if this programme doesn't have one yet
  const openChannel = useMutation({
    mutationFn: async (p: AdminHolidayProgram) => p.classroomId ?? (await postAdminHolidayProgramSave(programInput(p))).classroomId,
    onSuccess: (classroomId) => {
      qc.invalidateQueries({ queryKey: KEY });
      setBoard(classroomId);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const toggle = useMutation({
    mutationFn: (p: AdminHolidayProgram) => postAdminHolidayProgramSave({ ...programInput(p), active: !p.active }),
    onSuccess: (_r, p) => {
      toast.success(p.active ? "Sign-up closed for this programme" : "Sign-up opened");
      qc.invalidateQueries({ queryKey: KEY });
      qc.invalidateQueries({ queryKey: ["holiday"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const regs = useMemo(
    () => (data?.registrations ?? []).filter((r) => (filter === "all" || String(r.programId) === filter) && (showUnpaid || r.status === "paid")),
    [data, filter, showUnpaid]
  );
  const programName = (id: number) => data?.programs.find((p) => p.id === id)?.title ?? "";

  const copyPhones = () => {
    const phones = [...new Set(regs.filter((r) => r.status === "paid").map((r) => r.parentPhone))];
    navigator.clipboard?.writeText(phones.join("\n"));
    toast.success(`${phones.length} phone number${phones.length === 1 ? "" : "s"} copied`);
  };
  const downloadCsv = () => {
    const q = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows = [
      ["Programme", "Child", "Age", "Parent", "Phone", "Email", "Amount (NGN)", "Status", "Paid on", "Reference", "Notes"],
      ...regs.map((r) => [
        programName(r.programId), r.childName, r.childAge, r.parentName, r.parentPhone,
        r.parentEmail.endsWith("@cash.local") ? "" : r.parentEmail, r.amountKobo / 100, r.status,
        r.paidAt ? new Date(r.paidAt).toLocaleString("en-NG") : "", r.reference, r.notes ?? "",
      ]),
    ];
    const blob = new Blob([rows.map((r) => r.map(q).join(",")).join("\n")], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "holiday-registrations.csv";
    a.click();
    URL.revokeObjectURL(a.href);
  };
  const shareText = encodeURIComponent(
    `Holiday tech classes for kids this December!\nComputer basics, coding and design. Small groups, certificates at the end.\nSee the classes and register: ${PUBLIC_LINK}`
  );

  if (board !== null) return <ClassroomBoard classId={board} onBack={() => setBoard(null)} />;
  if (error && !data) return <p className={styles.muted}>{(error as Error).message}</p>;
  if (!data) return <Skeleton style={{ height: 320 }} />;

  const totalChildren = data.programs.reduce((s, p) => s + p.paidCount, 0);
  const totalKobo = data.programs.reduce((s, p) => s + p.paidKobo, 0);

  return (
    <div className={styles.stack}>
      <div className={styles.summary}>
        <div className={styles.stat}><span>Children registered</span><b>{totalChildren}</b></div>
        <div className={styles.stat}><span>Collected</span><b className={styles.gold}>{formatNaira(totalKobo)}</b></div>
        <div className={styles.share}>
          <span className={styles.muted}>Parents sign up at</span>
          <code>{PUBLIC_LINK}</code>
          <div className={styles.actions}>
            <Button size="sm" variant="outline" onClick={() => { navigator.clipboard?.writeText(PUBLIC_LINK); toast.success("Link copied"); }}>
              <Copy size={14} /> Copy link
            </Button>
            <Button size="sm" asChild>
              <a href={`https://wa.me/?text=${shareText}`} target="_blank" rel="noopener noreferrer"><Share2 size={14} /> Share on WhatsApp</a>
            </Button>
          </div>
        </div>
      </div>

      <Panel
        title="Programmes"
        description="Only you (the Klassroot admin) post holiday programmes and set their prices. Each programme has a class channel: post the timetable, notes and homework there, and set the Google Meet or Zoom link with Edit. Parents join it after paying. Switch a programme off to stop new sign-ups."
      >
        <div className={styles.head}>
          <Button size="sm" onClick={() => setEditing("new")}><Plus size={14} /> New programme</Button>
          {isFetching && <span className={styles.muted}>Updating…</span>}
        </div>
        {data.programs.length === 0 && <p className={styles.muted}>No programmes yet. Tap New programme to post one.</p>}
        <ul className={styles.programs}>
          {data.programs.map((p) => (
            <li key={p.id} className={styles.program}>
              <div className={styles.programTop}>
                <div className={styles.programText}>
                  <div className={styles.strong}>{p.title}</div>
                  <div className={styles.muted}>
                    Ages {p.ageMin}–{p.ageMax}, {p.mode === "online" ? "live online" : p.venue}, {fmtDay(p.startDate)} to {fmtDay(p.endDate)}, {p.schedule}
                  </div>
                </div>
                <label className={styles.switchLabel}>
                  <Switch checked={p.active} disabled={toggle.isPending} onCheckedChange={() => toggle.mutate(p)} aria-label="Open for sign-up" />
                  {p.active ? "Open" : "Closed"}
                </label>
              </div>
              <div className={styles.programStats}>
                <Badge variant={p.paidCount >= p.seats ? "warning" : "secondary"}>{p.paidCount} of {p.seats} places paid</Badge>
                <Badge variant="outline">{formatNaira(p.priceKobo)} each</Badge>
                <Badge variant="success">{formatNaira(p.paidKobo)} collected</Badge>
                <Badge variant="secondary">{p.joinedCount} of {p.paidCount} {p.paidCount === 1 ? "family" : "families"} in the class channel</Badge>
                {!p.classLink && <Badge variant="warning">No live class link yet</Badge>}
              </div>
              <div className={styles.actions}>
                <Button size="sm" disabled={openChannel.isPending} onClick={() => openChannel.mutate(p)}><MonitorPlay size={14} /> Open class channel</Button>
                <Button size="sm" variant="outline" onClick={() => setEditing(p)}><Pencil size={14} /> Edit price and details</Button>
                <Button size="sm" variant="outline" onClick={() => setAdding(p)}><UserPlus size={14} /> Add transfer sign-up</Button>
                <Button size="sm" variant="outline" disabled={p.paidCount === 0} onClick={() => setReminding(p)}><Mail size={14} /> Email parents</Button>
              </div>
              <HolidayShare title={p.title} />
            </li>
          ))}
        </ul>
      </Panel>

      <Panel title="Sign-ups">
        <div className={styles.filters}>
          <Select value={filter} onValueChange={setFilter}>
            <SelectTrigger className={styles.select}><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All programmes</SelectItem>
              {data.programs.map((p) => <SelectItem key={p.id} value={String(p.id)}>{p.title}</SelectItem>)}
            </SelectContent>
          </Select>
          <label className={styles.switchLabel}><Switch checked={showUnpaid} onCheckedChange={setShowUnpaid} /> Show unfinished payments</label>
          <div className={styles.actions}>
            <Button size="sm" variant="outline" onClick={copyPhones} disabled={regs.length === 0}><Copy size={14} /> Copy phone numbers</Button>
            <Button size="sm" variant="outline" onClick={downloadCsv} disabled={regs.length === 0}><Download size={14} /> Download list</Button>
          </div>
        </div>
        {regs.length === 0 ? (
          <p className={styles.muted}>No sign-ups yet. Share the link with parents to get started.</p>
        ) : (
          <ul className={styles.regs}>
            {regs.map((r) => (
              <li key={r.id} className={styles.reg}>
                <div className={styles.regMain}>
                  <div className={styles.strong}>{r.childName}, {r.childAge}</div>
                  <div className={styles.muted}>{programName(r.programId)}</div>
                  <div className={styles.muted}>
                    {r.parentName} · <a href={`tel:${r.parentPhone}`}>{r.parentPhone}</a>
                    {!r.parentEmail.endsWith("@cash.local") && <> · {r.parentEmail}</>}
                  </div>
                  {r.notes && <div className={styles.note}>{r.notes}</div>}
                </div>
                <div className={styles.regSide}>
                  {r.status === "paid" ? <Badge variant="success">Paid {formatNaira(r.amountKobo)}</Badge> : <Badge variant="outline">Not paid</Badge>}
                  <span className={styles.muted}>{new Date(r.paidAt ?? r.createdAt).toLocaleDateString("en-NG", { day: "numeric", month: "short" })}</span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <ProgramDialog program={editing} onClose={() => setEditing(null)} />
      <RemindDialog program={reminding} onClose={() => setReminding(null)} />
      <AddDialog program={adding} onClose={() => setAdding(null)} />
    </div>
  );
};

type ProgramForm = {
  title: string; description: string; ageMin: string; ageMax: string; mode: "in_person" | "online"; venue: string;
  startDate: string; endDate: string; schedule: string; price: string; seats: string; whatsappLink: string; classLink: string; active: boolean;
};
const BLANK_PROGRAM: ProgramForm = { title: "", description: "", ageMin: "7", ageMax: "12", mode: "online", venue: "", startDate: "", endDate: "", schedule: "", price: "", seats: "20", whatsappLink: "", classLink: "", active: true };

function ProgramDialog({ program, onClose }: { program: AdminHolidayProgram | "new" | null; onClose: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState<ProgramForm>(BLANK_PROGRAM);
  const [lastKey, setLastKey] = useState<string | null>(null);
  const key = program === "new" ? "new" : program ? String(program.id) : null;
  if (key !== lastKey) {
    setLastKey(key);
    if (program && program !== "new") {
      const i = programInput(program);
      setF({ ...i, ageMin: String(i.ageMin), ageMax: String(i.ageMax), price: String(i.priceKobo / 100), seats: String(i.seats) });
    } else setF(BLANK_PROGRAM);
  }
  const set = (k: keyof ProgramForm) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });

  const save = useMutation({
    mutationFn: postAdminHolidayProgramSave,
    onSuccess: () => {
      toast.success("Programme saved");
      qc.invalidateQueries({ queryKey: KEY });
      qc.invalidateQueries({ queryKey: ["holiday"] });
      onClose();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      save.mutate({
        id: program && program !== "new" ? program.id : undefined,
        title: f.title, description: f.description, ageMin: Number(f.ageMin), ageMax: Number(f.ageMax), mode: f.mode,
        venue: f.mode === "online" ? "Live online class on Klassroot" : f.venue, startDate: f.startDate, endDate: f.endDate, schedule: f.schedule,
        priceKobo: Math.round(Number(f.price) * 100), seats: Number(f.seats), whatsappLink: f.whatsappLink, classLink: f.classLink, active: f.active,
      });
    } catch (err) {
      const issues = (err as { errors?: { message: string }[] }).errors;
      toast.error(issues?.map((x) => x.message).join(", ") || (err as Error).message);
    }
  };

  return (
    <Dialog open={!!program} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className={styles.dialog}>
        <DialogHeader><DialogTitle>{program === "new" ? "New holiday programme" : "Edit programme"}</DialogTitle></DialogHeader>
        <form className={styles.form} onSubmit={submit}>
          <label className={styles.field}><span>Title</span><Input required value={f.title} onChange={set("title")} /></label>
          <label className={styles.field}><span>What children will learn</span><Textarea rows={3} value={f.description} onChange={set("description")} /></label>
          <div className={styles.row}>
            <label className={styles.field}><span>Youngest age</span><Input type="number" min={3} max={19} value={f.ageMin} onChange={set("ageMin")} /></label>
            <label className={styles.field}><span>Oldest age</span><Input type="number" min={3} max={19} value={f.ageMax} onChange={set("ageMax")} /></label>
          </div>
          <div className={styles.field}>
            <span>Where</span>
            <Select value={f.mode} onValueChange={(v) => setF({ ...f, mode: v as ProgramForm["mode"] })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="in_person">In person</SelectItem>
                <SelectItem value="online">Online</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {f.mode === "in_person" && <label className={styles.field}><span>Venue</span><Input value={f.venue} onChange={set("venue")} /></label>}
          <div className={styles.row}>
            <label className={styles.field}><span>Starts</span><Input required type="date" value={f.startDate} onChange={set("startDate")} /></label>
            <label className={styles.field}><span>Ends</span><Input required type="date" value={f.endDate} onChange={set("endDate")} /></label>
          </div>
          <label className={styles.field}><span>Days and times</span><Input required placeholder="Mon–Fri, 10am–12pm" value={f.schedule} onChange={set("schedule")} /></label>
          <div className={styles.row}>
            <label className={styles.field}><span>Price (₦), set by you</span><Input required type="number" min={0} value={f.price} onChange={set("price")} /></label>
            <label className={styles.field}><span>Places</span><Input required type="number" min={1} value={f.seats} onChange={set("seats")} /></label>
          </div>
          <label className={styles.field}><span>Live class link (Google Meet or Zoom, used for every lesson)</span><Input placeholder="https://meet.google.com/…" value={f.classLink} onChange={set("classLink")} /></label>
          <label className={styles.field}><span>Parents' WhatsApp group link (optional)</span><Input placeholder="https://chat.whatsapp.com/…" value={f.whatsappLink} onChange={set("whatsappLink")} /></label>
          <label className={styles.switchLabel}><Switch checked={f.active} onCheckedChange={(v) => setF({ ...f, active: v })} /> Open for sign-up</label>
          <Button type="submit" disabled={save.isPending}>{save.isPending ? "Saving…" : "Save programme"}</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function RemindDialog({ program, onClose }: { program: AdminHolidayProgram | null; onClose: () => void }) {
  const qc = useQueryClient();
  const [message, setMessage] = useState("");
  const remind = useMutation({
    mutationFn: postAdminHolidayRemind,
    onSuccess: (r) => {
      toast.success(`Reminder sent to ${r.sent} parent${r.sent === 1 ? "" : "s"}${r.failed ? `, ${r.failed} failed` : ""}`);
      qc.invalidateQueries({ queryKey: KEY });
      setMessage("");
      onClose();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <Dialog open={!!program} onOpenChange={(o) => !o && !remind.isPending && onClose()}>
      <DialogContent className={styles.dialog}>
        <DialogHeader><DialogTitle>Email parents: {program?.title}</DialogTitle></DialogHeader>
        <div className={styles.form}>
          <p className={styles.muted}>
            Parents with an email on file get a reminder with the class dates, times and a button to the class channel. Up to 40 are emailed at a time; press again for the rest. Add a message if you like.
          </p>
          <Textarea rows={4} placeholder="e.g. Classes start this Monday at 10am. Join 5 minutes early from the class channel." value={message} onChange={(e) => setMessage(e.target.value)} />
          <Button disabled={remind.isPending || !program} onClick={() => program && remind.mutate({ programId: program.id, message })}>
            {remind.isPending ? "Sending…" : "Send reminder"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

const BLANK_ADD = { childName: "", childAge: "", parentName: "", parentPhone: "", parentEmail: "", amount: "" };

function AddDialog({ program, onClose }: { program: AdminHolidayProgram | null; onClose: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState(BLANK_ADD);
  const set = (k: keyof typeof BLANK_ADD) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  const add = useMutation({
    mutationFn: postAdminHolidayAdd,
    onSuccess: () => {
      toast.success("Sign-up added");
      qc.invalidateQueries({ queryKey: KEY });
      qc.invalidateQueries({ queryKey: ["holiday"] });
      setF(BLANK_ADD);
      onClose();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!program) return;
    try {
      add.mutate({
        programId: program.id, childName: f.childName, childAge: Number(f.childAge), parentName: f.parentName, parentPhone: f.parentPhone,
        parentEmail: f.parentEmail, amountKobo: Math.round(Number(f.amount || program.priceKobo / 100) * 100),
      });
    } catch (err) {
      const issues = (err as { errors?: { message: string }[] }).errors;
      toast.error(issues?.map((x) => x.message).join(", ") || (err as Error).message);
    }
  };
  return (
    <Dialog open={!!program} onOpenChange={(o) => !o && !add.isPending && onClose()}>
      <DialogContent className={styles.dialog}>
        <DialogHeader><DialogTitle>Add a transfer sign-up: {program?.title}</DialogTitle></DialogHeader>
        <form className={styles.form} onSubmit={submit}>
          <p className={styles.muted}>For parents who paid you directly by bank transfer instead of Paystack, so every child is on one list.</p>
          <div className={styles.row}>
            <label className={styles.field}><span>Child's name</span><Input required value={f.childName} onChange={set("childName")} /></label>
            <label className={`${styles.field} ${styles.narrow}`}><span>Age</span><Input required type="number" min={3} max={19} value={f.childAge} onChange={set("childAge")} /></label>
          </div>
          <label className={styles.field}><span>Parent's name</span><Input required value={f.parentName} onChange={set("parentName")} /></label>
          <label className={styles.field}><span>Parent's phone</span><Input required type="tel" value={f.parentPhone} onChange={set("parentPhone")} /></label>
          <label className={styles.field}><span>Parent's email (optional, for reminders)</span><Input type="email" value={f.parentEmail} onChange={set("parentEmail")} /></label>
          <label className={styles.field}>
            <span>Amount paid (₦)</span>
            <Input type="number" min={0} placeholder={program ? String(program.priceKobo / 100) : ""} value={f.amount} onChange={set("amount")} />
          </label>
          <Button type="submit" disabled={add.isPending}>{add.isPending ? "Adding…" : "Add sign-up"}</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
