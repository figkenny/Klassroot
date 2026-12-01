import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "./Button";
import { Input } from "./Input";
import { Panel } from "./Panel";
import { getInviteSetting } from "../endpoints/admin/invite_setting_GET.schema";
import { postInviteSetting } from "../endpoints/admin/invite_setting_POST.schema";

// Admin: the percentage of what an invitee pays that the member who invited them earns.
export const AdminInviteSetting = () => {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["admin", "invite-setting"], queryFn: getInviteSetting });
  const [value, setValue] = useState("");
  useEffect(() => {
    if (q.data) setValue(String(q.data.percent));
  }, [q.data]);
  const save = useMutation({
    mutationFn: postInviteSetting,
    onSuccess: () => {
      toast.success("Invite commission saved");
      qc.invalidateQueries({ queryKey: ["admin"] });
      qc.invalidateQueries({ queryKey: ["me"] });
    },
    onError: (e: Error) => toast.error(e.name === "ZodError" ? "Enter a number from 0 to 20" : e.message),
  });
  return (
    <Panel title="Invite commission">
      <p style={{ margin: 0, color: "var(--muted-foreground)" }}>
        When a member invites someone to a particular class, course or quiz competition and that person pays to join, the member earns this percentage of what the invitee paid. You pay it out of your own share, so tutors and prize pools are not affected. Set 0 to switch it off (the most you can set is 20).
      </p>
      <Input type="number" inputMode="decimal" min={0} max={20} step="0.5" value={value} onChange={(e) => setValue(e.target.value)} aria-label="Invite commission percent" />
      <div>
        <Button disabled={save.isPending || value === ""} onClick={() => save.mutate({ percent: Number(value) })}>Save percentage</Button>
      </div>
    </Panel>
  );
};