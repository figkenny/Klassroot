import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ImagePlus, X } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "./Badge";
import { Button } from "./Button";
import { Input } from "./Input";
import { NewsCard } from "./NewsCard";
import { Skeleton } from "./Skeleton";
import { Switch } from "./Switch";
import { Textarea } from "./Textarea";
import { NEWS_CATEGORIES, NEWS_LABEL, type NewsCategory } from "../helpers/newsRules";
import { SHARE_BANNERS } from "../helpers/shareBanners";
import { compressImage } from "../helpers/compressImage";
import { getAdminNews, type AdminNewsItem } from "../endpoints/admin/news_GET.schema";
import { getNewsPictures } from "../endpoints/admin/news_pictures_GET.schema";
import { postNewsPictureUpload } from "../endpoints/admin/news_picture_upload_POST.schema";
import { postNewsPictureSave } from "../endpoints/admin/news_picture_save_POST.schema";
import { postNewsPictureDelete } from "../endpoints/admin/news_picture_delete_POST.schema";
import { postNewsSave } from "../endpoints/admin/news_save_POST.schema";
import { postNewsDelete } from "../endpoints/admin/news_delete_POST.schema";
import styles from "./News.module.css";

type Draft = { id?: number; title: string; body: string; category: NewsCategory; pinned: boolean; published: boolean; imageUrl: string };
const EMPTY: Draft = { title: "", body: "", category: "news", pinned: false, published: true, imageUrl: "" };

