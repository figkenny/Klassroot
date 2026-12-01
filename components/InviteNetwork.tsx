import { useQuery } from "@tanstack/react-query";
import { Network } from "lucide-react";
import { Badge } from "./Badge";
import { Panel } from "./Panel";
import { Skeleton } from "./Skeleton";
import { getInviteNetwork, type InviteRole } from "../endpoints/referrals/network_GET.schema";
import styles from "./InviteNetwork.module.css";

const ROLE_LABEL: Record<InviteRole, string> = {
  member: "Member",
  applicant: "Member · applied to teach",
  tutor_training: "Tutor · finishing set-up",
  tutor: "Tutor",
  klassroot: "Klassroot team",
};

const ROLE_VARIANT: Record<InviteRole, "secondary" | "warning" | "success" | "outline"> = {
  member: "secondary",
  applicant: "warning",
  tutor_training: "warning",
  tutor: "success",
  klassroot: "outline",
};

const initials = (name: string) => name.trim().slice(0, 1).toUpperCase() || "?";

const Person = ({ name, avatarUrl, role, joinedAt }: { name: string; avatarUrl: string | null; role: InviteRole; joinedAt: string }) => (
  <li className={styles.person}>
    {avatarUrl ? <img className={styles.avatar} src={avatarUrl} alt="" /> : <span className={styles.avatar}>{initials(name)}</span>}
    <div className={styles.who}>
      <strong>{name}</strong>
      <span className={styles.muted}>Joined {new Date(joinedAt).toLocaleDateString()}</span>
    </div>
    <Badge variant={ROLE_VARIANT[role]}>{ROLE_LABEL[role]}</Badge>
  </li>
);

// A member's invite network: the person who invited them and the people they invited, with each person's role.
export const InviteNetwork = () => {
  const q = useQuery({ queryKey: ["referrals", "network"], queryFn: getInviteNetwork });
  if (q.error && !q.data) return <p className={styles.muted}>{(q.error as Error).message}</p>;
  if (!q.data) return <Skeleton style={{ height: 140 }} />;
  const { invitedBy, invitees, counts } = q.data;

  return (
    <div className={styles.wrap}>
      <Panel title="Invited by" icon={Network} tone="brand" description="The person whose invite brought you to Klassroot.">
        {invitedBy ? (
          <ul className={styles.list}>
            <Person {...invitedBy} />
          </ul>
        ) : (
          <p className={styles.muted}>You joined Klassroot directly, without an invite.</p>
        )}
      </Panel>
      <Panel title="People you invited" description={`${counts.total} in total · ${counts.tutors} tutors · ${counts.members} members`}>
        {invitees.length === 0 ? (
          <p className={styles.muted}>No one has joined with your invite yet. Share your invite link from Invite students or Recruit tutors.</p>
        ) : (
          <ul className={styles.list}>
            {invitees.map((p, i) => (
              <Person key={i} {...p} />
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
};
