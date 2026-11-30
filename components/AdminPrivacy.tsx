import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { EyeOff } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "./Badge";
import { Button } from "./Button";
import { Input } from "./Input";
import { Panel } from "./Panel";
import { Skeleton } from "./Skeleton";
import { getAliasList } from "../endpoints/admin/aliases_GET.schema";
import { postAlias } from "../endpoints/admin/alias_POST.schema";
import styles from "./SupportDesk.module.css";

// Admin: private identities. A member listed here (for example a customer service representative or a Finance Department
// worker) shows to other members under the public name you choose, with no photo, like any ordinary member.
export const AdminPrivacy = () => {
  const qc = useQueryClient();
  const [email, setEmail] = useState("");
  const [alias, setAlias] = useState("");
  const list = useQuery({ queryKey: ["admin", "aliases"], queryFn: getAliasList });

  const save = useMutation({
    mutationFn: postAlias,
    onSuccess: (r, v) => {
      toast.success(v.alias === null ? `${r.name} now shows under their real name again` : `${r.name} now shows as “${v.alias}”`);
      setEmail("");
      setAlias("");
      qc.invalidateQueries({ queryKey: ["admin", "aliases"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className={styles.wrap}>
      <Panel title="Private identities" icon={EyeOff} tone="brand" description="Keep the real names of your staff private.">
        <p className={styles.muted}>
          Other members see the public name you set here, with no profile photo, in chat, in search and in complaint replies.
          Only admins see the real name. Replies to complaints still show that they come from the support team. Use an
          ordinary name; names that sound official (admin, support, finance, Klassroot) are refused.
        </p>
        <div className={styles.actions}>
          <Input style={{ flex: 1, minWidth: 200 }} type="email" placeholder="Member's email address" value={email} onChange={(e) => setEmail(e.target.value)} />
          <Input style={{ flex: 1, minWidth: 160 }} placeholder="Public name, e.g. Chioma A." maxLength={40} value={alias} onChange={(e) => setAlias(e.target.value)} />
          <Button disabled={save.isPending || !email.trim() || !alias.trim()} onClick={() => save.mutate({ email, alias })}>Make private</Button>
        </div>
        {!list.data ? (
          <Skeleton style={{ height: 60 }} />
        ) : list.data.items.length === 0 ? (
          <p className={styles.muted}>No private identities yet.</p>
        ) : (
          <ul className={styles.list}>
            {list.data.items.map((a) => (
              <li key={a.userId} className={styles.card}>
                <div className={styles.top}>
                  <div>
                    <strong>{a.name}</strong> <span className={styles.muted}>shows as</span> <strong>{a.alias}</strong>
                    <div className={styles.muted}>
                      {a.email} {a.isAgent && <Badge variant="outline">Customer service</Badge>} {a.isFinance && <Badge variant="outline">Finance</Badge>}
                    </div>
                  </div>
                  <Button size="sm" variant="outline" disabled={save.isPending} onClick={() => save.mutate({ email: a.email, alias: null })}>Show real name</Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
};
