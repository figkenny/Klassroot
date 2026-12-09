import { useState } from "react";
import { PenLine, Sparkles } from "lucide-react";
import { Button } from "./Button";
import { Input } from "./Input";
import { Textarea } from "./Textarea";
import { AiAssistant } from "./AiAssistant";
import { PostToClass } from "./PostToClass";

type Props = {
  classId: number;
  defaultSubject?: string;
  subjects?: string[];
  topics?: string[];
  onDone: () => void;
  onCancel: () => void;
};

export const ClassroomComposer = ({ classId, defaultSubject, onDone, onCancel }: Props) => {
  // 1. Toggle State (Defaults to Manual so you can just type)
  const [draftMode, setDraftMode] = useState<"manual" | "ai">("manual");
  
  // 2. Manual State
  const [manualTitle, setManualTitle] = useState("");
  const [manualText, setManualText] = useState("");

  return (
    <div style={{ background: "white", borderRadius: "12px", padding: "20px", border: "1px solid #e5e7eb" }}>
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

          <div>
            <label style={{ fontSize: "0.85rem", fontWeight: 600, marginBottom: "4px", display: "block" }}>Title</label>
            <Input 
              placeholder="Title, e.g. Quadratic equations: Test 1" 
              value={manualTitle} 
              onChange={(e) => setManualTitle(e.target.value)} 
            />
          </div>

          <div style={{ display: "flex", gap: "8px" }}>
             <div style={{ flex: 1 }}>
               <label style={{ fontSize: "0.85rem", fontWeight: 600, marginBottom: "4px", display: "block" }}>Subject</label>
               <Input value={defaultSubject || ""} disabled />
             </div>
             <div style={{ flex: 1 }}>
               <label style={{ fontSize: "0.85rem", fontWeight: 600, marginBottom: "4px", display: "block" }}>Topic</label>
               <Input placeholder="Topic, e.g. Algebra" />
             </div>
          </div>
          
          <div>
            <label style={{ fontSize: "0.85rem", fontWeight: 600, marginBottom: "4px", display: "block" }}>Content</label>
            <Textarea 
              rows={10} 
              placeholder="Write the lesson, instructions, a link or an announcement. Leave a blank line between paragraphs..." 
              value={manualText} 
              onChange={(e) => setManualText(e.target.value)} 
            />
          </div>
          
          <div style={{ display: "flex", gap: "8px", marginTop: "10px" }}>
            {/* PostToClass handles the actual saving to your database */}
            <PostToClass title={manualTitle} body={manualText} />
            <Button variant="outline" onClick={onCancel}>Cancel</Button>
          </div>
        </div>
      )}

      {/* --- AI ASSISTANT UI --- */}
      {draftMode === "ai" && (
        <div>
          <AiAssistant /> 
          <div style={{ marginTop: "16px" }}>
            <Button variant="outline" onClick={onCancel}>Cancel</Button>
          </div>
        </div>
      )}
    </div>
  );
};
