import { EVENT } from "@/lib/event";
import { getSiteUrl } from "@/lib/site-url";
import { EMAIL_LOGO_CID } from "@/lib/email/logo";

/** Matches site CSS tokens in globals.css */
export const EMAIL = {
  red: "#c61f3c",
  white: "#ffffff",
  background: "#e6e7e9",
  foreground: "#25282d",
  muted: "#5a5d62",
  mutedSoft: "#7a7d82",
  panelBorder: "#25282d",
  panelBg: "#ffffff",
  panelShadow: "8px 10px 0 rgba(198, 31, 60, 0.35)",
  font:
    "'Space Grotesk', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
} as const;

export function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function emailFooterText() {
  const siteUrl = getSiteUrl();
  return [
    ``,
    `—`,
    `${EVENT.title}`,
    siteUrl,
    `Transactional email about your ticket order.`,
  ].join("\n");
}

export function emailFooterHtml() {
  const siteUrl = getSiteUrl();
  const host = siteUrl.replace(/^https?:\/\//, "");

  return `
    <tr>
      <td style="padding:28px 0 0;border-top:2px dashed rgba(37,40,45,0.22);font-family:${EMAIL.font};font-size:12px;line-height:1.5;color:${EMAIL.muted}">
        <p style="margin:0 0 6px;font-weight:600;color:${EMAIL.foreground}">${escapeHtml(EVENT.title)}</p>
        <p style="margin:0">
          <a href="${escapeHtml(siteUrl)}" style="color:${EMAIL.muted};text-decoration:underline">${escapeHtml(host)}</a>
        </p>
        <p style="margin:8px 0 0;font-size:11px;color:${EMAIL.mutedSoft}">
          Transactional email about your ticket order.
        </p>
      </td>
    </tr>
  `;
}

type EmailLayoutInput = {
  preheader: string;
  bodyRows: string;
};

/** Full HTML document wrapper — table layout for email client compatibility. */
export function emailLayout(input: EmailLayoutInput) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="color-scheme" content="light" />
  <meta name="supported-color-schemes" content="light" />
  <!--[if !mso]><!-->
  <link href="https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@400;500;600;700&display=swap" rel="stylesheet" />
  <!--<![endif]-->
  <title>${escapeHtml(EVENT.title)}</title>
  <style>
    @media (prefers-color-scheme: dark) {
      .email-bg { background-color: ${EMAIL.background} !important; }
      .email-panel { background-color: ${EMAIL.panelBg} !important; color: ${EMAIL.foreground} !important; }
    }
  </style>
</head>
<body class="email-bg" style="margin:0;padding:0;background:${EMAIL.background};color:${EMAIL.foreground};font-family:${EMAIL.font};-webkit-font-smoothing:antialiased;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;mso-hide:all;">
    ${escapeHtml(input.preheader)}
  </div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${EMAIL.background};">
    <tr>
      <td align="center" style="padding:32px 16px 40px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;">
          <tr>
            <td style="padding:0 0 16px;font-family:${EMAIL.font};">
              <img src="cid:${EMAIL_LOGO_CID}" alt="${escapeHtml(EVENT.title)}" width="280" style="display:block;width:100%;max-width:280px;height:auto;border:0;" />
            </td>
          </tr>
          <tr>
            <td style="padding:0 0 20px;">
              ${emailDateBadge()}
            </td>
          </tr>
          ${input.bodyRows}
          ${emailFooterHtml()}
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function emailDateBadge() {
  return `
    <table role="presentation" cellpadding="0" cellspacing="0" border="0">
      <tr>
        <td style="background:${EMAIL.red};color:${EMAIL.white};padding:8px 14px;font-family:${EMAIL.font};font-size:13px;font-weight:600;letter-spacing:0.12em;text-transform:uppercase;">
          ${escapeHtml(EVENT.date)}
        </td>
      </tr>
    </table>
  `;
}

export function emailEyebrow(text: string) {
  return `
    <p style="margin:0 0 8px;font-family:${EMAIL.font};font-size:10px;font-weight:600;letter-spacing:0.28em;text-transform:uppercase;color:${EMAIL.red};">
      ${escapeHtml(text)}
    </p>
  `;
}

export function emailHeading(text: string) {
  return `
    <h1 style="margin:0 0 16px;font-family:${EMAIL.font};font-size:28px;line-height:0.95;font-weight:700;letter-spacing:-0.02em;color:${EMAIL.foreground};">
      ${escapeHtml(text)}
    </h1>
  `;
}

export function emailBodyText(html: string) {
  return `
    <p style="margin:0 0 14px;font-family:${EMAIL.font};font-size:15px;line-height:1.55;font-weight:500;color:${EMAIL.foreground};">
      ${html}
    </p>
  `;
}

export function emailMetaRow(label: string, value: string) {
  return `
    <tr>
      <td style="padding:0 0 10px;font-family:${EMAIL.font};">
        <p style="margin:0 0 2px;font-size:11px;font-weight:600;letter-spacing:0.22em;text-transform:uppercase;color:${EMAIL.mutedSoft};">${escapeHtml(label)}</p>
        <p style="margin:0;font-size:15px;font-weight:600;color:${EMAIL.foreground};">${escapeHtml(value)}</p>
      </td>
    </tr>
  `;
}

export function emailPanel(content: string) {
  return `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="email-panel" style="border:3px solid ${EMAIL.panelBorder};background:${EMAIL.panelBg};box-shadow:${EMAIL.panelShadow};">
      <tr>
        <td style="padding:24px 22px;font-family:${EMAIL.font};color:${EMAIL.foreground};">
          ${content}
        </td>
      </tr>
    </table>
  `;
}

type TicketCardInput = {
  buyerName: string;
  ticketNumber: number;
  totalTickets: number;
  qrCid: string;
};

/** Matches the on-site TicketCards panel (ticket-cards.tsx). */
export function emailTicketCard(input: TicketCardInput) {
  const stamp = `
    <table role="presentation" cellpadding="0" cellspacing="0" border="0" align="right" style="border:3px solid ${EMAIL.red};background:rgba(198,31,60,0.08);">
      <tr>
        <td align="center" style="padding:6px 10px;font-family:${EMAIL.font};color:${EMAIL.red};">
          <p style="margin:0;font-size:8px;font-weight:600;letter-spacing:0.18em;text-transform:uppercase;">Admit</p>
          <p style="margin:2px 0 0;font-size:18px;line-height:1;font-weight:700;">1</p>
        </td>
      </tr>
    </table>
  `;

  return `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="email-panel" style="margin:0 0 20px;border:3px solid ${EMAIL.panelBorder};background:${EMAIL.panelBg};box-shadow:${EMAIL.panelShadow};">
      <tr>
        <td style="padding:22px 20px;font-family:${EMAIL.font};">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
            <tr>
              <td valign="top" style="padding:0 12px 0 0;">
                <p style="margin:0;font-size:18px;font-weight:700;letter-spacing:0.01em;color:${EMAIL.foreground};">${escapeHtml(input.buyerName)}</p>
                <p style="margin:6px 0 0;font-size:14px;color:${EMAIL.muted};">
                  Ticket ${input.ticketNumber} of ${input.totalTickets}
                </p>
              </td>
              <td valign="top" width="72" align="right">
                ${stamp}
              </td>
            </tr>
          </table>

          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:20px 0 0;background:${EMAIL.white};">
            <tr>
              <td align="center" style="padding:10px;">
                <img src="cid:${input.qrCid}" alt="Ticket ${input.ticketNumber} QR code" width="224" height="224" style="display:block;width:224px;max-width:100%;height:auto;border:0;" />
              </td>
            </tr>
          </table>

          <p style="margin:20px 0 0;text-align:center;font-size:13px;font-weight:600;letter-spacing:0.12em;text-transform:uppercase;color:${EMAIL.red};">
            Valid · Show at the door
          </p>
        </td>
      </tr>
    </table>
  `;
}
