import { Helmet } from "react-helmet";
import { Link } from "react-router-dom";
import { Download, Smartphone } from "lucide-react";
import { toast } from "sonner";
import { BrandMark } from "../components/BrandMark";
import { Button } from "../components/Button";
import { SiteFooter } from "../components/SiteFooter";
import { ANDROID_APK_URL, ANDROID_APK_VERSION } from "../helpers/appDownload";
import { useInstallPrompt } from "../helpers/installPrompt";
import { useAuth } from "../helpers/useAuth";
import styles from "./app.module.css";

// "Get the app": install Klassroot on a phone from the browser, or download the Android app file.
export default function GetAppPage() {
  const { canInstall, installed, install } = useInstallPrompt();
  const { authState } = useAuth();
  return (
    <div>
      <div className={styles.page}>
        <Helmet>
          <title>Get the Klassroot app | Klassroot</title>
          <meta name="description" content="Install Klassroot on your phone: add it to your home screen or download the Android app." />
        </Helmet>
        <div className={styles.top}>
          <Link to="/" className={styles.brand}><BrandMark /></Link>
          {authState.type === "authenticated" ? (
            <Button asChild variant="outline" size="sm"><Link to="/dashboard">My dashboard</Link></Button>
          ) : (
            <Button asChild variant="outline" size="sm"><Link to="/login">Log in</Link></Button>
          )}
        </div>
        <div className={styles.hero}>
          <h1 className={styles.title}>Get Klassroot on your phone</h1>
          <p className={styles.lead}>Open Klassroot from your home screen like any other app, with your classes, courses and quizzes one tap away.</p>
        </div>

        {ANDROID_APK_URL && (
          <div className={styles.card}>
            <h2 className={styles.h2}><Smartphone size={18} /> Android app (APK){ANDROID_APK_VERSION ? ` · version ${ANDROID_APK_VERSION}` : ""}</h2>
            <div className={styles.row}>
              <Button asChild><a href={ANDROID_APK_URL} download="Klassroot.apk"><Download size={16} /> Download for Android</a></Button>
            </div>
            <ol className={styles.steps}>
              <li>Tap <b>Download for Android</b> and open the file when it finishes.</li>
              <li>If your phone asks, allow <b>Install unknown apps</b> for your browser (Settings → Apps → Special access).</li>
              <li>Tap <b>Install</b>. If Google Play Protect shows a warning, tap <b>More details → Install anyway</b>.</li>
            </ol>
            <p className={styles.note}>This app is downloaded from our website, not from the Play Store, so Android shows an extra safety message. Only install it from www.klassroot.com.</p>
          </div>
        )}

        <div className={styles.card}>
          <h2 className={styles.h2}>Add Klassroot to your home screen</h2>
          {installed ? (
            <p className={styles.muted}>Klassroot is already installed on this device.</p>
          ) : canInstall ? (
            <Button onClick={async () => ((await install()) ? toast.success("Klassroot was added to your phone.") : toast("Not installed"))}>Install Klassroot</Button>
          ) : (
            <p className={styles.muted}>Follow the steps for your phone below.</p>
          )}
          <strong>Android (Chrome)</strong>
          <ol className={styles.steps}>
            <li>Open <b>www.klassroot.com</b> in Chrome.</li>
            <li>Tap the menu <b>⋮</b> at the top right.</li>
            <li>Tap <b>Install app</b> (or <b>Add to Home screen</b>), then <b>Install</b>.</li>
          </ol>
          <strong>iPhone (Safari)</strong>
          <ol className={styles.steps}>
            <li>Open <b>www.klassroot.com</b> in Safari.</li>
            <li>Tap the <b>Share</b> button.</li>
            <li>Scroll down and tap <b>Add to Home Screen</b>, then <b>Add</b>.</li>
          </ol>
        </div>
      </div>
      <SiteFooter />
    </div>
  );
}