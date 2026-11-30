import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "./Button";
import { Input } from "./Input";
import { Skeleton } from "./Skeleton";
import { Textarea } from "./Textarea";
import { SamplePreview } from "./TutorProfileView";
import { SAMPLE_FILE_TYPES, validSampleLink, type SampleFileType } from "../helpers/studyRules";
import { getMyTutorProfile } from "../endpoints/tutor/my_profile_GET.schema";
import { postTutorProfile } from "../endpoints/tutor/profile_POST.schema";
import { postSampleUpload } from "../endpoints/tutor/sample_upload_POST.schema";
import styles from "./Study.module.css";

type Kind = "none" | "text" | "link" | "file";

// A tutor edits THEIR OWN profile. The first time, it is filled with what they wrote in their application so they can
// check and improve it. Nothing is generated for them.
export const TutorProfileEditor = ({ tutorId }: { tutorId?: number }) => {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["tutor", "my-profile"], queryFn: getMyTutorProfile });
  const [f, setF] = useState({ headline: "", bio: "", years: "", experience: "", qualifications: "", subjects: "", sampleTitle: "", kind: "none" as Kind, text: "", url: "", fileKey: "" });
  const [fileName, setFileName] = useState("");
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");

  useEffect(() => {
    const d = q.data;
    if (!d) return;
    setF({
      headline: d.headline, bio: d.bio, years: d.experienceYears === null ? "" : String(d.experienceYears), experience: d.experience, qualifications: d.qualifications, subjects: d.subjects,
      sampleTitle: d.sampleTitle, kind: (d.sampleKind ?? "none") as Kind, text: d.sampleText, url: d.sampleUrl, fileKey: d.sampleFileKey ?? "",
    });
    setFileName(d.sampleFileKey ? `Saved ${d.sampleFileType?.toUpperCase() ?? "file"}` : "");
  }, [q.data]);

  const save = useMutation({
    mutationFn: () =>
      postTutorProfile({
        headline: f.headline,
        bio: f.bio,
        experienceYears: f.years.trim() === "" ? null : Math.max(0, Math.round(Number(f.years))),
        experience: f.experience,
        qualifications: f.qualifications,
        subjects: f.subjects,
        sampleTitle: f.sampleTitle,
        sampleKind: f.kind === "none" ? null : f.kind,
        sampleText: f.kind === "text" ? f.text : null,
        sampleUrl: f.kind === "link" ? f.url : null,
        sampleFileKey: f.kind === "file" && f.fileKey ? f.fileKey : null,
      }),
    onSuccess: () => {
      toast.success("Your tutor profile is saved.");
      qc.invalidateQueries({ queryKey: ["tutor"] });
      qc.invalidateQueries({ queryKey: ["courses"] });
    },
    onError: (e: Error) => toast.error(e.name === "ZodError" ? "Please fill in the headline, a short biography (30+ characters) and your subjects." : e.message),
  });

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setUploadError("");
    const ext = (file.name.split(".").pop() ?? "").toLowerCase() as SampleFileType;
    if (!(ext in SAMPLE_FILE_TYPES)) {
      setUploadError("Choose a PDF, MP4, WebM or MOV file.");
      return;
    }
    if (file.size > SAMPLE_FILE_TYPES[ext].maxBytes) {
      setUploadError(ext === "pdf" ? "That PDF is larger than 10 MB." : "That video is larger than 100 MB.");
      return;
    }
    setUploading(true);
    try {
      const slot = await postSampleUpload({ fileType: ext, sizeBytes: file.size });
      const res = await fetch(slot.presignedUrl, { method: "PUT", headers: slot.headers, body: file });
      if (!res.ok) throw new Error("The upload didn't finish. Check your connection and try again.");
      setF((p) => ({ ...p, fileKey: slot.sampleKey }));
      setFileName(file.name);
      toast.success("File uploaded. Press Save to attach it to your profile.");
    } catch (e) {
      setUploadError(e instanceof Error ? e.message : "The upload failed. Please try again.");
    } finally {
      setUploading(false);
    }
  };

  if (!q.data) {
    return q.error ? <p className={styles.muted}>{(q.error as Error).message}</p> : <Skeleton style={{ height: 200 }} />;
  }
  const field = (label: string, node: React.ReactNode) => (
    <label className={styles.field}><span className={styles.label}>{label}</span>{node}</label>
  );
  const linkBad = f.kind === "link" && f.url.trim() !== "" && !validSampleLink(f.url.trim());

  return (
    <div className={styles.stack}>
      <div className={styles.unverified}>
        Everything here is shown on your public profile and course pages as <b>provided by you, not verified by Klassroot</b>. Only write what is true: learners rely on it.
      </div>
      {field("Headline (what you teach, in a few words)", <Input maxLength={100} value={f.headline} onChange={(e) => setF({ ...f, headline: e.target.value })} />)}
      {field("Biography", <Textarea rows={4} maxLength={1000} value={f.bio} onChange={(e) => setF({ ...f, bio: e.target.value })} />)}
      {field("Subjects you teach", <Input maxLength={200} value={f.subjects} onChange={(e) => setF({ ...f, subjects: e.target.value })} />)}
      {field("Years of teaching experience", <Input type="number" min={0} max={60} inputMode="numeric" value={f.years} onChange={(e) => setF({ ...f, years: e.target.value })} />)}
      {field("Experience (where and what you have taught)", <Textarea rows={3} maxLength={1500} value={f.experience} onChange={(e) => setF({ ...f, experience: e.target.value })} />)}
      {field("Qualifications", <Textarea rows={3} maxLength={1000} value={f.qualifications} onChange={(e) => setF({ ...f, qualifications: e.target.value })} />)}

      <div className={styles.block}>
        <strong>Teaching sample (optional)</strong>
        <span className={`${styles.muted} ${styles.small}`}>Show learners how you teach: write a short sample lesson, link to one, or upload a PDF or a video (PDF up to 10 MB, video up to 100 MB).</span>
        <div className={styles.row}>
          {(["none", "text", "link", "file"] as Kind[]).map((k) => (
            <Button key={k} size="sm" variant={f.kind === k ? "primary" : "outline"} onClick={() => setF({ ...f, kind: k })}>
              {k === "none" ? "No sample" : k === "text" ? "Write one" : k === "link" ? "Link" : "Upload a file"}
            </Button>
          ))}
        </div>
        {f.kind !== "none" && field("Sample title", <Input maxLength={100} value={f.sampleTitle} onChange={(e) => setF({ ...f, sampleTitle: e.target.value })} />)}
        {f.kind === "text" && field("Your sample lesson (at least 50 characters)", <Textarea rows={8} maxLength={8000} value={f.text} onChange={(e) => setF({ ...f, text: e.target.value })} />)}
        {f.kind === "link" && (
          <>
            {field("Link to your sample (must start with https://)", <Input inputMode="url" maxLength={500} value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} />)}
            {linkBad && <span className={styles.small} style={{ color: "var(--error)" }}>That doesn't look like a public https:// link.</span>}
          </>
        )}
        {f.kind === "file" && (
          <div className={styles.stack}>
            <input type="file" accept=".pdf,.mp4,.webm,.mov,application/pdf,video/mp4,video/webm,video/quicktime" disabled={uploading} onChange={(e) => onFile(e.target.files?.[0])} />
            {uploading && <span className={styles.muted}>Uploading… keep this page open.</span>}
            {fileName && !uploading && <span className={styles.small}>Attached: {fileName}</span>}
            {uploadError && <span className={styles.small} style={{ color: "var(--error)" }}>{uploadError}</span>}
          </div>
        )}
        {q.data.sampleKind && q.data.sampleKind === f.kind && (
          <div className={styles.stack}>
            <span className={`${styles.muted} ${styles.small}`}>Saved version, as learners see it:</span>
            <SamplePreview
              sample={{ title: q.data.sampleTitle, kind: q.data.sampleKind, text: q.data.sampleKind === "text" ? q.data.sampleText : null, url: q.data.sampleKind === "link" ? q.data.sampleUrl : null, fileUrl: q.data.sampleFileUrl, fileType: q.data.sampleFileType }}
            />
          </div>
        )}
      </div>

      <Button disabled={save.isPending || uploading || linkBad} onClick={() => save.mutate()}>{save.isPending ? "Saving…" : "Save my tutor profile"}</Button>
      {tutorId && <span className={`${styles.muted} ${styles.small}`}>Learners can open your profile from every one of your course pages.</span>}
    </div>
  );
};