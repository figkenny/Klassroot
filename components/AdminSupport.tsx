import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "./Button";
import { Input } from "./Input";
import { Panel } from "./Panel";
import { Skeleton } from "./Skeleton";
import { SupportDesk } from "./SupportDesk";
import { getSupportAgents } from "../endpoints/admin/agents_GET.schema";
import { postAgentAdd } from "../endpoints/admin/agent_add_POST.schema";
import { postAgentRemove } from "../endpoints/admin/agent_remove_POST.schema";
import styles from "./SupportDesk.module.css";

// Admin: recruit and manage customer service representatives, and see every complaint.
export const AdminSupport = () => {
  const qc = useQueryClient();
  const [email, setEmail] = useState("");
  const agents = useQuery({ queryKey: ["admin", "agents"], queryFn: getSupportAgents });
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["admin", "agents"] });
    qc.invalidateQueries({ queryKey: ["support"] });
  };

  const add = useMutation({
    mutationFn: postAgentAdd,
    onSuccess: (r) => {
      toast.success(`${r.name} is now a customer service representative`);
      setEmail("");
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const remove = useMutation({
    mutationFn: postAgentRemove,
    onSuccess: (r) => {
      toast.success(r.reassigned > 0 ? `Removed. ${r.reassigned} open complaint(s) were handed to the rest of the team.` : "Removed from the support team");
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className={styles.wrap}>
      <Panel title="Customer service team">
        <p className={styles.muted}>
          New complaints go to the representative with the fewest open complaints. If the team is empty, they wait for you. Add
          an existing member by their email address.
        </p>
        <div className={styles.actions}>
          <Input
            style={{ flex: 1, minWidth: 220 }}
            type="email"
            placeholder="Member's email address"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <Button disabled={add.isPending || !email.trim()} onClick={() => add.mutate({ email })}>Add to the team</Button>
        </div>
        {!agents.data ? (
          <Skeleton style={{ height: 60 }} />
        ) : agents.data.items.length === 0 ? (
          <p className={styles.muted}>No representatives yet.</p>
        ) : (
          <ul className={styles.list}>
            {agents.data.items.map((a) => (
              <li key={a.userId} className={styles.card}>
                <div className={styles.top}>
                  <div>
                    <strong>{a.name}</strong>
                    <div className={styles.muted}>{a.email} · {a.open} open · {a.resolved} resolved</div>
                  </div>
                  <Button
                    size="sm"
                    variant="destructive"
                    disabled={remove.isPending}
                    onClick={() => window.confirm(`Remove ${a.name} from the support team? Their open complaints go to the rest of the team.`) && remove.mutate({ userId: a.userId })}
                  >
                    Remove
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel title="All complaints">
        <SupportDesk />
      </Panel>
    </div>
  );
};