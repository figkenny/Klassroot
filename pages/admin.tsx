import { useState } from "react";
import { Helmet } from "react-helmet";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AppHeader } from "../components/AppHeader";
import { Badge } from "../components/Badge";
import { Button } from "../components/Button";
import { Input } from "../components/Input";
import { Panel } from "../components/Panel";
import { Skeleton } from "../components/Skeleton";
import { TabsContent } from "../components/Tabs";
import { DashboardShell, type NavItem } from "../components/DashboardShell";
import {
  Banknote,
  BookOpen,
  Download,
  Briefcase,
  EyeOff,
  FileText,
  Gift,
  GraduationCap,
  Landmark,
  LifeBuoy,
  Megaphone,
  MessageCircle,
  Settings,
  ShieldAlert,
  ScrollText,
  Smartphone,
  Sparkles,
  TrendingUp,
  Trophy,
  Undo2,
  UserPlus,
  Users,
  Wallet,
  Clapperboard,
} from "lucide-react";
import { AdminDeposits } from "../components/AdminDeposits";
import { AdminJobs } from "../components/AdminJobs";
import { AdminPrivacy } from "../components/AdminPrivacy";
import { Textarea } from "../components/Textarea";
import { ChatTabLabel } from "../components/ChatTabLabel";
import { MessagesView } from "../components/MessagesView";
import { AuditLogView } from "../components/AuditLogView";
import { AdminSupport } from "../components/AdminSupport";
import { AdminFinance } from "../components/AdminFinance";
import { AdminTutors } from "../components/AdminTutors";
import { AdminTutorReminders } from "../components/AdminTutorReminders";
import { AdminHoliday } from "../components/AdminHoliday";
import { AdminTutorRecruits } from "../components/AdminTutorRecruits";
import { AdminMemberMoney } from "../components/AdminMemberMoney";
import { AdminPayouts } from "../components/AdminPayouts";
import { AdminKp } from "../components/AdminKp";
import { AdminChatReports } from "../components/AdminChatReports";
import { AdminVouchers } from "../components/AdminVouchers";
import { AdminPastQuestions } from "../components/AdminPastQuestions";
import { AdminCourses } from "../components/AdminCourses";
import { AiAssistant } from "../components/AiAssistant";
import { AdminRefunds } from "../components/AdminRefunds";
import { AdminNews } from "../components/AdminNews";
import { AdminUsers } from "../components/AdminUsers";
import { AdminAndroidApp } from "../components/AdminAndroidApp";
import { AdminBackup } from "../components/AdminBackup";
import { AdminVideoStudio } from "../components/AdminVideoStudio";
import { AdminEarnings } from "../components/AdminEarnings";
import { AdminInviteSetting } from "../components/AdminInviteSetting";
import { AdminTutorRecruitSetting } from "../components/AdminTutorRecruitSetting";
import { postReferralSetting } from "../endpoints/admin/referral_setting_POST.schema";
import { useAdminOverview } from "../helpers/useAdminOverview";
import { postAdminDeposit } from "../endpoints/admin/deposit_POST.schema";
import { postAdminWithdrawal } from "../endpoints/admin/withdrawal_POST.schema";
import { postAdminImport } from "../endpoints/admin/import_POST.schema";
import { formatNaira } from "../helpers/formatNaira";
import { usePageQuery } from "../helpers/usePageQuery";
import styles from "./admin.module.css";

