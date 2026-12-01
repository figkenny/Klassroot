import { useEffect, useRef, useState } from "react";
import { Helmet } from "react-helmet";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AppHeader } from "../components/AppHeader";
import { AvatarEditor } from "../components/AvatarEditor";
import { ReferralPanel } from "../components/ReferralPanel";
import { TutorRecruitPanel } from "../components/TutorRecruitPanel";
import { Button } from "../components/Button";
import { Input } from "../components/Input";
import { Panel } from "../components/Panel";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../components/Select";
import { Skeleton } from "../components/Skeleton";
import { Switch } from "../components/Switch";
import { Textarea } from "../components/Textarea";
import { UserAvatar } from "../components/UserAvatar";
import { formatNaira } from "../helpers/formatNaira";
import { nigerianStates } from "../helpers/nigerianStates";
import { roleLabel } from "../helpers/roleLabel";
import { getMyProfile } from "../endpoints/profile/me_GET.schema";
import { postProfileUpdate } from "../endpoints/profile/update_POST.schema";
import { postAvatarUpload } from "../endpoints/profile/avatar_upload_POST.schema";
import { postAvatarSave } from "../endpoints/profile/avatar_save_POST.schema";
import { postAvatarRemove } from "../endpoints/profile/avatar_remove_POST.schema";
import styles from "./profile.module.css";

type Form = {
  displayName: string;
  username: string;
  phone: string;
  state: string;
  location: string;
  bio: string;
  occupation: string;
  experience: string;
  skills: string;
  languages: string;
  showLocation: boolean;
  showSkills: boolean;
  showPhone: boolean;
};

