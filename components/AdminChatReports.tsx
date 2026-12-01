import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "./Button";
import { Panel } from "./Panel";
import { Skeleton } from "./Skeleton";
import { getAdminChatReports } from "../endpoints/admin/chat_reports_GET.schema";
import { postAdminChatReport } from "../endpoints/admin/chat_report_POST.schema";

// Admin: messages and media that members reported in chats and groups (for example adult content).
export const AdminChatReports = () => {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["admin", "chat-reports"], queryFn: getAdminChatReports });
  const act = useMutation({
    mutationFn: postAdminChatReport,
    onSuccess: (_r, v) => {
      toast.success(v.action === "remove" ? "Removed for everyone." : "Report dismissed.");
      qc.invalidateQueries({ queryKey: ["admin", "chat-reports"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (q.error && !q.data) return <p>{(q.error as Error).message}</p>;
  if (!q.data) return <Skeleton style={{ height: 160 }} />;

  return (
    <Panel title="Reported chat messages" description="Photos and videos are checked for adult content before they are sent. Members can also report anything that gets through.">
      {q.data.reports.length === 0 ? (
        <p>No open reports.</p>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          {q.data.reports.map((r) => (
            <div key={r.id} style={{ border: "1px solid var(--border)", borderRadius: 12, padding: 12, display: "flex", flexDirection: "column", gap: 8 }}>
              <strong>
                {r.senderName} · {r.kind === "group_message" ? "group" : "private chat"}
                {r.reportCount > 1 ? ` · ${r.reportCount} reports` : ""}
              </strong>
              <span style={{ fontSize: "0.8125rem", opacity: 0.8 }}>
                Reported by {r.reporterName} on {new Date(r.createdAt).toLocaleString([], { timeZone: "Africa/Lagos" })}
                {r.reason ? `: ${r.reason}` : ""}
              </span>
              {r.deleted ? <em>This message was already removed.</em> : null}
              {r.body && <span style={{ whiteSpace: "pre-wrap" }}>{r.body}</span>}
              {r.photoUrl && <img src={r.photoUrl} alt="Reported" style={{ maxWidth: 320, maxHeight: 320, borderRadius: 8, objectFit: "cover" }} />}
              {r.videoUrl && <video src={r.videoUrl} controls preload="metadata" style={{ maxWidth: 320, borderRadius: 8 }} />}
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {!r.deleted && (
                  <Button size="sm" variant="destructive" disabled={act.isPending} onClick={() => act.mutate({ reportId: r.id, action: "remove" })}>
                    Remove for everyone
                  </Button>
                )}
                <Button size="sm" variant="outline" disabled={act.isPending} onClick={() => act.mutate({ reportId: r.id, action: "dismiss" })}>
                  Dismiss
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </Panel>
  );
};
