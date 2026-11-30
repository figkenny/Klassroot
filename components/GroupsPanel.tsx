import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Users } from "lucide-react";
import { toast } from "sonner";
import { Button } from "./Button";
import { Input } from "./Input";
import { Skeleton } from "./Skeleton";
import { PersonPicker, type PickedPerson } from "./PersonPicker";
import { formatChatTime } from "../helpers/formatChatTime";
import { getGroups } from "../endpoints/group/list_GET.schema";
import { postGroupCreate } from "../endpoints/group/create_POST.schema";
import styles from "./GroupsPanel.module.css";

// The list of my groups, and (with Gold credibility) a form to start a new one.
export const GroupsPanel = ({ onOpen }: { onOpen: (groupId: number) => void }) => {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["chat", "groups"], queryFn: getGroups, staleTime: 30_000 });
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [picked, setPicked] = useState<PickedPerson[]>([]);

  const create = useMutation({
    mutationFn: postGroupCreate,
    onSuccess: ({ groupId }) => {
      toast.success("Group created. You are its admin.");
      qc.invalidateQueries({ queryKey: ["chat", "groups"] });
      setCreating(false);
      setName("");
      setPicked([]);
      onOpen(groupId);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (q.error && !q.data) return <p className={styles.muted}>{(q.error as Error).message}</p>;
  if (!q.data) return <Skeleton style={{ height: 160 }} />;
  const d = q.data;

  return (
    <div className={styles.wrap}>
      {d.canCreate ? (
        creating ? (
          <div className={styles.form}>
            <strong>New group</strong>
            <Input placeholder="Group name" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} aria-label="Group name" />
            <PersonPicker picked={picked} onChange={setPicked} />
            <div className={styles.row}>
              <Button disabled={create.isPending || name.trim().length < 2} onClick={() => create.mutate({ name, memberIds: picked.map((p) => p.id) })}>
                {create.isPending ? "Creating…" : "Create group"}
              </Button>
              <Button variant="outline" onClick={() => setCreating(false)}>Cancel</Button>
            </div>
            <span className={styles.muted}>You become the group admin. You can add and remove people and make other members admins.</span>
          </div>
        ) : (
          <div>
            <Button onClick={() => setCreating(true)}><Plus size={16} /> Create a group</Button>
          </div>
        )
      ) : (
        <p className={styles.gate}>
          Creating groups is for members with Gold credibility. You have {d.credibilityScore.toLocaleString("en-NG")} credibility points; Gold starts at 250,000.
          Learn, teach and chat on Klassroot to build it. You can still join any group someone adds you to.
        </p>
      )}

      {d.groups.length === 0 ? (
        <p className={styles.muted}>You are not in any group yet.</p>
      ) : (
        <ul className={styles.list}>
          {d.groups.map((g) => (
            <li key={g.id}>
              <button className={styles.item} onClick={() => onOpen(g.id)}>
                <span className={styles.icon}><Users size={20} /></span>
                <span className={styles.text}>
                  <span className={styles.top}>
                    <span className={styles.name}>{g.name}</span>
                    {g.lastMessage && <span className={styles.time}>{formatChatTime(g.lastMessage.createdAt)}</span>}
                  </span>
                  <span className={styles.preview}>
                    {g.lastMessage ? `${g.lastMessage.senderName}: ${g.lastMessage.body}` : `${g.memberCount} members${g.myRole === "admin" ? " · you are admin" : ""}`}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
