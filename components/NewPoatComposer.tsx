import { useState } from "react";
import { PenLine, Sparkles } from "lucide-react";
import { Button } from "./Button";
import { Input } from "./Input";
import { Textarea } from "./Textarea";
import { AiAssistant } from "./AiAssistant"; // Your existing AI component
import { PostToClass } from "./PostToClass"; // The file you just shared

export const NewPostComposer = ({ classId, className }: { classId: string, className: string }) => {
  // 1. Toggle State (Defaults to Manual)
  const [draftMode, setDraftMode] = useState<"manual" | "ai">("manual");
  
  // 2. State for the Manual Draft
  const [manualTitle, setManualTitle] = useState("");
  const [manualText, setManualText] = useState("");

  return (
    <div className="bg-white rounded-lg p-4 border border-gray-200 shadow-sm">
      <h2 className="text-xl font-bold mb-4">New post for your class</h2>

      {/* --- THE TOGGLE --- */}
      <div className="flex gap-2 mb-6 border-b border-gray-100 pb-4">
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
          <div className="flex gap-2">
            <Button variant="outline" size="sm">Lesson</Button>
            <Button variant="outline" size="sm">Classwork</Button>
            <Button variant="outline" size="sm">Test</Button>
            <Button variant="outline" size="sm">Homework</Button>
          </div>

          <Input 
            placeholder="Title, e.g. Quadratic equations: Test 1" 
            value={manualTitle} 
            onChange={(e) => setManualTitle(e.target.value)} 
          />
          <div className="flex gap-2">
             <Input value={className} disabled />
             <Input placeholder="Topic, e.g. Algebra" />
          </div>
          
          <Textarea 
            rows={10} 
            placeholder="Write the lesson, instructions, a link or an announcement. Leave a blank line between paragraphs..." 
            value={manualText} 
            onChange={(e) => setManualText(e.target.value)} 
          />
          
          {/* This renders the PostToClass component you just shared */}
          <PostToClass title={manualTitle} body={manualText} />
        </div>
      )}

      {/* --- AI ASSISTANT UI --- */}
      {draftMode === "ai" && (
        <div>
          {/* This renders your existing AiAssistant component */}
          <AiAssistant /> 
        </div>
      )}
    </div>
  );
};
