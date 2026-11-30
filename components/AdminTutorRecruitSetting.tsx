import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { GraduationCap } from "lucide-react";
import { toast } from "sonner";
import { Button } from "./Button";
import { Input } from "./Input";
import { Panel } from "./Panel";
import { getTutorRecruitSetting } from "../endpoints/admin/tutor_recruit_setting_GET.schema";
import { postTutorRecruitSetting } from "../endpoints/admin/tutor_recruit_setting_POST.schema";

// Admin: the percentage of a tutor's earnings that goes to the member who invited the tutor.
export const AdminTutorRecruitSetting = () => {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["admin", "tutor-recruit-setting"], queryFn: getTutorRecruitSetting });
  const [value, setValue] = useState("");
  useEffect(() => {
    if (q.data) setValue(String(q.data.percent));
  }, [q.data]);
  const save = useMutation({
    mutationFn: postTutorRecruitSetting,
    onSuccess: () => {
      toast.success("Tutor recruiting commission saved");
      qc.invalidateQueries({ queryKey: ["admin"] });
      qc.invalidateQueries({ queryKey: ["referrals"] });
    },
    onError: (e: Error) => toast.error(e.name === "ZodError" ? "Enter a number from 0 to 10" : e.message),
  });
  return (
    <Panel title="Tutor recruiting commission" icon={GraduationCap} tone="gold" description="What members earn from the tutors they bring in.">
      <p style={{ margin: 0, color: "var(--muted-foreground)" }}>
        A member who invites a tutor earns this percentage of everything that tutor receives from students (class prices, course prices, exam fees and certificate fees), for life. You pay it out of your own service fee, so tutors are never charged for it. Changes apply to future payments only. Set 0 to switch it off (the most you can set is 10).
      </p>
      <Input type="number" inputMode="decimal" min={0} max={10} step="0.5" value={value} onChange={(e) => setValue(e.target.value)} aria-label="Tutor recruiting commission percent" />
      <div>
        <Button disabled={save.isPending || value === ""} onClick={() => save.mutate({ percent: Number(value) })}>Save percentage</Button>
      </div>
    </Panel>
  );
};
