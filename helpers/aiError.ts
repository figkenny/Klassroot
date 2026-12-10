import { toast } from "sonner";
import { ZodError } from "zod";

export const aiErrorHandler = (setNotice: (message: string | null) => void) => (error: Error) => {
  const message = error instanceof ZodError
    ? error.issues.map((issue) => issue.message).join(". ")
    : error instanceof TypeError && /fetch|network/i.test(error.message)
      ? "Could not connect to the assistant. Check your connection and try again."
      : error.message.trim() || "The assistant couldn't finish that. Please try again.";
  setNotice(message);
  toast.error(message);
};
