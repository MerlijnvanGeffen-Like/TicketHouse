import { EVENT } from "@/lib/event";

export type EmailConfig =
  | { ready: true; from: string }
  | { ready: false; error: string };

/** Validates Resend env before sending. */
export function getEmailConfig(): EmailConfig {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) {
    return {
      ready: false,
      error: "RESEND_API_KEY is not set. Add it to .env.local and restart the dev server.",
    };
  }

  const from =
    process.env.EMAIL_FROM?.trim() ||
    `${EVENT.title} <onboarding@resend.dev>`;

  if (!from.includes("@")) {
    return {
      ready: false,
      error: "EMAIL_FROM is invalid. Use a format like: House Warming <tickets@yourdomain.com>",
    };
  }

  return { ready: true, from };
}
