import { useMemo, useRef, useState } from "react";
import { Clapperboard, Download, Film, Image as ImageIcon, RefreshCw, Send, Share2, Sparkles, Volume2, Wand2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "./Button";
import { Input } from "./Input";
import { Panel } from "./Panel";
import { Textarea } from "./Textarea";
import { postVideoOutline } from "../endpoints/admin/video_outline_POST.schema";
import { postVideoScenes } from "../endpoints/admin/video_scenes_POST.schema";
import { postVideoImage } from "../endpoints/admin/video_image_POST.schema";
import { postVideoUpload } from "../endpoints/admin/video_upload_POST.schema";
import { postVideoPublish } from "../endpoints/admin/video_publish_POST.schema";
import { buildSlideshowVideo, canBuildVideo, loadImage } from "../helpers/videoEncoder";
import { NEWS_CATEGORIES, NEWS_LABEL, type NewsCategory } from "../helpers/newsRules";
import { VIDEO_MINUTES, sceneCount, videoSettings, type VideoKind } from "../helpers/videoStudioRules";
import styles from "./AdminVideoStudio.module.css";

type Scene = { narration: string; imagePrompt: string; image?: string; drawing?: boolean };
type Plan = { title: string; look: string; scenes: Scene[] };

const secondsFor = (narration: string) => Math.min(45, Math.max(12, Math.round(narration.split(/\s+/).filter(Boolean).length / 2.4)));
const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;

// Admin: write a script with the assistant, draw a picture for every scene, build a captioned MP4 right here in the browser,
// then download it, share it to WhatsApp/Facebook, or post it to the Klassroot audience (the News page).
export const AdminVideoStudio = () => {
  const [kind, setKind] = useState<VideoKind>("educational");
  const [minutes, setMinutes] = useState<number>(2);
  const [topic, setTopic] = useState("");
  const [characters, setCharacters] = useState("");
  const [ideas, setIdeas] = useState("");
  const [tone, setTone] = useState("warm and clear");
  const [better, setBetter] = useState(false);

  const [plan, setPlan] = useState<Plan | null>(null);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState<"" | "script" | "pictures" | "video" | "post">("");
  const [credits, setCredits] = useState(0);
  const [progress, setProgress] = useState(0);
  const [videoBlob, setVideoBlob] = useState<Blob | null>(null);
  const [videoUrl, setVideoUrl] = useState("");
  const [postTitle, setPostTitle] = useState("");
  const [postBody, setPostBody] = useState("");
  const [postCategory, setPostCategory] = useState<NewsCategory>("news");
  const [postedUrl, setPostedUrl] = useState("");
  const cancel = useRef(false);

  const picturesDone = plan?.scenes.filter((s) => s.image).length ?? 0;
  const totalSeconds = useMemo(() => (plan ? plan.scenes.reduce((n, s) => n + secondsFor(s.narration), 0) : 0), [plan]);
  const estScenes = sceneCount(minutes);

  const updateScene = (i: number, patch: Partial<Scene>) =>
    setPlan((p) => (p ? { ...p, scenes: p.scenes.map((s, j) => (j === i ? { ...s, ...patch } : s)) } : p));

  const resetVideo = () => {
    if (videoUrl) URL.revokeObjectURL(videoUrl);
    setVideoBlob(null);
    setVideoUrl("");
    setPostedUrl("");
  };

  const writeScript = async () => {
    if (topic.trim().length < 5) return toast.error("Say what the video is about (at least 5 characters).");
    cancel.current = false;
    setBusy("script");
    resetVideo();
    setPlan(null);
    try {
      const brief = { kind, minutes, topic, characters, ideas, tone };
      setStatus("Planning the video…");
      const outline = await postVideoOutline(brief);
      const scenes: Scene[] = [];
      let recap = "";
      for (let i = 0; i < outline.sections.length; i++) {
        if (cancel.current) throw new Error("Stopped");
        setStatus(`Writing part ${i + 1} of ${outline.sections.length}: ${outline.sections[i].title}`);
        const r = await postVideoScenes({ ...brief, title: outline.title, look: outline.look, sections: outline.sections, index: i, recap });
        scenes.push(...r.scenes.map((s) => ({ narration: s.narration, imagePrompt: s.imagePrompt })));
        recap = r.scenes.slice(-2).map((s) => s.narration).join(" ").slice(-1400);
      }
      setPlan({ title: outline.title, look: outline.look, scenes });
      setPostTitle(outline.title);
      setPostBody(`${outline.title}\n\n${topic.trim()}`.slice(0, 4000));
      toast.success(`Script ready: ${scenes.length} scenes`);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy("");
      setStatus("");
    }
  };

  const drawOne = async (i: number, p: Plan) => {
    updateScene(i, { drawing: true });
    try {
      const r = await postVideoImage({ prompt: p.scenes[i].imagePrompt, look: p.look, better });
      setCredits((c) => c + r.credits);
      updateScene(i, { image: r.dataUrl, drawing: false });
      return true;
    } catch (e) {
      updateScene(i, { drawing: false });
      toast.error(`Picture ${i + 1}: ${(e as Error).message}`);
      return false;
    }
  };

  const drawAll = async () => {
    if (!plan) return;
    cancel.current = false;
    setBusy("pictures");
    resetVideo();
    const todo = plan.scenes.map((s, i) => (s.image ? -1 : i)).filter((i) => i >= 0);
    let done = 0;
    let failed = 0;
    let next = 0;
    const worker = async () => {
      while (!cancel.current && failed < 3) {
        const i = todo[next++];
        if (i === undefined) return;
        const ok = await drawOne(i, plan);
        if (ok) done++;
        else failed++;
        setStatus(`Drawing pictures… ${done + (plan.scenes.length - todo.length)} of ${plan.scenes.length}`);
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    setBusy("");
    setStatus("");
    if (failed >= 3) toast.error("Several pictures failed, so drawing stopped. Press the button again to continue.");
  };

  const build = async () => {
    if (!plan) return;
    if (!canBuildVideo()) return toast.error("This browser can't build videos. Use the latest Chrome or Edge.");
    if (plan.scenes.some((s) => !s.image)) return toast.error("Draw every picture first.");
    cancel.current = false;
    setBusy("video");
    setProgress(0);
    resetVideo();
    try {
      const imgs = await Promise.all(plan.scenes.map((s) => loadImage(s.image as string)));
      const cfg = videoSettings(Math.max(2, totalSeconds / 60));
      const blob = await buildSlideshowVideo({
        slides: plan.scenes.map((s, i) => ({ image: imgs[i], caption: s.narration, seconds: secondsFor(s.narration) })),
        width: cfg.width,
        height: cfg.height,
        fps: cfg.fps,
        bitrate: cfg.bitrate,
        onProgress: setProgress,
        isCancelled: () => cancel.current,
      });
      setVideoBlob(blob);
      setVideoUrl(URL.createObjectURL(blob));
      toast.success(`Video ready (${(blob.size / 1024 / 1024).toFixed(1)} MB)`);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy("");
    }
  };

  const safeName = (plan?.title || "klassroot-video").replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").slice(0, 60).toLowerCase() || "video";

  const download = () => {
    if (!videoUrl) return;
    const a = document.createElement("a");
    a.href = videoUrl;
    a.download = `${safeName}.mp4`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const shareFile = async () => {
    if (!videoBlob) return;
    const file = new File([videoBlob], `${safeName}.mp4`, { type: "video/mp4" });
    try {
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], title: plan?.title });
      else toast.message("Sharing a file isn't supported here. Download the video and attach it in WhatsApp or Facebook.");
    } catch {
      // the admin closed the share sheet
    }
  };

  const downloadScript = () => {
    if (!plan) return;
    const text = `${plan.title}\n\n` + plan.scenes.map((s, i) => `Scene ${i + 1}\nSay: ${s.narration}\nPicture: ${s.imagePrompt}\n`).join("\n");
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${safeName}-script.txt`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  };

  const speak = (text: string) => {
    if (!("speechSynthesis" in window)) return toast.error("This browser has no built-in voice.");
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(new SpeechSynthesisUtterance(text));
  };

  const post = async () => {
    if (!videoBlob) return;
    setBusy("post");
    try {
      const slot = await postVideoUpload({ sizeBytes: videoBlob.size });
      const put = await fetch(slot.presignedUrl, { method: "PUT", headers: slot.headers, body: videoBlob });
      if (!put.ok) throw new Error("The upload didn't finish. Check your internet and try again.");
      const r = await postVideoPublish({ videoKey: slot.videoKey, title: postTitle, body: postBody, category: postCategory });
      setPostedUrl(r.url);
      toast.success("Posted to the Klassroot audience (News page)");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy("");
    }
  };

  const shareText = encodeURIComponent(`${postTitle}\n${postedUrl.startsWith("http") ? postedUrl : window.location.origin + postedUrl}`);
  const absUrl = postedUrl.startsWith("http") ? postedUrl : `${typeof window !== "undefined" ? window.location.origin : ""}${postedUrl}`;

  return (
    <div className={styles.wrap}>
      <Panel
        title="Video studio"
        icon={Clapperboard}
        description="Give the assistant a topic, characters and ideas. It writes the script, draws a picture for every scene and builds a captioned video you can post to Klassroot or share on WhatsApp and Facebook."
      >
        <div className={styles.note}>
          What you get: a narrated-style slideshow video (AI pictures with slow zoom, and the script shown as captions). It is not live-action footage, and it has no spoken
          voice inside the file. Add a voice-over or music in WhatsApp status, CapCut or similar if you want one.
        </div>
        <div className={styles.grid}>
          <label className={styles.field}>
            <span>Type of video</span>
            <select className={styles.select} value={kind} onChange={(e) => setKind(e.target.value as VideoKind)} disabled={!!busy}>
              <option value="educational">Educational (teaches a topic)</option>
              <option value="campaign">Campaign (promotes something, ends with a call to action)</option>
            </select>
          </label>
          <label className={styles.field}>
            <span>Length</span>
            <select className={styles.select} value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} disabled={!!busy}>
              {VIDEO_MINUTES.map((m) => (
                <option key={m} value={m}>
                  {m} minutes (about {sceneCount(m)} pictures)
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className={styles.field}>
          <span>Topic ({topic.length}/300)</span>
          <Input value={topic} maxLength={300} onChange={(e) => setTopic(e.target.value)} placeholder="e.g. How to prepare for JAMB in 3 months" disabled={!!busy} />
        </label>
        <label className={styles.field}>
          <span>Characters ({characters.length}/800)</span>
          <Textarea value={characters} maxLength={800} onChange={(e) => setCharacters(e.target.value)} rows={3} placeholder="e.g. Amaka, a 17-year-old SS3 student; Mr Bello, her friendly maths teacher" disabled={!!busy} />
        </label>
        <label className={styles.field}>
          <span>Video ideas ({ideas.length}/1500)</span>
          <Textarea value={ideas} maxLength={1500} onChange={(e) => setIdeas(e.target.value)} rows={4} placeholder="Scenes, story, key points, message, call to action…" disabled={!!busy} />
        </label>
        <div className={styles.grid}>
          <label className={styles.field}>
            <span>Tone</span>
            <Input value={tone} maxLength={100} onChange={(e) => setTone(e.target.value)} disabled={!!busy} />
          </label>
          <label className={styles.check}>
            <input type="checkbox" checked={better} onChange={(e) => setBetter(e.target.checked)} disabled={!!busy} />
            <span>Better-quality pictures (about 3x the cost per picture)</span>
          </label>
        </div>
        <div className={styles.cost}>
          This will draw about <b>{estScenes}</b> pictures. Each costs Floot AI credits{credits > 0 ? ` (used so far this session: ${credits.toFixed(2)} credits)` : ""}. You see the script before any picture is drawn.
        </div>
        <div className={styles.row}>
          <Button disabled={!!busy} onClick={writeScript}>
            <Wand2 size={16} /> {busy === "script" ? "Writing…" : plan ? "Write a new script" : "Write the script"}
          </Button>
          {busy && (
            <Button variant="outline" onClick={() => (cancel.current = true)}>
              Stop
            </Button>
          )}
        </div>
        {status && <p className={styles.status}>{status}</p>}
      </Panel>

      {plan && (
        <Panel title={plan.title} icon={Film} tone="gold" description={`${plan.scenes.length} scenes · about ${fmt(totalSeconds)} · ${picturesDone}/${plan.scenes.length} pictures drawn`}>
          <p className={styles.look}>
            <b>Picture style:</b> {plan.look || "default"}
          </p>
          <div className={styles.row}>
            <Button disabled={!!busy || picturesDone === plan.scenes.length} onClick={drawAll}>
              <ImageIcon size={16} /> {busy === "pictures" ? "Drawing…" : picturesDone > 0 && picturesDone < plan.scenes.length ? "Draw the rest" : "Draw all pictures"}
            </Button>
            <Button variant="outline" disabled={!!busy} onClick={downloadScript}>
              <Download size={16} /> Script (.txt)
            </Button>
          </div>
          <ol className={styles.scenes}>
            {plan.scenes.map((s, i) => (
              <li key={i} className={styles.scene}>
                <div className={styles.thumb}>
                  {s.image ? <img src={s.image} alt={`Scene ${i + 1}`} /> : <span>{s.drawing ? "Drawing…" : "No picture yet"}</span>}
                </div>
                <div className={styles.sceneBody}>
                  <div className={styles.sceneHead}>
                    <b>Scene {i + 1}</b>
                    <span>{secondsFor(s.narration)}s</span>
                    <button type="button" className={styles.link} onClick={() => speak(s.narration)} title="Hear it with your browser's voice">
                      <Volume2 size={14} />
                    </button>
                  </div>
                  <Textarea
                    value={s.narration}
                    maxLength={900}
                    rows={3}
                    disabled={!!busy}
                    onChange={(e) => {
                      resetVideo();
                      updateScene(i, { narration: e.target.value });
                    }}
                  />
                  <Textarea
                    className={styles.promptBox}
                    value={s.imagePrompt}
                    maxLength={500}
                    rows={2}
                    disabled={!!busy}
                    onChange={(e) => updateScene(i, { imagePrompt: e.target.value })}
                  />
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!!busy || !!s.drawing}
                    onClick={async () => {
                      resetVideo();
                      updateScene(i, { image: undefined });
                      await drawOne(i, plan);
                    }}
                  >
                    <RefreshCw size={14} /> {s.image ? "Redraw" : "Draw"}
                  </Button>
                </div>
              </li>
            ))}
          </ol>
          <div className={styles.row}>
            <Button disabled={!!busy || picturesDone < plan.scenes.length} onClick={build}>
              <Sparkles size={16} /> {busy === "video" ? `Building video… ${Math.round(progress * 100)}%` : "Build the video"}
            </Button>
          </div>
          {busy === "video" && <p className={styles.status}>Keep this tab open. Long videos take a few minutes to build.</p>}
        </Panel>
      )}

      {videoUrl && videoBlob && (
        <Panel title="Your video" icon={Film} tone="green" description={`${(videoBlob.size / 1024 / 1024).toFixed(1)} MB · MP4`}>
          <video className={styles.video} src={videoUrl} controls playsInline />
          <div className={styles.row}>
            <Button onClick={download}>
              <Download size={16} /> Download MP4
            </Button>
            <Button variant="outline" onClick={shareFile}>
              <Share2 size={16} /> Share (WhatsApp, Facebook…)
            </Button>
          </div>
          <div className={styles.postBox}>
            <h4>Post to the Klassroot audience</h4>
            <label className={styles.field}>
              <span>Title ({postTitle.length}/140)</span>
              <Input value={postTitle} maxLength={140} onChange={(e) => setPostTitle(e.target.value)} disabled={busy === "post"} />
            </label>
            <label className={styles.field}>
              <span>Message ({postBody.length}/4000)</span>
              <Textarea value={postBody} maxLength={4000} rows={4} onChange={(e) => setPostBody(e.target.value)} disabled={busy === "post"} />
            </label>
            <label className={styles.field}>
              <span>Label</span>
              <select className={styles.select} value={postCategory} onChange={(e) => setPostCategory(e.target.value as NewsCategory)} disabled={busy === "post"}>
                {NEWS_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {NEWS_LABEL[c]}
                  </option>
                ))}
              </select>
            </label>
            <div className={styles.row}>
              <Button disabled={busy === "post" || !!postedUrl} onClick={post}>
                <Send size={16} /> {busy === "post" ? "Posting…" : postedUrl ? "Posted" : "Post to News"}
              </Button>
              {postedUrl && (
                <>
                  <a className={styles.shareLink} href={`https://wa.me/?text=${shareText}`} target="_blank" rel="noreferrer">
                    Share link on WhatsApp
                  </a>
                  <a className={styles.shareLink} href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(absUrl)}`} target="_blank" rel="noreferrer">
                    Share link on Facebook
                  </a>
                </>
              )}
            </div>
          </div>
        </Panel>
      )}
    </div>
  );
};
