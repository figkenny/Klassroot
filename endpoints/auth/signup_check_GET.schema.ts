import superjson from "superjson";

export type OutputType = { question: string; token: string };

// A fresh "2 + 5" style question for the sign-up form.
export const getSignupCheck = async (): Promise<OutputType> => {
  const result = await fetch(`/_api/auth/signup_check`, { method: "GET", credentials: "include" });
  if (!result.ok) throw new Error("Could not load the security question. Please refresh.");
  return superjson.parse<OutputType>(await result.text());
};
