// adapt this to the database schema and helpers if necessary
import { db } from "../../helpers/db";
import { schema } from "./register_with_password_POST.schema";
import { randomBytes } from "crypto";
import {
  setServerSession,
  SessionExpirationSeconds,
} from "../../helpers/getSetServerSession";
import { generatePasswordHash } from "../../helpers/generatePasswordHash";
import { parseReferralCode } from "../../helpers/referralCode";
import superjson from "superjson";
import { checkSignupAnswer } from "../../helpers/signupCheck";

export async function handle(request: Request) {
  try {
    const json = superjson.parse(await request.text());
    const { email: rawEmail, password, displayName, accountType, referralCode, checkToken, checkAnswer } = schema.parse(json);
    // Bots can't sign up without answering the simple sum
    const check = checkSignupAnswer(checkToken, checkAnswer);
    if (check !== "ok") {
      const message =
        check === "missing"
          ? "Please answer the security question (for example 2 + 5). If you don't see it, refresh the page or update the app."
          : check === "expired"
            ? "The security question expired. Please answer the new one."
            : "That answer is wrong. Please try the new question.";
      return new Response(superjson.stringify({ message }), { status: 400, headers: { "Content-Type": "application/json" } });
    }
    // One account per address: emails are stored and compared in lowercase.
    const email = rawEmail.trim().toLowerCase();

    // Check if email already exists
    const existingUser = await db
      .selectFrom("users")
      .select("id")
      .where((eb) => eb.fn("lower", [eb.ref("email")]), "=", email)
      .limit(1)
      .execute();

    if (existingUser.length > 0) {
      return new Response(
        superjson.stringify({ message: "email already in use" }),
        {
          status: 409,
          headers: {
            "Content-Type": "application/json",
          },
        }
      );
    }

    const passwordHash = await generatePasswordHash(password);

    // Create new user
    const newUser = await db.transaction().execute(async (trx) => {
      // Insert the user
      const [user] = await trx
        .insertInto("users")
        .values({
          email,
          displayName,
          role: "user", // Default role
          accountType,
        })
        .returning(["id", "email", "displayName", "createdAt"])
        .execute();

      // Store the password hash in another table
      await trx
        .insertInto("userPasswords")
        .values({
          userId: user.id,
          passwordHash,
        })
        .execute();

      // Optional invite code: invalid or unknown codes are ignored, never block sign-up
      const referrerId = referralCode ? parseReferralCode(referralCode) : null;
      if (referrerId && referrerId !== user.id) {
        const referrer = await trx.selectFrom("users").select("id").where("id", "=", referrerId).executeTakeFirst();
        if (referrer) {
          await trx
            .insertInto("referrals")
            .values({ referrerId: referrer.id, referredId: user.id })
            .onConflict((oc) => oc.column("referredId").doNothing())
            .execute();
        }
      }

      return user;
    });

    // Create a new session
    const sessionId = randomBytes(32).toString("hex");
    const now = new Date();
    const expiresAt = new Date(now.getTime() + SessionExpirationSeconds * 1000);

    await db
      .insertInto("sessions")
      .values({
        id: sessionId,
        userId: newUser.id,
        createdAt: now,
        lastAccessed: now,
        expiresAt,
      })
      .execute();

    // Create response with user data
    const response = new Response(
      superjson.stringify({
        user: {
          ...newUser,
          role: "user" as const,
        },
      }),
      {
        headers: {
          "Content-Type": "application/json",
        },
      }
    );

    // Set session cookie
    await setServerSession(response, {
      id: sessionId,
      createdAt: now.getTime(),
      lastAccessed: now.getTime(),
    });

    return response;
  } catch (error: unknown) {
    console.error("Registration error:", error);
    const errorMessage =
      error instanceof Error ? error.message : "Registration failed";
    return new Response(
      superjson.stringify({ message: errorMessage }),
      {
        status: 400,
        headers: {
          "Content-Type": "application/json",
        },
      }
    );
  }
}
