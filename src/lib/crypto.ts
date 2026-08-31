import { createHash, randomBytes } from "crypto";

export function generateSecureToken(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Short human-readable order reference, e.g. HP-7K3M */
export function generateOrderReference(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  const buf = randomBytes(4);
  for (let i = 0; i < 4; i++) {
    code += alphabet[buf[i]! % alphabet.length];
  }
  return `HP-${code}`;
}