export default function AdminPage() {
  const qc = useQueryClient();
  const { data, error } = useAdminOverview();

  const [importText, setImportText] = useState("");
  const [referralReward, setReferralReward] = useState<string | null>(null);
  const { params, update } = usePageQuery();
  const tab = params.get("tab") ?? "money";
  const setTab = (value: string) => update({ tab: value || "home", class: null, lesson: null, with: null, group: null, chatView: null });

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["admin"] });
    qc.invalidateQueries({ queryKey: ["employer"] });
    qc.invalidateQueries({ queryKey: ["worker"] });
  };
  const onError = (e: Error) => toast.error(e.message);

  const reviewDeposit = useMutation({
    mutationFn: postAdminDeposit,
    onSuccess: (_r, v) => {
      toast.success(v.approve ? "Deposit confirmed and credited" : "Deposit rejected");
      refresh();
      qc.invalidateQueries({ queryKey: ["me"] });
    },
    onError,
  });

  const reviewWithdrawal = useMutation({
    mutationFn: postAdminWithdrawal,
    onSuccess: (_r, v) => {
      toast.success(v.approve ? "Marked as paid" : "Rejected and refunded");
      refresh();
    },
    onError,
  });

  const importPeople = useMutation({
    mutationFn: postAdminImport,
    onSuccess: (r) => {
      toast.success(`${r.created} invited, ${r.skipped} already registered or invited, ${r.invalid} invalid`);
      if (r.created > 0) setImportText("");
      refresh();
    },
    onError,
  });

  const copyLink = (token: string) => {
    navigator.clipboard?.writeText(`${window.location.origin}/claim/${token}`);
    toast.success("Invite link copied");
  };

  const saveReferral = useMutation({
    mutationFn: postReferralSetting,
    onSuccess: () => {
      toast.success("Referral reward saved");
      setReferralReward(null);
      refresh();
    },
    onError,
  });

  return (
    <div className={styles.page}>
      <Helmet>
        <title>Admin | Klassroot</title>
      </Helmet>
      <AppHeader />

      {error && !data ? (
        <p className={styles.muted}>{(error as Error).message}</p>
      ) : !data ? (
        <Skeleton style={{ height: 240 }} />
      ) : (
        <>
          <div className={styles.stats}>
            <div
              className={`${styles.stat} ${styles.statHero}`}
              role="button"
              tabIndex={0}
              style={{ cursor: "pointer" }}
              aria-label="See all your income"
              onClick={() => setTab("earnings")}
              onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && setTab("earnings")}
            >
              <span className={styles.statLabel}>Your earnings · tap for details</span>
              <span className={styles.statValue}>{formatNaira(data.stats.ownerFeeKobo)}</span>
            </div>
            <div className={styles.stat}>
              <span className={styles.statLabel}>Members</span>
              <span className={styles.statValue}>{data.stats.workers + data.stats.employers}</span>
            </div>
            <div
              className={styles.stat}
              role="button"
              tabIndex={0}
              style={{ cursor: "pointer" }}
              aria-label="See all deposit records"
              onClick={() => setTab("deposits")}
              onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && setTab("deposits")}
            >
              <span className={styles.statLabel}>Total deposited · tap for records</span>
              <span className={styles.statValue}>{formatNaira(data.stats.depositedKobo)}</span>
            </div>
            <div
              className={styles.stat}
              role="button"
              tabIndex={0}
              style={{ cursor: "pointer" }}
              aria-label="See all payouts"
              onClick={() => setTab("payouts")}
              onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && setTab("payouts")}
            >
              <span className={styles.statLabel}>Paid out · tap for details</span>
              <span className={styles.statValue}>{formatNaira(data.stats.paidOutKobo)}</span>
            </div>
            <div className={styles.stat}>
              <span className={styles.statLabel}>Members can withdraw now</span>
              <span className={styles.statValue}>{formatNaira(data.stats.withdrawableKobo)}</span>
            </div>
            <div
              className={`${styles.stat} ${styles.statHero}`}
              role="button"
              tabIndex={0}
              style={{ cursor: "pointer" }}
              aria-label="See your earnings and withdrawals"
              onClick={() => setTab("earnings")}
              onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && setTab("earnings")}
            >
              <span className={styles.statLabel}>You can spend now · your earnings not yet withdrawn</span>
              <span className={styles.statValue}>{formatNaira(data.stats.ownerAvailableKobo)}</span>
            </div>
          </div>

          <DashboardShell
            defaultValue="money"
            value={tab}
            onValueChange={setTab}
            items={
              [
                {
                  value: "money",
                  label: `Money${data.deposits.length + data.withdrawals.length > 0 ? ` (${data.deposits.length + data.withdrawals.length})` : ""}`,
                  icon: Landmark,
                  group: "Money",
                },
                { value: "earnings", label: "Your earnings", icon: TrendingUp, group: "Money" },
                { value: "member-money", label: "Member income and spending", icon: TrendingUp, group: "Money" },
                { value: "payouts", label: "Payouts", icon: Banknote, group: "Money" },
                { value: "chat-reports", label: "Reported chats", icon: ShieldAlert, group: "Learning" },
                { value: "kp", label: "Klassroot Points", icon: TrendingUp, group: "Money" },
                { value: "deposits", label: "Deposits", icon: Wallet, group: "Money" },
                { value: "jobs", label: "Jobs", icon: Briefcase, group: "Money" },
                { value: "refunds", label: "Refunds", icon: Undo2, group: "Money" },
                { value: "vouchers", label: "Gift vouchers", icon: Gift, group: "Money" },
                { value: "finance", label: "Finance Department", icon: Banknote, group: "Money" },
                { value: "tutors", label: "Tutors", icon: GraduationCap, group: "Learning" },
                { value: "tutor-recruits", label: "Tutor recruits", icon: GraduationCap, group: "Learning" },
                { value: "holiday", label: "Holiday coaching", icon: GraduationCap, group: "Learning" },
                { value: "courses", label: "Courses", icon: BookOpen, group: "Learning" },
                { value: "ai", label: "Tutor Assistant", icon: Sparkles, group: "Learning" },
                { value: "pq", label: "Past Questions", icon: FileText, group: "Learning" },
                { to: "/quiz", label: "Quiz Arena", icon: Trophy, group: "Learning" },
                { value: "users", label: "Users", icon: Users, group: "Community" },
                { value: "news", label: "News & updates", icon: Megaphone, group: "Community" },
                { value: "import", label: "Invite members", icon: UserPlus, group: "Community" },
                { value: "chat", label: <ChatTabLabel />, icon: MessageCircle, group: "Community" },
                { value: "support", label: "Support", icon: LifeBuoy, group: "Community" },
                { value: "privacy", label: "Private identities", icon: EyeOff, group: "Community" },
                { value: "settings", label: "Settings", icon: Settings, group: "System" },
                { value: "android", label: "Android app", icon: Smartphone, group: "System" },
                { value: "video", label: "Video studio", icon: Clapperboard, group: "Community" },
                { value: "backup", label: "Database backup", icon: Download, group: "System" },
                { value: "audit", label: "Audit log", icon: ScrollText, group: "System" },
              ] satisfies NavItem[]
            }
          >
            <TabsContent value="money">
              <div className={styles.stack}>
                <Panel title="Withdrawals to pay">
                  {data.withdrawals.length === 0 ? (
                    <p className={styles.muted}>No pending withdrawals.</p>
                  ) : (
                    <ul className={styles.rows}>
                      {data.withdrawals.map((w) => (
                        <li key={w.id} className={styles.item}>
                          <div className={styles.top}>
                            <div>
                              <div className={styles.strong}>{w.userName}</div>
                              <div className={styles.muted}>{w.userEmail}</div>
                            </div>
                            <div>
                              <Badge variant="warning">Pay {formatNaira(w.amountKobo)}</Badge>
                              {w.feeKobo > 0 && <div className={styles.muted}>requested {formatNaira(w.requestedKobo)}, less {formatNaira(w.feeKobo)} fee</div>}
                            </div>
                          </div>
                          <div className={styles.bank}>
                            {w.method === "bank" ? (
                              <>{w.bankName} · {w.accountNumber} · {w.accountName}</>
                            ) : (
                              <>
                                {w.bankName} · {w.accountNumber} · <strong>pay ${w.payoutUsd?.toFixed(2)} by hand</strong>
                              </>
                            )}
                          </div>
                          <div className={styles.actions}>
                            <Button
                              size="sm"
                              disabled={reviewWithdrawal.isPending}
                              onClick={() => reviewWithdrawal.mutate({ id: w.id, approve: true })}
                            >
                              Mark as paid
                            </Button>
                            <Button
                              size="sm"
                              variant="destructive"
                              disabled={reviewWithdrawal.isPending}
                              onClick={() => reviewWithdrawal.mutate({ id: w.id, approve: false })}
                            >
                              Reject and refund
                            </Button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </Panel>

                <Panel title="Deposits to confirm">
                  {data.deposits.length === 0 ? (
                    <p className={styles.muted}>No pending deposits.</p>
                  ) : (
                    <ul className={styles.rows}>
                      {data.deposits.map((d) => (
                        <li key={d.id} className={styles.item}>
                          <div className={styles.top}>
                            <div>
                              <div className={styles.strong}>{d.userName}</div>
                              <div className={styles.muted}>{d.userEmail} · {d.reference}</div>
                            </div>
                            <Badge variant="warning">{formatNaira(d.amountKobo)}</Badge>
                          </div>
                          <div className={styles.actions}>
                            <Button
                              size="sm"
                              disabled={reviewDeposit.isPending}
                              onClick={() => reviewDeposit.mutate({ id: d.id, approve: true })}
                            >
                              Money received, credit
                            </Button>
                            <Button
                              size="sm"
                              variant="destructive"
                              disabled={reviewDeposit.isPending}
                              onClick={() => reviewDeposit.mutate({ id: d.id, approve: false })}
                            >
                              Reject
                            </Button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </Panel>
              </div>
            </TabsContent>

            <TabsContent value="deposits">
              <AdminDeposits />
            </TabsContent>

            <TabsContent value="jobs">
              <AdminJobs />
            </TabsContent>

            <TabsContent value="earnings">
              <AdminEarnings />
            </TabsContent>

            <TabsContent value="import">
              <div className={styles.stack}>
                <Panel title="Invite members">
                  <p className={styles.muted}>
                    Paste one person per line as "Name, email" or just the email. Each person gets a personal link to
                    set their own password. Only invite people who have agreed to hear from you.
                  </p>
                  <Textarea
                    rows={6}
                    placeholder={"Ada Obi, ada@example.com\nchike@example.com"}
                    value={importText}
                    onChange={(e) => setImportText(e.target.value)}
                  />
                  <Button disabled={importPeople.isPending} onClick={() => importPeople.mutate({ text: importText })}>
                    Create invite links
                  </Button>
                </Panel>
                <Panel title="Invites">
                  {data.invites.length === 0 ? (
                    <p className={styles.muted}>No invites yet.</p>
                  ) : (
                    <ul className={styles.rows}>
                      {data.invites.map((i) => (
                        <li key={i.id} className={styles.row}>
                          <div>
                            <div className={styles.strong}>{i.displayName}</div>
                            <div className={styles.muted}>{i.email}</div>
                          </div>
                          {i.claimed ? (
                            <Badge variant="success">joined</Badge>
                          ) : (
                            <Button size="sm" variant="outline" onClick={() => copyLink(i.token)}>
                              Copy link
                            </Button>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </Panel>
              </div>
            </TabsContent>

            <TabsContent value="news">
              <Panel title="News & updates for members">
                <AdminNews />
              </Panel>
            </TabsContent>

            <TabsContent value="users">
              <Panel title="All members">
                <AdminUsers />
              </Panel>
            </TabsContent>

            <TabsContent value="chat">
              <MessagesView />
            </TabsContent>

            <TabsContent value="settings">
              <Panel title="Referral reward">
                <p className={styles.muted}>
                  Naira paid to a member when a friend they invited makes their first paid enrollment or deposit of ₦1,000
                  or more. Set 0 to switch rewards off. This money comes from your own balance of platform fees, so
                  choose an amount you can afford.
                </p>
                <Input
                  type="number"
                  inputMode="decimal"
                  placeholder="Reward in Naira (max 1,000)"
                  value={referralReward ?? String(data.referralRewardKobo / 100)}
                  onChange={(e) => setReferralReward(e.target.value)}
                />
                <Button
                  disabled={saveReferral.isPending}
                  onClick={() =>
                    saveReferral.mutate({
                      rewardKobo: Math.round(Number(referralReward ?? data.referralRewardKobo / 100) * 100),
                    })
                  }
                >
                  Save reward
                </Button>
              </Panel>
              <AdminInviteSetting />
              <AdminTutorRecruitSetting />
              <Panel title="Online payments (Paystack)">
                <p className={styles.muted}>
                  Secret key: <strong>{data.payments.paystackConnected ? "connected" : "not connected"}</strong>.
                </p>
                <p className={styles.muted}>
                  In your Paystack dashboard (Settings, API Keys &amp; Webhooks) set the Live Webhook URL to{" "}
                  <strong>{window.location.origin}/_api/paystack/webhook</strong>. Paystack signs every webhook with your
                  secret key, so nothing else needs to be added.
                </p>
              </Panel>
            </TabsContent>

            <TabsContent value="android">
              <AdminAndroidApp />
            </TabsContent>
            <TabsContent value="video">
              <AdminVideoStudio />
            </TabsContent>
            <TabsContent value="backup">
              <AdminBackup />
            </TabsContent>

            <TabsContent value="audit">
              <AuditLogView />
            </TabsContent>

            <TabsContent value="support">
              <AdminSupport />
            </TabsContent>

            <TabsContent value="privacy">
              <AdminPrivacy />
            </TabsContent>

            <TabsContent value="finance">
              <AdminFinance />
            </TabsContent>

            <TabsContent value="tutors">
              <AdminTutorReminders />
              <AdminTutors />
            </TabsContent>
            <TabsContent value="holiday">
              <AdminHoliday />
            </TabsContent>
            <TabsContent value="kp">
              <AdminKp />
            </TabsContent>
            <TabsContent value="payouts">
              <AdminPayouts />
            </TabsContent>
            <TabsContent value="chat-reports">
              <AdminChatReports />
            </TabsContent>
            <TabsContent value="member-money">
              <AdminMemberMoney />
            </TabsContent>
            <TabsContent value="tutor-recruits">
              <AdminTutorRecruits />
            </TabsContent>

            <TabsContent value="courses">
              <AdminCourses />
            </TabsContent>

            <TabsContent value="ai">
              <Panel title="Tutor Assistant"><AiAssistant /></Panel>
            </TabsContent>

            <TabsContent value="refunds">
              <AdminRefunds />
            </TabsContent>

            <TabsContent value="vouchers">
              <AdminVouchers />
            </TabsContent>

            <TabsContent value="pq">
              <AdminPastQuestions />
            </TabsContent>
          </DashboardShell>
        </>
      )}
    </div>
  );
}
