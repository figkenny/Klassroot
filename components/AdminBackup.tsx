import { useMutation } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { toast } from "sonner";
import { Button } from "./Button";
import { Panel } from "./Panel";
import { getAdminBackup } from "../endpoints/admin/backup_GET.schema";

// Admin: download a copy of the whole database (members, balances, payments, classes, courses) as one JSON file.
export const AdminBackup = () => {
  const backup = useMutation({
    mutationFn: getAdminBackup,
    onSuccess: (r) => {
      const blob = new Blob([JSON.stringify(r, null, 1)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `klassroot-backup-${r.exportedAt.slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      if (r.truncated?.length) toast.warning(`Backup downloaded, but these tables were too big and are not complete: ${r.truncated.join(", ")}. Use Firestore's own export for a full copy.`, { duration: 15000 });
      else toast.success(`Backup downloaded (${Object.keys(r.tables).length} tables)`);
    },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <Panel title="Database backup">
      <p style={{ margin: 0, color: "var(--muted-foreground, #666)" }}>
        Download a copy of everything on Klassroot: members, balances, deposits, withdrawals, classes, courses and questions.
        Passwords and login sessions are never included. The file holds private details such as emails and bank accounts, so keep it safe and don't share it.
      </p>
      <div>
        <Button disabled={backup.isPending} onClick={() => backup.mutate()}>
          <Download size={16} /> {backup.isPending ? "Preparing…" : "Download backup"}
        </Button>
      </div>
    </Panel>
  );
};
