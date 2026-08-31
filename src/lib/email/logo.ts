import fs from "fs";
import path from "path";
import { inlineImageAttachment } from "@/lib/email/attachments";

export const EMAIL_LOGO_CID = "event-logo";

let cachedLogo: Buffer | null = null;

export function getEmailLogoAttachment() {
  if (!cachedLogo) {
    const logoPath = path.join(
      process.cwd(),
      "public",
      "housewarming-party-logo.png",
    );
    cachedLogo = fs.readFileSync(logoPath);
  }

  return inlineImageAttachment({
    filename: "housewarming-party-logo.png",
    content: cachedLogo,
    contentType: "image/png",
    contentId: EMAIL_LOGO_CID,
  });
}
