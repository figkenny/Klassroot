import { JobsView } from "./JobsView";
import { Banknote, BookOpen, Coins, Briefcase, FileText, Gift, GraduationCap, Headset, MessageCircle, Network, ReceiptText, Smartphone, TrendingUp, Trophy, UserPlus, Users, Wallet } from "lucide-react";
import { ReferralPanel } from "./ReferralPanel";
import { InviteNetwork } from "./InviteNetwork";
import { MyIncome } from "./MyIncome";
import { KpWallet } from "./KpWallet";
import { MySpending } from "./MySpending";
import { TutorRecruitPanel } from "./TutorRecruitPanel";
import { isInstalledApp } from "../helpers/installPrompt";
import { useSearchParams } from "react-router-dom";
import { useMe } from "../helpers/useMe";
import { TabsContent } from "./Tabs";
import { DashboardShell, type NavItem } from "./DashboardShell";
import { ChatTabLabel } from "./ChatTabLabel";
import { MessagesView } from "./MessagesView";
import { ClassesView } from "./ClassesView";
import { CoursesView } from "./CoursesView";
import { GiftVouchers } from "./GiftVouchers";
import { PastQuestions } from "./PastQuestions";
import { WalletTab } from "./WalletTab";

// The home-screen menu, grouped
const workerMenu: NavItem[] = [
  { value: "classes", label: "Classes", icon: GraduationCap, group: "Learn" },
  { value: "courses", label: "Courses", icon: BookOpen, group: "Learn" },
  { value: "practice", label: "Past Questions", icon: FileText, group: "Learn" },
  { to: "/quiz", label: "Quiz Arena", icon: Trophy, group: "Learn" },
  { value: "wallet", label: "Wallet", icon: Wallet, group: "Money" },
  { value: "income", label: "My income", icon: TrendingUp, group: "Money" },
  { value: "kp", label: "Klassroot Points", icon: Coins, group: "Money" },
  { value: "spending", label: "My spending", icon: ReceiptText, group: "Money" },
  { value: "jobs", label: "Jobs", icon: Briefcase, group: "Money" },
  { value: "gifts", label: "Gifts", icon: Gift, group: "Money" },
  { value: "recruit", label: "Recruit tutors", icon: UserPlus, group: "Money" },
  { value: "invite", label: "Invite students", icon: Users, group: "Money" },
  { value: "network", label: "My invites", icon: Network, group: "Money" },
  { value: "chat", label: <ChatTabLabel />, icon: MessageCircle, group: "Community" },
];

export const WorkerView = ({ className }: { className?: string }) => {
  const [params, setParams] = useSearchParams();
  const wanted = params.get("tab") ?? "";
  // the open section follows the address (?tab=wallet), so links such as "Send" on the home strip can switch it
  const startTab = ["classes", "courses", "practice", "wallet", "income", "kp", "spending", "jobs", "gifts", "invite", "network", "recruit", "chat"].includes(wanted) ? wanted : "";
  const { data: me } = useMe();
  // customer service representatives also get a link to the support desk
  const items: NavItem[] = [
    ...workerMenu,
    ...(me?.isSupportAgent ? [{ to: "/support-desk", label: "Support desk", icon: Headset, group: "Community" } as NavItem] : []),
    ...(me?.financeRole ? [{ to: "/finance", label: "Finance", icon: Banknote, group: "Money" } as NavItem] : []),
    // everyone can get the phone app (hidden once the app is already installed on this device)
    ...(isInstalledApp() ? [] : [{ to: "/app", label: "Get the app", icon: Smartphone, group: "Community" } as NavItem]),
  ];

  return (
    <DashboardShell
      items={items}
      defaultValue={startTab}
      value={startTab}
      onValueChange={(v) => setParams((p) => { const n = new URLSearchParams(p); if (v) n.set("tab", v); else n.delete("tab"); return n; }, { replace: true })}
      className={className}
    >
      <TabsContent value="classes">
        <ClassesView />
      </TabsContent>

      <TabsContent value="courses">
        <CoursesView />
      </TabsContent>

      <TabsContent value="practice">
        <PastQuestions />
      </TabsContent>

      <TabsContent value="jobs">
        <JobsView />
      </TabsContent>

      <TabsContent value="gifts">
        <GiftVouchers />
      </TabsContent>

      <TabsContent value="spending">
        <MySpending />
      </TabsContent>
      <TabsContent value="kp">
        <KpWallet />
      </TabsContent>
      <TabsContent value="income">
        <MyIncome />
      </TabsContent>
      <TabsContent value="network">
        <InviteNetwork />
      </TabsContent>

      <TabsContent value="invite">
        <ReferralPanel campaign />
      </TabsContent>

      <TabsContent value="recruit">
        <TutorRecruitPanel />
      </TabsContent>

      <TabsContent value="chat">
        <MessagesView />
      </TabsContent>

      <TabsContent value="wallet">
        <WalletTab />
      </TabsContent>
    </DashboardShell>
  );
};