// Admin: write, edit, pin, hide and delete the news and updates that every member sees under News.
export const AdminNews = () => {
  const qc = useQueryClient();
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const q = useQuery({ queryKey: ["admin", "news"], queryFn: getAdminNews });
  const pics = useQuery({ queryKey: ["admin", "news-pictures"], queryFn: getNewsPictures });
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

  const uploadPicture = async (file: File) => {
    setUploading(true);
    try {
      const blob = await compressImage(file, 1800, 0.85);
      const slot = await postNewsPictureUpload({ sizeBytes: blob.size });
      const put = await fetch(slot.presignedUrl, { method: "PUT", headers: slot.headers, body: blob });
      if (!put.ok) throw new Error("The picture couldn't be uploaded. Check your connection and try again.");
      const saved = await postNewsPictureSave({ photoKey: slot.photoKey, name: file.name.replace(/\.[^.]+$/, "").slice(0, 80) });
      setDraft((d) => ({ ...d, imageUrl: saved.url }));
      qc.invalidateQueries({ queryKey: ["admin", "news-pictures"] });
      toast.success("Picture uploaded and attached to this post");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not upload the picture");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };
  const delPicture = useMutation({
    mutationFn: postNewsPictureDelete,
    onSuccess: (r, v) => {
      toast.success(
        (r.removedFromPosts > 0 ? `Picture deleted and taken off ${r.removedFromPosts} post${r.removedFromPosts === 1 ? "" : "s"}` : "Picture deleted") +
          (r.purged === false ? ". The file itself could not be erased from storage, please try again later." : "")
      );
      setDraft((d) => (pics.data?.items.find((p) => p.id === v.id)?.url === d.imageUrl ? { ...d, imageUrl: "" } : d));
      qc.invalidateQueries({ queryKey: ["admin", "news-pictures"] });
      done();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const done = () => {
    qc.invalidateQueries({ queryKey: ["admin", "news"] });
    qc.invalidateQueries({ queryKey: ["news"] });
  };
  const save = useMutation({
    mutationFn: postNewsSave,
    onSuccess: (_r, v) => {
      toast.success(v.published ? "Posted. Members can see it now." : "Saved as a draft. Members can't see it yet.");
      setDraft(EMPTY);
      done();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const del = useMutation({
    mutationFn: postNewsDelete,
    onSuccess: () => {
      toast.success("Deleted");
      done();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const quick = useMutation({
    mutationFn: postNewsSave,
    onSuccess: done,
    onError: (e: Error) => toast.error(e.message),
  });

  const edit = (n: AdminNewsItem) => {
    setDraft({ id: n.id, title: n.title, body: n.body, category: n.category, pinned: n.pinned, published: n.published, imageUrl: n.imageUrl ?? "" });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <div className={styles.form}>
      <div className={styles.form}>
        <strong>{draft.id ? "Edit post" : "New post"}</strong>
        <Input placeholder="Title, e.g. New: Teach & draw in the Tutor Assistant" value={draft.title} maxLength={140} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
        <Textarea rows={5} placeholder="What do you want members to know?" value={draft.body} maxLength={4000} onChange={(e) => setDraft({ ...draft, body: e.target.value })} />
        <div className={styles.row}>
          <select className={styles.select} value={draft.category} onChange={(e) => setDraft({ ...draft, category: e.target.value as NewsCategory })}>
            {NEWS_CATEGORIES.map((c) => (
              <option key={c} value={c}>{NEWS_LABEL[c]}</option>
            ))}
          </select>
          <label className={styles.toggle}><Switch checked={draft.pinned} onCheckedChange={(v) => setDraft({ ...draft, pinned: v })} /> Pin to the top</label>
          <label className={styles.toggle}><Switch checked={draft.published} onCheckedChange={(v) => setDraft({ ...draft, published: v })} /> Visible to members</label>
        </div>
        <span className={styles.muted}>Picture (optional). Tap one to attach it, tap again to take it off this post. Pictures with a red ✕ are ones you uploaded.</span>
        <div className={styles.pickGrid}>
          {SHARE_BANNERS.map((b) => (
            <button
              key={b.id}
              type="button"
              title={b.title}
              className={`${styles.pick} ${draft.imageUrl === b.url ? styles.pickOn : ""}`}
              onClick={() => setDraft({ ...draft, imageUrl: draft.imageUrl === b.url ? "" : b.url })}
            >
              <img src={b.url} alt={b.title} loading="lazy" />
            </button>
          ))}
          {(pics.data?.items ?? []).map((p) => (
            <span key={p.id} className={styles.pickWrap}>
              <button
                type="button"
                title={p.name || "Uploaded picture"}
                className={`${styles.pick} ${draft.imageUrl === p.url ? styles.pickOn : ""}`}
                onClick={() => setDraft({ ...draft, imageUrl: draft.imageUrl === p.url ? "" : p.url })}
              >
                <img src={p.url} alt={p.name || "Uploaded picture"} loading="lazy" />
              </button>
              <button
                type="button"
                className={styles.pickDel}
                aria-label="Delete this uploaded picture"
                disabled={delPicture.isPending}
                onClick={() => window.confirm("Delete this picture for good? It will also be taken off any post using it.") && delPicture.mutate({ id: p.id })}
              >
                <X size={12} />
              </button>
            </span>
          ))}
        </div>
        <div className={styles.row}>
          <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => e.target.files?.[0] && uploadPicture(e.target.files[0])} />
          <Button type="button" size="sm" variant="outline" disabled={uploading} onClick={() => fileRef.current?.click()}>
            <ImagePlus size={14} /> {uploading ? "Uploading…" : "Upload a picture"}
          </Button>
          {draft.imageUrl && <Button type="button" size="sm" variant="ghost" onClick={() => setDraft({ ...draft, imageUrl: "" })}>Remove picture from this post</Button>}
        </div>
        <div className={styles.row}>
          <Button disabled={save.isPending} onClick={() => save.mutate(draft)}>
            {save.isPending ? "Saving…" : draft.id ? "Save changes" : draft.published ? "Post to members" : "Save draft"}
          </Button>
          {draft.id && <Button variant="outline" onClick={() => setDraft(EMPTY)}>Cancel edit</Button>}
        </div>
        {draft.title.trim().length >= 3 && draft.body.trim().length >= 5 && (
          <>
            <span className={styles.muted}>Preview</span>
            <NewsCard title={draft.title} body={draft.body} category={draft.category} pinned={draft.pinned} date={new Date().toISOString()} imageUrl={draft.imageUrl || null} />
          </>
        )}
      </div>

      <strong>All posts</strong>
      {!q.data ? (
        <Skeleton style={{ height: 120 }} />
      ) : q.data.items.length === 0 ? (
        <p className={styles.muted}>Nothing posted yet. Your first post will appear for every member under News.</p>
      ) : (
        <ul className={styles.list}>
          {q.data.items.map((n) => (
            <li key={n.id}>
              <NewsCard title={n.title} body={n.body} category={n.category} pinned={n.pinned} date={n.publishedAt} imageUrl={n.imageUrl} videoUrl={n.videoUrl}>
                <div className={styles.row}>
                  {!n.published && <Badge variant="warning">Draft (hidden)</Badge>}
                  <Button size="sm" variant="outline" onClick={() => edit(n)}>Edit</Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={quick.isPending}
                    onClick={() => quick.mutate({ id: n.id, title: n.title, body: n.body, category: n.category, pinned: n.pinned, published: !n.published })}
                  >
                    {n.published ? "Hide" : "Publish"}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={quick.isPending}
                    onClick={() => quick.mutate({ id: n.id, title: n.title, body: n.body, category: n.category, pinned: !n.pinned, published: n.published })}
                  >
                    {n.pinned ? "Unpin" : "Pin"}
                  </Button>
                  <Button size="sm" variant="destructive" disabled={del.isPending} onClick={() => window.confirm("Delete this post for good?") && del.mutate({ id: n.id })}>
                    Delete
                  </Button>
                </div>
              </NewsCard>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
