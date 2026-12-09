import { useState } from "react";
import { PenLine, Sparkles } from "lucide-react";
import { Button } from "./Button";
import { Input } from "./Input";
import { Textarea } from "./Textarea";
import { AiAssistant } from "./AiAssistant";
import { PostToClass } from "./PostToClass";
import styles from "./ClassroomComposer.module.css"; // Assuming you have this, if not, delete this line

// Define props to match what ClassroomBoard sends
type Props = {
  classId: number;
  topics: any[];
  onDone: () => void;
  onCancel: () => void;
};

export const ClassroomComposer = ({ classId, topics, onDone, onCancel }: Props) => {
  // 1. Toggle State (Defaults to Manual so the AI box is hidden initially)
  const [draftMode, setDraftMode] = useState<"manual" | "ai">("manual");
  
  // 2. State for the Manual Draft
  const [manualTitle, setManualTitle] = useState("");
  const [manualText, setManualText] = useState("");

  return (
    <div className={styles.card} style={{ background: "white", borderRadius: "8px", padding: "16px", border: "1px solid #e5e7eb" }}>
      <h2 style={{ fontSize: "1.25rem", fontWeight: "bold", marginBottom: "16px" }}>New post for your class</h2>

      {/* --- THE TOGGLE --- */}
      <div style={{ display: "flex", gap: "8px", marginBottom: "24px", borderBottom: "1px solid #f3f4f6", paddingBottom: "16px" }}>
        <Button 
          variant={draftMode === "manual" ? "primary" : "outline"} 
          onClick={() => setDraftMode("manual")}
        >
          <PenLine size={16} style={{ marginRight: "8px" }} /> Manual Draft
        </Button>
        <Button 
          variant={draftMode === "ai" ? "primary" : "outline"} 
          onClick={() => setDraftMode("ai")}
        >
          <Sparkles size={16} style={{ marginRight: "8px" }} /> Tutor Assistant (AI)
        </Button>
      </div>

      {/* --- MANUAL DRAFTING UI --- */}
      {draftMode === "manual" && (
        <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
            <Button variant="outline" size="sm">Lesson</Button>
            <Button variant="outline" size="sm">Classwork</Button>
            <Button variant="outline" size="sm">Test</Button>
            <Button variant="outline" size="sm">Homework</Button>
            <Button variant="outline" size="sm">Announcement</Button>
          </div>

          <Input 
            placeholder="Title, e.g. Quadratic equations: Test 1" 
            value={manualTitle} 
            onChange={(e) => setManualTitle(e.target.value)} 
          />
          
          <div style={{ display: "flex", gap: "8px" }}>
             <Input value="MAT 101" disabled />
             <Input placeholder="Topic, e.g. Algebra" />
          </div>
          
          <Textarea 
            rows={10} 
            placeholder="Write the lesson, instructions, a link or an announcement. Leave a blank line between paragraphs..." 
            value={manualText} 
            onChange={(e) => setManualText(e.target.value)} 
          />
          
          {/* This renders the PostToClass button from your other file */}
          <div style={{ marginTop: "10px" }}>
            <PostToClass title={manualTitle} body={manualText} />
          </div>
          
          <div style={{ marginTop: "10px" }}>
            <Button variant="outline" onClick={onCancel}>Cancel</Button>
          </div>
        </div>
      )}

      {/* --- AI ASSISTANT UI --- */}
      {draftMode === "ai" && (
        <div>
          {/* Since AiAssistant doesn't take props right now, we render it directly. 
              When the AI finishes, they can click "Post to classroom" which will handle the posting. */}
          <AiAssistant /> 
          
          <div style={{ marginTop: "16px" }}>
            <Button variant="outline" onClick={onCancel}>Cancel</Button>
          </div>
        </div>
      )}
    </div>
  );
};
