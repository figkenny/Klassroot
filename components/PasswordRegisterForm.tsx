import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import * as z from "zod";
import {
  Form,
  FormControl,
  FormItem,
  FormLabel,
  FormMessage,
  FormDescription,
  useForm,
} from "./Form";
import { Input } from "./Input";
import { Button } from "./Button";
import { Spinner } from "./Spinner";
import styles from "./PasswordRegisterForm.module.css";
import { useAuth } from "../helpers/useAuth";
import { getSignupCheck } from "../endpoints/auth/signup_check_GET.schema";
import {
  schema,
  postRegister,
} from "../endpoints/auth/register_with_password_POST.schema";

export type RegisterFormData = z.infer<typeof schema>;

interface PasswordRegisterFormProps {
  className?: string;
  defaultValues?: Partial<RegisterFormData>;
  // when the code arrived with an invite link, show it but don't let it be edited
  lockReferral?: boolean;
}

export const PasswordRegisterForm: React.FC<PasswordRegisterFormProps> = ({
  className,
  defaultValues,
  lockReferral = false,
}) => {
  const locked = lockReferral && !!defaultValues?.referralCode;
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { onLogin } = useAuth();
  const navigate = useNavigate();
  // "2 + 5" style question that keeps bots out
  const [check, setCheck] = useState<{ question: string; token: string } | null>(null);
  const [answer, setAnswer] = useState("");
  const loadCheck = React.useCallback(() => {
    setAnswer("");
    getSignupCheck().then(setCheck).catch(() => setCheck(null));
  }, []);
  React.useEffect(() => {
    loadCheck();
  }, [loadCheck]);

  const form = useForm({
    schema,
    defaultValues: defaultValues || {
      email: "",
      password: "",
      displayName: "",
      accountType: "worker",
      referralCode: "",
    },
  });

  const handleSubmit = async (data: z.infer<typeof schema>) => {
    setError(null);
    setIsLoading(true);

    try {
      const result = await postRegister({ ...data, checkToken: check?.token, checkAnswer: answer });
      console.log("Registration successful for:", data.email);
      onLogin(result.user);
      navigate("/");
    } catch (err) {
      console.error("Registration error:", err);

      if (err instanceof Error) {
        const errorMessage = err.message;

        if (errorMessage.includes("Email already in use")) {
          setError(
            "This email is already registered. Please try logging in instead."
          );
        } else if (errorMessage.toLowerCase().includes("display name")) {
          setError("Please provide a valid display name that isn't empty.");
        } else if (
          errorMessage.includes("display") ||
          errorMessage.includes("name")
        ) {
          setError("Please check your display name: " + errorMessage);
        } else {
          setError(errorMessage || "Registration failed. Please try again.");
        }
      } else {
        console.log("Unknown error type:", err);
        setError("Registration failed. Please try again.");
      }
      loadCheck(); // a new question for the next try
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Form {...form}>
      {error && <div className={styles.errorMessage}>{error}</div>}
      <form
        onSubmit={form.handleSubmit((data) =>
          handleSubmit(data as z.infer<typeof schema>)
        )}
        className={`${styles.form} ${className || ""}`}
      >
        <FormItem name="email">
          <FormLabel>Email</FormLabel>
          <FormControl>
            <Input
              placeholder="your@email.com"
              value={form.values.email || ""}
              onChange={(e) =>
                form.setValues((prev: any) => ({
                  ...prev,
                  email: e.target.value,
                }))
              }
            />
          </FormControl>
          <FormMessage />
        </FormItem>

        <FormItem name="displayName">
          <FormLabel>Display Name</FormLabel>
          <FormControl>
            <Input
              id="register-display-name"
              placeholder="Your Name"
              value={form.values.displayName || ""}
              onChange={(e) =>
                form.setValues((prev: any) => ({
                  ...prev,
                  displayName: e.target.value,
                }))
              }
            />
          </FormControl>
          <FormDescription>
            Spaces, emojis, and special characters are all allowed
          </FormDescription>
          <FormMessage />
        </FormItem>

        <FormItem name="password">
          <FormLabel>Password</FormLabel>
          <FormControl>
            <Input
              type="password"
              placeholder="••••••••"
              value={form.values.password || ""}
              onChange={(e) =>
                form.setValues((prev: any) => ({
                  ...prev,
                  password: e.target.value,
                }))
              }
            />
          </FormControl>
          <FormDescription>
            At least 8 characters with uppercase, lowercase, and number
          </FormDescription>
          <FormMessage />
        </FormItem>

        <FormItem name="referralCode">
          <FormLabel>{locked ? "Referral code" : "Referral code (optional)"}</FormLabel>
          <FormControl>
            <Input
              placeholder="e.g. JA3H"
              value={form.values.referralCode || ""}
              readOnly={locked}
              aria-readonly={locked}
              style={locked ? { fontWeight: 800, letterSpacing: "0.1em", background: "var(--muted)", cursor: "not-allowed" } : undefined}
              onChange={(e) =>
                form.setValues((prev: any) => ({
                  ...prev,
                  referralCode: e.target.value.toUpperCase(),
                }))
              }
            />
          </FormControl>
          {locked && <FormDescription>This code came from your invite link and is locked, so it can't be deleted by mistake.</FormDescription>}
          <FormMessage />
        </FormItem>

        <div className={styles.check}>
          <label htmlFor="register-check" className={styles.checkLabel}>
            Security question: what is {check ? check.question : "…"} ?
          </label>
          <Input
            id="register-check"
            inputMode="numeric"
            autoComplete="off"
            placeholder="Your answer"
            maxLength={3}
            value={answer}
            onChange={(e) => setAnswer(e.target.value.replace(/[^0-9]/g, ""))}
          />
        </div>

        <Button
          type="submit"
          disabled={isLoading || !check || !answer.trim()}
          className={styles.submitButton}
        >
          {isLoading ? (
            <>
              <Spinner size="sm" /> Creating Account...
            </>
          ) : (
            "Create Account"
          )}
        </Button>
      </form>
    </Form>
  );
};
