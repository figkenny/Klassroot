import { useState } from "react";
import { Button } from "./Button";
import { Input } from "./Input";
import { Textarea } from "./Textarea";
import { AiAssistant } from "./AiAssistant";
import { PostToClass } from "./PostToClass";
import { PenLine, Sparkles } from "lucide-react";

// Assuming you pass classId and className as props
export const ClassroomComposer = ({ classId, className }: { classId: string, className: string }) => {
  // 1. The Toggle State
  const [draftMode, setDraftMode] = useState<"manual" | "ai">("manual");

  // 2. Manual State
  const [manualTitle, setManualTitle] = useState("");
  const [manualText, setManualText] = useState("");

  return (
    <div className="bg-white rounded-lg p-4 border border-gray-200">
      <h2 className="text-xl font-bold mb-4">New post for your class</h2>

      {/* --- THE TOGGLE --- */}
      <div className="flex gap-2 mb-6">
        <Button 
          variant={draftMode === "manual" ? "primary" : "outline"} 
          onClick={() => setDraftMode("manual")}
        >
          <PenLine size={16} className="mr-2" /> Manual Draft
        </Button>
        <Button 
          variant={draftMode === "ai" ? "primary" : "outline"} 
          onClick={() => setDraftMode("ai")}
        >
          <Sparkles size={16} className="mr-2" /> Tutor Assistant (AI)
        </Button>
      </div>

      {/* --- MANUAL DRAFTING UI --- */}
      {draftMode === "manual" && (
        <div className="flex flex-col gap-4">
          <Input 
            placeholder="Title, e.g. Quadratic equations: Test 1" 
            value={manualTitle} 
            onChange={(e) => setManualTitle(e.target.value)} 
          />
          <div className="flex gap-2">
             <Input value="MAT 101" disabled />
             <Input placeholder="Topic, e.g. Algebra" />
          </div>
          <Textarea 
            rows={10} 
            placeholder="Write the lesson, instructions, a link or an announcement..." 
            value={manualText} 
            onChange={(e) => setManualText(e.target.value)} 
          />
          <PostToClass title={manualTitle} body={manualText} />
        </div>
      )}

      {/* --- AI ASSISTANT UI --- */}
      {draftMode === "ai" && (
        <div>
          {/* This renders the AI box exactly like your screenshot */}
          <AiAssistant /> 
        </div>
      )}
    </div>
  );
};
