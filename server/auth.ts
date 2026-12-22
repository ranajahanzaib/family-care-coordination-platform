import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { magicLink } from "better-auth/plugins";
import { drizzle } from "drizzle-orm/d1";
import { authAccount, authSession, authUser, authVerification } from "./schema";
const developmentSecret = crypto.randomUUID() + crypto.randomUUID();
export type AuthEnv = {
  DB: D1Database;
  MODE: string;
  EMAIL_API_KEY?: string;
  EMAIL_FROM?: string;
  AUTH_SECRET?: string;
};
export function createAuth(
  env: AuthEnv,
  origin: string,
  onLink?: (url: string) => void,
) {
  if (env.MODE !== "demo" && (!env.AUTH_SECRET || env.AUTH_SECRET.length < 32))
    throw new Error("A production authentication secret is required");
  return betterAuth({
    baseURL: origin,
    secret:
      env.AUTH_SECRET || (env.MODE === "demo" ? developmentSecret : undefined),
    database: drizzleAdapter(drizzle(env.DB), {
      provider: "sqlite",
      schema: {
        user: authUser,
        session: authSession,
        account: authAccount,
        verification: authVerification,
      },
    }),
    plugins: [
      magicLink({
        sendMagicLink: async ({ email, url }) => {
          if (env.MODE === "demo") {
            onLink?.(url);
            return;
          }
          if (!env.EMAIL_API_KEY || !env.EMAIL_FROM)
            throw new Error("Email provider unavailable");
          const response = await fetch("https://api.resend.com/emails", {
            method: "POST",
            headers: {
              Authorization: "Bearer " + env.EMAIL_API_KEY,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              from: env.EMAIL_FROM,
              to: email,
              subject: "Your sign-in link",
              text: url,
            }),
          });
          if (!response.ok) throw new Error("Email delivery failed");
        },
      }),
    ],
  });
}
