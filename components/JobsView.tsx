import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Briefcase } from "lucide-react";
import { Badge } from "./Badge";
import { Button } from "./Button";
import { Input } from "./Input";
import { JobDetail } from "./JobDetail";
import { PostJobForm } from "./PostJobForm";
import { ServicesView } from "./ServicesView";
import { Skeleton } from "./Skeleton";
import { useDebounce } from "../helpers/useDebounce";
import { formatNaira } from "../helpers/formatNaira";
import { JOB_CATEGORIES, formatHours } from "../helpers/jobRules";
import { getJobs, type JobCard } from "../endpoints/jobs/list_GET.schema";
import { getMyJobs } from "../endpoints/jobs/mine_GET.schema";
import styles from "./Jobs.module.css";

const STATUS_LABEL: Record<string, string> = {
  open: "Open", assigned: "In progress", submitted: "Delivered", paid: "Paid", disputed: "In dispute", refunded: "Refunded", cancelled: "Cancelled",
};

const Card = ({ job, onOpen, you }: { job: JobCard; onOpen: (id: number) => void; you?: "poster" | "worker" }) => (
  <button type="button" className={`${styles.card} ${styles.clickable}`} onClick={() => onOpen(job.id)}>
    <div className={styles.row}>
      <Badge variant="secondary">{job.category}</Badge>
      {job.status !== "open" && <Badge variant={job.status === "paid" ? "success" : job.status === "disputed" ? "destructive" : "outline"}>{STATUS_LABEL[job.status] ?? job.status}</Badge>}
      <span className={styles.spacer} />
      <span className={styles.price}>{formatNaira(job.priceKobo)}</span>
    </div>
    <h4 className={styles.title}>{job.title}</h4>
    <span className={styles.muted}>
      {you === "worker" ? `From ${job.posterName}` : you === "poster" && job.workerName ? `Worker: ${job.workerName}` : `By ${job.posterName}`}
      {job.status === "open" ? ` · ${job.bidCount} offer${job.bidCount === 1 ? "" : "s"}` : ""}
      {job.myBidHours ? ` · your offer: ${formatHours(job.myBidHours)}` : ""}
      {job.neededBy && job.status === "open" ? ` · needed by ${new Date(job.neededBy).toLocaleDateString([], { day: "numeric", month: "short" })}` : ""}
    </span>
  </button>
);

type Section = "browse" | "mine" | "post" | "services" | "offer";

// The Jobs marketplace: post work you need done, or find work you can do and get paid for it.
export const JobsView = () => {
  const [section, setSection] = useState<Section>("browse");
  const [openId, setOpenId] = useState<number | null>(null);
  const [category, setCategory] = useState("");
  const [text, setText] = useState("");
  const [page, setPage] = useState(0);
  const q = useDebounce(text, 350);

  const browse = useQuery({
    queryKey: ["jobs", "list", category, q, page],
    queryFn: () => getJobs({ category: category || undefined, q: q || undefined, page }),
    enabled: section === "browse" && openId === null,
  });
  const mine = useQuery({ queryKey: ["jobs", "mine"], queryFn: getMyJobs, enabled: section === "mine" && openId === null });

  if (openId !== null) return <JobDetail jobId={openId} onBack={() => setOpenId(null)} />;

  return (
    <div className={styles.wrap}>
      <div className={styles.hero}>
        <h2><Briefcase size={20} style={{ verticalAlign: "-3px" }} /> Jobs</h2>
        <p>Need typing, data entry or help with an assignment? Post it with your price. Good at it? Send an offer and earn. Payment is held safely until the work is approved.</p>
        <div className={`${styles.chips} ${styles.heroChips}`}>
          {([["browse", "Find work"], ["post", "Post a job"], ["services", "Hire a service"], ["offer", "Offer a service"], ["mine", "My jobs"]] as const).map(([k, label]) => (
            <button key={k} type="button" className={`${styles.chip} ${section === k ? styles.chipOn : ""}`} onClick={() => setSection(k)}>{label}</button>
          ))}
        </div>
      </div>

      {(section === "services" || section === "offer") && (
        <ServicesView mode={section === "offer" ? "offer" : "browse"} onHired={(id) => { setSection("mine"); setOpenId(id); }} />
      )}

      {section === "post" && <PostJobForm onPosted={(id) => { setSection("mine"); setOpenId(id); }} />}

      {section === "browse" && (
        <>
          <div className={styles.filters}>
            <Input className={styles.grow} placeholder="Search jobs" value={text} onChange={(e) => { setText(e.target.value); setPage(0); }} />
            <select className={styles.select} value={category} onChange={(e) => { setCategory(e.target.value); setPage(0); }} aria-label="Category">
              <option value="">All categories</option>
              {JOB_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          {browse.isLoading && <Skeleton style={{ height: 120 }} />}
          {browse.error && <div className={styles.alert}>{(browse.error as Error).message}</div>}
          {browse.data && browse.data.jobs.length === 0 && <div className={styles.card}><span className={styles.muted}>No open jobs match. Check again soon, or post one yourself.</span></div>}
          <div className={styles.list}>
            {browse.data?.jobs.map((j) => <Card key={j.id} job={j} onOpen={setOpenId} />)}
          </div>
          {browse.data && (page > 0 || browse.data.hasMore) && (
            <div className={styles.row}>
              <Button size="sm" variant="outline" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>Previous</Button>
              <Button size="sm" variant="outline" disabled={!browse.data.hasMore} onClick={() => setPage((p) => p + 1)}>Next</Button>
            </div>
          )}
        </>
      )}

      {section === "mine" && (
        <>
          {mine.isLoading && <Skeleton style={{ height: 120 }} />}
          {mine.error && <div className={styles.alert}>{(mine.error as Error).message}</div>}
          {mine.data && (
            <>
              <div className={styles.money}>
                <div className={styles.moneyBox}><span className={styles.muted}>Earned from jobs</span><b>{formatNaira(mine.data.earnedKobo)}</b></div>
                <div className={styles.moneyBox}><span className={styles.muted}>Jobs I posted</span><b>{mine.data.posted.length}</b></div>
                <div className={styles.moneyBox}><span className={styles.muted}>Jobs I&apos;m doing or bid on</span><b>{mine.data.working.length}</b></div>
              </div>
              <strong>Work I am doing</strong>
              {mine.data.working.length === 0 && <span className={styles.muted}>Nothing yet. Open “Find work” and send an offer.</span>}
              <div className={styles.list}>{mine.data.working.map((j) => <Card key={j.id} job={j} onOpen={setOpenId} you="worker" />)}</div>
              <strong>Jobs I posted</strong>
              {mine.data.posted.length === 0 && <span className={styles.muted}>You haven&apos;t posted a job yet.</span>}
              <div className={styles.list}>{mine.data.posted.map((j) => <Card key={j.id} job={j} onOpen={setOpenId} you="poster" />)}</div>
            </>
          )}
        </>
      )}
    </div>
  );
};
