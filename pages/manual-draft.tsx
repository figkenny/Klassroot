import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Helmet } from "react-helmet";
import { PenLine, ArrowLeft } from "lucide-react";
import { Button } from "../components/Button";
import { Input } from "../components/Input";
import { Textarea } from "../components/Textarea";
import { PostToClass } from "../components/PostToClass";
import styles from "./manual-draft.module.css";

export default function ManualDraftPage() {
  const navigate = useNavigate();
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");

  return (
    <div className={styles.page}>
      <Helmet>
        <title>Manual Draft | Klassroot</title>
      </Helmet>

      <div className={styles.header}>
        <Button variant="ghost" onClick={() => navigate(-1)}>
          <ArrowLeft size={16} style={{ marginRight: "8px" }} /> Back
        </Button>
        <h1 className={styles.title}>
          <PenLine size={24} style={{ marginRight: "8px" }} /> 
          Create Manual Draft
        </h1>
        <p className={styles.subtitle}>
          Type or paste your lesson, classwork, test, or homework below. When you are ready, click "Post to a classroom" to send it to your students.
        </p>
      </div>

      <div className={styles.formContainer}>
        <div className={styles.inputGroup}>
          <label className={styles.label}>Title</label>
          <Input
            placeholder="e.g. Quadratic equations: Test 1"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </div>

        <div className={styles.inputGroup}>
          <label className={styles.label}>Content</label>
          <Textarea
            rows={15}
            placeholder="Write the lesson, instructions, a link or an announcement here..."
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </div>

        <div className={styles.actions}>
          {/* This renders the PostToClass component which handles sending to the database */}
          <PostToClass title={title} body={text} disabled={!title.trim() || !text.trim()} />
        </div>
      </div>
    </div>
  );
}
