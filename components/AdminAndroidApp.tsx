import { useEffect, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Copy, Download, KeyRound, Smartphone } from "lucide-react";
import { toast } from "sonner";
import { Button } from "./Button";
import { Input } from "./Input";
import { Panel } from "./Panel";
import { ANDROID_APK_URL, ANDROID_APK_VERSION } from "../helpers/appDownload";
import { postAndroidKey, type OutputType } from "../endpoints/admin/android_key_POST.schema";
import styles from "./AdminAndroidApp.module.css";

const PACKAGE = "com.klassroot.www.twa";
const FINGERPRINT = "38:7D:C1:92:E3:B6:CA:CD:5A:CC:D6:F9:95:84:C1:47:C6:EC:B7:31:01:20:0A:D4:57:7E:30:42:5E:20:02:C8";

const copy = (text: string, label: string) => {
  navigator.clipboard?.writeText(text).then(() => toast.success(`${label} copied`), () => toast.error("Could not copy"));
};

// Admin: the Android app download and its signing key. The key opens only after the admin types their own password again.
export const AdminAndroidApp = () => {
  const [password, setPassword] = useState("");
  const [key, setKey] = useState<OutputType | null>(null);
  const reveal = useMutation({
    mutationFn: postAndroidKey,
    onSuccess: (r) => {
      setKey(r);
      setPassword("");
    },
    onError: (e: Error) => toast.error(e.name === "ZodError" ? "Enter your admin password" : e.message),
  });
  // the key hides itself again after 2 minutes
  useEffect(() => {
    if (!key) return;
    const t = setTimeout(() => setKey(null), 120_000);
    return () => clearTimeout(t);
  }, [key]);

  const download = () => {
    if (!key) return;
    const bytes = Uint8Array.from(atob(key.keystoreBase64), (c) => c.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([bytes], { type: "application/octet-stream" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "klassroot.keystore";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  };

  return (
    <div className={styles.wrap}>
      <Panel title="Android app">
        <p className={styles.muted}>
          People download it from <b>www.klassroot.com/app</b>. The app shows the website, so everything you publish appears in it straight away. A new APK is only needed to change the app's icon, name or version.
        </p>
        <div className={styles.row}>
          {ANDROID_APK_URL && (
            <Button asChild variant="outline" size="sm">
              <a href={ANDROID_APK_URL} download="Klassroot.apk"><Smartphone size={14} /> Download the APK{ANDROID_APK_VERSION ? ` (v${ANDROID_APK_VERSION})` : ""}</a>
            </Button>
          )}
          <Button asChild variant="outline" size="sm"><a href="/app" target="_blank" rel="noreferrer">Open the download page</a></Button>
        </div>
        <div className={styles.kv}><span>Package name</span><b>{PACKAGE}</b></div>
        <div className={styles.kv}><span>Signing certificate (SHA-256)</span><b>{FINGERPRINT}</b></div>
      </Panel>

      <Panel title="Signing key">
        <div className={styles.warn}>
          This key proves that updates to the Android app come from you. Keep a copy somewhere private (a password manager). Anyone who has it could publish fake updates, so never share it. If it is lost, people would have to uninstall and reinstall to update.
        </div>
        {!key ? (
          <form
            className={styles.wrap}
            onSubmit={(e) => {
              e.preventDefault();
              reveal.mutate({ password });
            }}
          >
            <Input type="password" autoComplete="current-password" placeholder="Type your admin password to open the key" value={password} onChange={(e) => setPassword(e.target.value)} aria-label="Your admin password" />
            <div><Button type="submit" disabled={reveal.isPending || !password}><KeyRound size={14} /> {reveal.isPending ? "Checking…" : "Show the signing key"}</Button></div>
            <p className={styles.muted}>Every time the key is opened (or a wrong password is tried) it is written to the audit log.</p>
          </form>
        ) : (
          <div className={styles.secret}>
            <span>Key alias</span><b>{key.alias}</b>
            <span>Store and key password</span><b>{key.storePassword}</b>
            <div className={styles.row}>
              <Button size="sm" variant="secondary" onClick={() => copy(key.storePassword, "Password")}><Copy size={14} /> Copy password</Button>
              <Button size="sm" variant="secondary" onClick={download}><Download size={14} /> Download klassroot.keystore</Button>
              <Button size="sm" variant="secondary" onClick={() => copy(key.keystoreBase64, "Key text")}><Copy size={14} /> Copy key as text</Button>
              <Button size="sm" variant="ghost" onClick={() => setKey(null)}>Hide</Button>
            </div>
            <span>The key hides itself again in 2 minutes.</span>
          </div>
        )}
      </Panel>
    </div>
  );
};