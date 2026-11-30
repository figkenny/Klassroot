import { HttpError } from "./HttpError";

// Carries the exact code Floot looks for when AI credits run out.
export class AiUnavailableError extends HttpError {
  code = "OUT_OF_CREDITS";
  constructor() {
    super(503, "AI features are temporarily unavailable. Please contact the app owner.");
  }
}