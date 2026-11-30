import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { BackLink } from "./BackLink";
import { Copy, KeyRound, MessageCircle, Search } from "lucide-react";
import { toast } from "sonner";
import { postUserResetLink } from "../endpoints/admin/user_reset_link_POST.schema";
import { Badge } from "./Badge";
import { Button } from "./Button";
import { Input } from "./Input";
import { Panel } from "./Panel";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./Select";
import { Skeleton } from "./Skeleton";
import { UserAvatar } from "./UserAvatar";
import { AccountControls, AccountStateBadge } from "./AccountControls";
import { useDebounce } from "../helpers/useDebounce";
import { formatNaira } from "../helpers/formatNaira";
import { getAdminUsers } from "../endpoints/admin/users_GET.schema";
import { getAdminUser } from "../endpoints/admin/user_GET.schema";
import styles from "./AdminUsers.module.css";

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString([], { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }) : "-");
const kindLabel = (k: string) => k.replace(/_/g, " ");

const roleTags = (u: { role: string; accountType: string; isTutor: boolean; isAgent: boolean; state?: "active" | "suspended" | "removed"; suspendedUntil?: string | null }) => (
  <span className={styles.tags}>
    {u.role === "admin" ? <Badge variant="destructive">Admin</Badge> : <Badge variant="outline">{u.accountType === "employer" ? "Employer account" : "Member"}</Badge>}
    {u.isTutor && <Badge variant="success">Tutor</Badge>}
    {u.isAgent && <Badge variant="secondary">Support rep</Badge>}
    {u.state && u.state !== "active" && <AccountStateBadge state={u.state} until={u.suspendedUntil} />}
  </span>
);

const Detail = ({ id, onBack }: { id: number; onBack: () => void }) => {
  const q = useQuery({ queryKey: ["admin", "user", id], queryFn: () => getAdminUser(id) });
  const makeLink = useMutation({ mutationFn: postUserResetLink, onError: (e: Error) => toast.error(e.message) });
  if (!q.data) {
    return q.error ? (
      <Panel><p className={styles.muted}>{(q.error as Error).message}</p><Button variant="outline" onClick={onBack}>Back</Button></Panel>
    ) : (
      <Skeleton style={{ height: 240 }} />
    );
  }
  const u = q.data;
  const kv = (label: string, value: string | number) => (
    <div className={styles.kv}><span>{label}</span><b>{value}</b></div>
  );
  return (
    <div className={styles.wrap}>
      <BackLink onClick={onBack} tone="gold">All members</BackLink>
      <Panel>
        <div className={styles.head}>
          <UserAvatar name={u.name} url={u.avatarUrl} className={styles.bigAvatar} />
          <div className={styles.main}>
            <span className={styles.name}>{u.name}</span>
            <span className={styles.muted}>{u.email}</span>
            {roleTags({ role: u.role, accountType: u.accountType, isTutor: u.flags.isTutor, isAgent: u.flags.isAgent })}
            {u.status.state !== "active" && <AccountStateBadge state={u.status.state} until={u.status.suspendedUntil} />}
          </div>
        </div>
        <div className={styles.grid}>
          {kv("Joined", when(u.joinedAt))}
          {kv("Last active", when(u.lastSeenAt))}
          {kv("Username", u.profile.username ?? "-")}
          {kv("State", u.profile.state ?? "-")}
          {kv("Phone", u.profile.phone ?? "-")}
          {kv("Occupation", u.profile.occupation ?? "-")}
        </div>
        {u.profile.bio && <p className={styles.muted}>{u.profile.bio}</p>}
        {u.flags.tutorStatus && !u.flags.isTutor && <p className={styles.muted}>Tutor application: {u.flags.tutorStatus}</p>}
      </Panel>

      {u.role !== "admin" && (
        <Panel title="Suspend or remove this account">
          <AccountControls userId={u.id} name={u.name} email={u.email} status={u.status} onChanged={() => q.refetch()} />
        </Panel>
      )}

      {u.role !== "admin" && u.status.state !== "removed" && (
        <Panel title="Help with a forgotten password">
          <p className={styles.muted}>
            If this member isn't getting the reset email, make a one-time link and send it to them yourself (for example on WhatsApp). The link works once and expires in 24 hours. You never see their password.
          </p>
          {!makeLink.data ? (
            <div>
              <Button size="sm" variant="outline" disabled={makeLink.isPending} onClick={() => makeLink.mutate({ userId: u.id })}>
                <KeyRound size={14} /> Make a reset link
              </Button>
            </div>
          ) : (
            <>
              <div className={styles.kv}>
                <span>Link for {makeLink.data.name} (valid {makeLink.data.expiresInHours} hours, works once)</span>
                <b>{makeLink.data.link}</b>
              </div>
              <div className={styles.bar}>
                <Button
                  size="sm"
                  onClick={() => navigator.clipboard?.writeText(makeLink.data!.link).then(() => toast.success("Link copied"), () => toast.error("Couldn't copy"))}
                >
                  <Copy size={14} /> Copy link
                </Button>
                <Button size="sm" variant="outline" asChild>
                  <a
                    href={`https://wa.me/?text=${encodeURIComponent(`Hello ${makeLink.data.name}, use this link to choose a new Klassroot password (it works once, for 24 hours): ${makeLink.data.link}`)}`}
                    target="_blank"
                    rel="noreferrer noopener"
                  >
                    <MessageCircle size={14} /> Send on WhatsApp
                  </a>
                </Button>
                <Button size="sm" variant="ghost" onClick={() => makeLink.reset()}>Done</Button>
              </div>
            </>
          )}
        </Panel>
      )}

      <Panel title="Money">
        <div className={styles.grid}>
          {kv("Balance", formatNaira(u.money.balanceKobo))}
          {kv("Withdrawable", formatNaira(u.money.withdrawableKobo))}
          {kv("Deposited in total", formatNaira(u.money.depositedKobo))}
          {kv("Earned in total", formatNaira(u.money.earnedKobo))}
          {kv("Withdrawn in total", formatNaira(u.money.withdrawnKobo))}
          {kv("Withdrawals waiting", formatNaira(u.money.pendingWithdrawalKobo))}
        </div>
      </Panel>

      <Panel title="Activity">
        <div className={styles.grid}>
          {kv("Classes joined", u.activity.classesJoined)}
          {kv("Classes taught", u.activity.classesTaught)}
          {kv("Courses enrolled", u.activity.coursesEnrolled)}
          {kv("Courses created", u.activity.coursesCreated)}
          {kv("Certificates", u.activity.certificates)}
          {kv("Quiz entries", u.activity.quizEntries)}
          {kv("Complaints sent", u.activity.complaints)}
          {kv("Friends invited", u.activity.referrals)}
        </div>
      </Panel>

      <Panel title="Latest transactions">
        {u.recent.length === 0 ? (
          <p className={styles.muted}>No transactions yet.</p>
        ) : (
          u.recent.map((t) => (
            <div key={t.id} className={styles.tx}>
              <span>
                <b>{kindLabel(t.kind)}</b>
                <span className={styles.muted}> · {when(t.createdAt)}{t.note ? ` · ${t.note}` : ""}</span>
              </span>
              <span className={t.amountKobo >= 0 ? styles.pos : styles.neg}>{t.amountKobo >= 0 ? "+" : "−"}{formatNaira(Math.abs(t.amountKobo))}</span>
            </div>
          ))
        )}
      </Panel>
    </div>
  );
};

