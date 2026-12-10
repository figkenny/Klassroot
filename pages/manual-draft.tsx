import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Helmet } from "react-helmet";
import { PenLine, ArrowLeft } from "lucide-react";
import { Button } from "../components/Button";
import { Input } from "../components/Input";
import { Textarea } from "../components/Textarea";
import { PostToClass } from "../components/PostToClass";
import { MAX_LESSON_CHARS } from "../helpers/lessonFormat";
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
          <label className={styles.label} htmlFor="manual-draft-title">Title</label>
          <Input
            id="manual-draft-title"
            placeholder="e.g. Quadratic equations: Test 1"
            maxLength={120}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </div>

        <div className={styles.inputGroup}>
          <label className={styles.label} htmlFor="manual-draft-content">Content</label>
          <Textarea
            id="manual-draft-content"
            rows={15}
            maxLength={MAX_LESSON_CHARS}
            placeholder="Write the lesson, instructions, a link or an announcement here..."
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </div>

        <div className={styles.actions}>
          <PostToClass title={title} body={text} disabled={!title.trim() || !text.trim()} />
        </div>
      </div>
    </div>
  );
}