export default function ProfilePage() {
  const qc = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [pickedFile, setPickedFile] = useState<File | null>(null);
  const [savingPicture, setSavingPicture] = useState(false);
  const [form, setForm] = useState<Form | null>(null);

  const profile = useQuery({ queryKey: ["profile", "me"], queryFn: getMyProfile });
  const p = profile.data;

  useEffect(() => {
    if (p && !form) {
      setForm({
        displayName: p.displayName,
        username: p.username,
        phone: p.phone,
        state: p.state,
        location: p.location,
        bio: p.bio,
        occupation: p.occupation,
        experience: p.experience,
        skills: p.skills,
        languages: p.languages,
        showLocation: p.showLocation,
        showSkills: p.showSkills,
        showPhone: p.showPhone,
      });
    }
  }, [p, form]);

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["profile"] });
    qc.invalidateQueries({ queryKey: ["me"] });
    qc.invalidateQueries({ queryKey: ["chat"] });
  };

  const save = useMutation({
    mutationFn: postProfileUpdate,
    onSuccess: () => {
      toast.success("Profile saved");
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const remove = useMutation({
    mutationFn: postAvatarRemove,
    onSuccess: () => {
      toast.success("Picture removed");
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const uploadPicture = async (blob: Blob) => {
    setSavingPicture(true);
    try {
      const slot = await postAvatarUpload({ sizeBytes: blob.size });
      const put = await fetch(slot.presignedUrl, { method: "PUT", headers: slot.headers, body: blob });
      if (!put.ok) throw new Error("The picture couldn't be uploaded. Check your connection and try again.");
      await postAvatarSave({ photoKey: slot.photoKey });
      toast.success("Profile picture updated");
      setPickedFile(null);
      refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save the picture");
    } finally {
      setSavingPicture(false);
    }
  };

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => (f ? { ...f, [k]: v } : f));

  return (
    <div className={styles.page}>
      <Helmet>
        <title>My profile | Klassroot</title>
      </Helmet>
      <AppHeader />

      {!p || !form ? (
        <Skeleton style={{ height: 240 }} />
      ) : (
        <>
          <div className={styles.hero}>
            <UserAvatar name={p.displayName} url={p.avatarUrl} className={styles.bigAvatar} />
            <div className={styles.heroText}>
              <h1 className={styles.name}>{p.displayName}</h1>
              <span className={styles.sub}>
                {roleLabel(p.role, p.accountType)}
                {p.username ? ` · @${p.username}` : ""}
              </span>
              {p.joinedAt && (
                <span className={styles.sub}>Joined {new Date(p.joinedAt).toLocaleDateString([], { month: "long", year: "numeric" })}</span>
              )}
              <div className={styles.pictureActions}>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  hidden
                  onChange={(e) => {
                    const f = e.target.files?.[0] ?? null;
                    e.target.value = "";
                    if (f) setPickedFile(f);
                  }}
                />
                <Button size="sm" onClick={() => fileRef.current?.click()}>
                  {p.avatarUrl ? "Change picture" : "Upload picture"}
                </Button>
                {p.avatarUrl && (
                  <Button size="sm" variant="outline" disabled={remove.isPending} onClick={() => remove.mutate()}>
                    Remove
                  </Button>
                )}
              </div>
            </div>
          </div>

          <div className={styles.stats}>
            <div className={styles.stat}>
              <span className={styles.statValue}>{p.stats.certificates}</span>
              <span className={styles.statLabel}>Certificates</span>
            </div>
            <div className={styles.stat}>
              <span className={styles.statValue}>{p.stats.coursesEnrolled}</span>
              <span className={styles.statLabel}>Courses</span>
            </div>
            <div className={styles.stat}>
              <span className={styles.statValue}>{p.stats.classesJoined}</span>
              <span className={styles.statLabel}>Classes joined</span>
            </div>
            <div className={styles.stat}>
              <span className={styles.statValue}>{formatNaira(p.stats.totalEarnedKobo)}</span>
              <span className={styles.statLabel}>Total earned</span>
            </div>
          </div>

          <Panel title="About you">
            <div className={styles.field}>
              <label className={styles.label}>Full name</label>
              <Input value={form.displayName} onChange={(e) => set("displayName", e.target.value)} />
            </div>
            <div className={styles.row2}>
              <div className={styles.field}>
                <label className={styles.label}>Username</label>
                <Input
                  placeholder="e.g. ada_obi"
                  value={form.username}
                  onChange={(e) => set("username", e.target.value.toLowerCase())}
                />
              </div>
              <div className={styles.field}>
                <label className={styles.label}>Phone number</label>
                <Input
                  inputMode="tel"
                  placeholder="08012345678"
                  value={form.phone}
                  onChange={(e) => set("phone", e.target.value)}
                />
              </div>
            </div>
            <div className={styles.row2}>
              <div className={styles.field}>
                <label className={styles.label}>State</label>
                <Select value={form.state || undefined} onValueChange={(v) => set("state", v)}>
                  <SelectTrigger><SelectValue placeholder="Choose your state" /></SelectTrigger>
                  <SelectContent>
                    {nigerianStates.map((s) => (
                      <SelectItem key={s} value={s}>{s}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className={styles.field}>
                <label className={styles.label}>City or area</label>
                <Input value={form.location} onChange={(e) => set("location", e.target.value)} />
              </div>
            </div>
            <div className={styles.field}>
              <label className={styles.label}>Bio</label>
              <Textarea
                placeholder="Tell people a little about you (up to 300 characters)"
                maxLength={300}
                value={form.bio}
                onChange={(e) => set("bio", e.target.value)}
              />
            </div>
            <div className={styles.row2}>
              <div className={styles.field}>
                <label className={styles.label}>Occupation</label>
                <Input value={form.occupation} onChange={(e) => set("occupation", e.target.value)} />
              </div>
              <div className={styles.field}>
                <label className={styles.label}>Languages</label>
                <Input
                  placeholder="English, Yoruba"
                  value={form.languages}
                  onChange={(e) => set("languages", e.target.value)}
                />
              </div>
            </div>
            <div className={styles.field}>
              <label className={styles.label}>Skills</label>
              <Input
                placeholder="Social media, writing, data entry"
                value={form.skills}
                onChange={(e) => set("skills", e.target.value)}
              />
            </div>
            <div className={styles.field}>
              <label className={styles.label}>Experience</label>
              <Textarea
                placeholder="Short summary of your work experience"
                maxLength={300}
                value={form.experience}
                onChange={(e) => set("experience", e.target.value)}
              />
            </div>
          </Panel>

          <Panel title="What other members can see">
            <p className={styles.hint}>Your name, picture, bio and ratings are always visible. Your email is never shown.</p>
            <div className={styles.toggle}>
              <span>Show my state and city</span>
              <Switch checked={form.showLocation} onCheckedChange={(v) => set("showLocation", v)} />
            </div>
            <div className={styles.toggle}>
              <span>Show my skills</span>
              <Switch checked={form.showSkills} onCheckedChange={(v) => set("showSkills", v)} />
            </div>
            <div className={styles.toggle}>
              <span>Show my phone number</span>
              <Switch checked={form.showPhone} onCheckedChange={(v) => set("showPhone", v)} />
            </div>
          </Panel>

          <Button size="lg" disabled={save.isPending} onClick={() => save.mutate(form)}>
            {save.isPending ? "Saving…" : "Save profile"}
          </Button>

          <ReferralPanel />
          <TutorRecruitPanel />

          <Panel title="Need help?">
            <p className={styles.hint}>Contact the Admin team, report a problem with a class or course, or open a dispute.</p>
            <Button asChild variant="outline"><Link to="/support">Support and disputes</Link></Button>
          </Panel>
        </>
      )}

      <AvatarEditor
        file={pickedFile}
        saving={savingPicture}
        onCancel={() => setPickedFile(null)}
        onSave={uploadPicture}
      />
    </div>
  );
}