// Admin: every member of the app, with search, filters and a detail page for each. Read only.
export const AdminUsers = () => {
  const [text, setText] = useState("");
  const q = useDebounce(text, 350);
  const [filter, setFilter] = useState<"all" | "worker" | "employer" | "admin" | "tutor" | "agent">("all");
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState<number | null>(null);
  const list = useQuery({ queryKey: ["admin", "users", q, filter, page], queryFn: () => getAdminUsers({ q, filter, page }) });

  if (openId !== null) return <Detail id={openId} onBack={() => setOpenId(null)} />;
  const d = list.data;
  const pages = d ? Math.max(1, Math.ceil(d.total / d.pageSize)) : 1;

  return (
    <div className={styles.wrap}>
      {d && (
        <div className={styles.stats}>
          <div className={styles.stat}><b>{d.counts.all}</b><span>All members</span></div>
          <div className={styles.stat}><b>{d.counts.worker}</b><span>Members</span></div>
          <div className={styles.stat}><b>{d.counts.employer}</b><span>Employer accounts</span></div>
          <div className={styles.stat}><b>{d.counts.tutor}</b><span>Tutors</span></div>
          <div className={styles.stat}><b>{d.counts.agent}</b><span>Support reps</span></div>
          <div className={styles.stat}><b>{d.counts.admin}</b><span>Admins</span></div>
        </div>
      )}
      <div className={styles.bar}>
        <div className={styles.grow}>
          <Input
            placeholder="Search by name or email"
            value={text}
            onChange={(e) => { setText(e.target.value); setPage(1); }}
            aria-label="Search members"
          />
        </div>
        <Select value={filter} onValueChange={(v) => { setFilter(v as typeof filter); setPage(1); }}>
          <SelectTrigger style={{ minWidth: 160 }}><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Everyone</SelectItem>
            <SelectItem value="worker">Members</SelectItem>
            <SelectItem value="employer">Employer accounts</SelectItem>
            <SelectItem value="tutor">Tutors</SelectItem>
            <SelectItem value="agent">Support reps</SelectItem>
            <SelectItem value="admin">Admins</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {!d ? (
        <Skeleton style={{ height: 200 }} />
      ) : d.items.length === 0 ? (
        <p className={styles.muted}><Search size={14} /> No members match.</p>
      ) : (
        <ul className={styles.list}>
          {d.items.map((u) => (
            <li key={u.id}>
              <button className={styles.row} onClick={() => setOpenId(u.id)}>
                <UserAvatar name={u.name} url={u.avatarUrl} className={styles.avatar} />
                <span className={styles.main}>
                  <span className={styles.name}>{u.name}</span>
                  <span className={styles.muted}>{u.email} · joined {u.joinedAt ? new Date(u.joinedAt).toLocaleDateString() : "-"}</span>
                  {roleTags(u)}
                </span>
                <span className={styles.side}>
                  <span className={styles.money}>{formatNaira(u.balanceKobo)}</span>
                  <span className={styles.muted}>balance</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {d && pages > 1 && (
        <div className={styles.pager}>
          <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button>
          <span className={styles.muted}>Page {page} of {pages} · {d.total} found</span>
          <Button size="sm" variant="outline" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</Button>
        </div>
      )}
    </div>
  );
};