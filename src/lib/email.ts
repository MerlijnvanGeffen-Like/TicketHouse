import { Resend } from "resend";
import { EVENT } from "@/lib/event";
import { qrToPngBuffer } from "@/lib/qr";
import { getSiteUrl } from "@/lib/site-url";
import { getEmailConfig } from "@/lib/email/config";
import { inlineImageAttachment } from "@/lib/email/attachments";
import { getEmailLogoAttachment } from "@/lib/email/logo";
import {
  emailBodyText,
  emailEyebrow,
  emailFooterText,
  emailHeading,
  emailLayout,
  emailMetaRow,
  emailPanel,
  emailTicketCard,
  escapeHtml,
} from "@/lib/email/templates";

function getResend() {
  const config = getEmailConfig();
  if (!config.ready) return null;
  return new Resend(process.env.RESEND_API_KEY!.trim());
}

function fromAddress() {
  const config = getEmailConfig();
  if (config.ready) return config.from;
  return `${EVENT.title} <onboarding@resend.dev>`;
}

function replyToAddress() {
  const explicit = process.env.EMAIL_REPLY_TO?.trim();
  if (explicit) return explicit;

  const from = fromAddress();
  const match = from.match(/<([^>]+)>/);
  return match?.[1] ?? from;
}

type SendResult = { sent: boolean; error?: string };

type TicketMailItem = {
  ticketNumber: number;
  qrToken: string;
};

type TicketsMailInput = {
  to: string;
  name: string;
  orderReference: string;
  tickets: TicketMailItem[];
};

/** Sends QR tickets after payment is confirmed. Never throws. */
export async function sendTicketsEmail(
  input: TicketsMailInput,
): Promise<SendResult> {
  const config = getEmailConfig();
  if (!config.ready) {
    console.warn("Tickets email skipped:", config.error);
    return { sent: false, error: config.error };
  }

  const resend = getResend();
  if (!resend) {
    return { sent: false, error: "Email is not configured" };
  }

  if (input.tickets.length === 0) {
    return { sent: false, error: "No tickets to send." };
  }

  const ticketWord = input.tickets.length === 1 ? "ticket" : "tickets";
  const subject =
    input.tickets.length === 1
      ? `${EVENT.title} — your ticket (${input.orderReference})`
      : `${EVENT.title} — your ${input.tickets.length} tickets (${input.orderReference})`;

  const attachments = [
    getEmailLogoAttachment(),
    ...(await Promise.all(
      input.tickets.map(async (ticket) => {
        const contentId = `ticket-${ticket.ticketNumber}`;
        const buffer = await qrToPngBuffer(ticket.qrToken);
        return inlineImageAttachment({
          filename: `${contentId}.png`,
          content: buffer,
          contentType: "image/png",
          contentId,
        });
      }),
    )),
  ];

  const ticketTextBlocks = input.tickets
    .map(
      (ticket) =>
        `Ticket ${ticket.ticketNumber} of ${input.tickets.length} — show the QR code at the door.`,
    )
    .join("\n");

  const text = [
    `Hi ${input.name},`,
    ``,
    `Payment confirmed for ${EVENT.title}.`,
    `Date: ${EVENT.date}`,
    `Reference: ${input.orderReference}`,
    ``,
    ticketTextBlocks,
    ``,
    `Your QR codes are in this email. Show them at the door.`,
    emailFooterText(),
  ].join("\n");

  const ticketCards = input.tickets
    .map((ticket) =>
      emailTicketCard({
        buyerName: input.name,
        ticketNumber: ticket.ticketNumber,
        totalTickets: input.tickets.length,
        qrCid: `ticket-${ticket.ticketNumber}`,
      }),
    )
    .join("");

  const introPanel = emailPanel(
    [
      emailEyebrow("You're in"),
      emailHeading(
        input.tickets.length === 1
          ? "Your ticket is confirmed"
          : "Your tickets are confirmed",
      ),
      emailBodyText(`Hi ${escapeHtml(input.name)},`),
      emailBodyText(
        `Payment received. Here ${input.tickets.length === 1 ? "is your ticket" : "are your tickets"} for <strong>${escapeHtml(EVENT.date)}</strong>.`,
      ),
      `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${emailMetaRow("Reference", input.orderReference)}</table>`,
      `<p style="margin:14px 0 0;font-size:13px;color:#5a5d62;">Keep this email — show the QR code${input.tickets.length === 1 ? "" : "s"} at the door.</p>`,
    ].join(""),
  );

  const html = emailLayout({
    preheader: `${input.tickets.length} ${ticketWord} for ${EVENT.date} — reference ${input.orderReference}`,
    bodyRows: `
      <tr>
        <td style="padding-bottom:20px;">${introPanel}</td>
      </tr>
      <tr>
        <td>${ticketCards}</td>
      </tr>
    `,
  });

  return sendViaResend(resend, {
    to: input.to,
    subject,
    text,
    html,
    attachments,
    reference: input.orderReference,
    logLabel: "Tickets email",
  });
}

async function sendViaResend(
  resend: Resend,
  input: {
    to: string;
    subject: string;
    text: string;
    html: string;
    reference: string;
    attachments?: Array<{
      filename: string;
      content: string;
      contentType: string;
      contentId: string;
    }>;
    logLabel: string;
  },
): Promise<SendResult> {
  const siteHost = getSiteUrl().replace(/^https?:\/\//, "");

  try {
    const { error } = await resend.emails.send({
      from: fromAddress(),
      replyTo: replyToAddress(),
      to: input.to.trim(),
      subject: input.subject,
      text: input.text,
      html: input.html,
      attachments: input.attachments,
      tags: [{ name: "category", value: "transactional" }],
      headers: {
        "X-Entity-Ref-ID": input.reference,
        "List-ID": `tickets.${siteHost}`,
      },
    });

    if (error) {
      console.error(`${input.logLabel} failed:`, error);
      return {
        sent: false,
        error: humanizeResendError(error.message),
      };
    }

    return { sent: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Email send failed";
    console.error(`${input.logLabel} failed:`, message);
    return { sent: false, error: humanizeResendError(message) };
  }
}

function humanizeResendError(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes("domain is not verified")) {
    return "Sender domain is not verified in Resend yet. Verify tqhousewarming.casa in Resend first.";
  }
  if (
    lower.includes("only send testing emails to your own email") ||
    lower.includes("you can only send testing emails")
  ) {
    return "Resend test mode: emails only go to your Resend account address. Verify your domain to mail buyers, or test with your own email.";
  }
  if (lower.includes("invalid from") || lower.includes("from address")) {
    return "EMAIL_FROM is rejected by Resend. Check the address and domain verification.";
  }
  if (lower.includes("api key")) {
    return "RESEND_API_KEY is invalid. Copy a fresh key from resend.com/api-keys.";
  }
  return message;
}
