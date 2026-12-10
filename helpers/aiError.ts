import { toast } from "sonner";
import { ZodError } from "zod";

// Turns any thrown value into a sentence fit to show a tutor (never raw JSON).
export const errorMessage = (error: Error, fallback = "The assistant couldn't finish that. Please try again.") =>
  error instanceof ZodError
    ? error.issues.map((issue) => issue.message).join(". ")
    : error instanceof TypeError && /fetch|network/i.test(error.message)
      ? "Could not connect to the assistant. Check your connection and try again."
      : error.message.trim() || fallback;

export const aiErrorHandler = (setNotice: (message: string | null) => void) => (error: Error) => {
  const message = errorMessage(error);
  setNotice(message);
  toast.error(message);
};
