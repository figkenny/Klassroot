import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Badge } from "./Badge";
import { Button } from "./Button";
import { Input } from "./Input";
import { Panel } from "./Panel";
import { Skeleton } from "./Skeleton";
import { getFinanceTeam } from "../endpoints/admin/finance_team_GET.schema";
import { postFinanceAdd } from "../endpoints/admin/finance_add_POST.schema";
import { postFinanceRemove } from "../endpoints/admin/finance_remove_POST.schema";
import styles from "./Finance.module.css";

// Admin: build the Finance Department. The Head of Finance receives every withdrawal request to pay in bulk.
export const AdminFinance = () => {
  const qc = useQueryClient();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"head" | "member">("member");
  const team = useQuery({ queryKey: ["admin", "finance-team"], queryFn: getFinanceTeam });
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["admin", "finance-team"] });
    qc.invalidateQueries({ queryKey: ["finance"] });
  };

  const add = useMutation({
    mutationFn: postFinanceAdd,
    onSuccess: (r) => {
      toast.success(r.role === "head" ? `${r.name} is now the Head of Finance` : `${r.name} joined the Finance Department`);
      setEmail("");
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const remove = useMutation({
    mutationFn: postFinanceRemove,
    onSuccess: () => {
      toast.success("Removed from the Finance Department");
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const hasHead = (team.data?.items ?? []).some((m) => m.role === "head");

  return (
    <Panel title="Finance Department">
      <p className={styles.muted}>
        The Head of Finance receives every withdrawal request, exports them for bulk payment and marks them as paid. Members of the
        department can see and export requests and answer payment complaints from customer service. Add people by the email they
        registered with. You can still pay withdrawals yourself from the Money tab, or open the{" "}
        <Link to="/finance">Finance page</Link>.
      </p>
      {!hasHead && team.data && <p className={styles.muted}><strong>There is no Head of Finance yet.</strong> Add one below.</p>}

      <div className={styles.bar}>
        <Input
          style={{ flex: 1, minWidth: 220 }}
          type="email"
          placeholder="Registered email address"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <Button size="sm" variant={role === "head" ? "primary" : "outline"} onClick={() => setRole("head")}>Head of Finance</Button>
        <Button size="sm" variant={role === "member" ? "primary" : "outline"} onClick={() => setRole("member")}>Member</Button>
        <Button
          disabled={add.isPending || !email.trim()}
          onClick={() => {
            if (role === "head" && hasHead && !window.confirm("There is already a Head of Finance. They will become an ordinary member. Continue?")) return;
            add.mutate({ email, role });
          }}
        >
          Add to Finance
        </Button>
      </div>

      {!team.data ? (
        <Skeleton style={{ height: 60 }} />
      ) : team.data.items.length === 0 ? (
        <p className={styles.muted}>Nobody in the Finance Department yet.</p>
      ) : (
        <ul className={styles.list}>
          {team.data.items.map((m) => (
            <li key={m.userId} className={styles.card}>
              <div className={styles.roleRow}>
                <div>
                  <strong>{m.name}</strong> <Badge variant={m.role === "head" ? "success" : "secondary"}>{m.role === "head" ? "Head of Finance" : "Member"}</Badge>
                  <div className={styles.muted}>{m.email}</div>
                </div>
                <div className={styles.bar}>
                  {m.role !== "head" && (
                    <Button size="sm" variant="outline" disabled={add.isPending} onClick={() => window.confirm(`Make ${m.name} the Head of Finance? The current head becomes a member.`) && add.mutate({ email: m.email, role: "head" })}>
                      Make head
                    </Button>
                  )}
                  <Button size="sm" variant="destructive" disabled={remove.isPending} onClick={() => window.confirm(`Remove ${m.name} from the Finance Department?`) && remove.mutate({ userId: m.userId })}>
                    Remove
                  </Button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
};
