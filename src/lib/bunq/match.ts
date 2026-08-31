/** Dutch name particles ignored when matching significant tokens */
const NAME_PARTICLES = new Set([
  "van",
  "de",
  "der",
  "den",
  "ten",
  "ter",
  "te",
  "het",
  "von",
  "op",
  "aan",
  "tot",
  "uijt",
  "uit",
]);

/** Normalize names for fuzzy comparison */
export function normalizeName(input: string): string {
  return input
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Significant tokens: skip short words and Dutch voorvoegsels */
export function significantNameTokens(input: string): string[] {
  return normalizeName(input)
    .split(" ")
    .filter((t) => t.length >= 3 && !NAME_PARTICLES.has(t));
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;

  const row = new Array<number>(n + 1);
  for (let j = 0; j <= n; j++) row[j] = j;

  for (let i = 1; i <= m; i++) {
    let prev = row[0]!;
    row[0] = i;
    for (let j = 1; j <= n; j++) {
      const temp = row[j]!;
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      row[j] = Math.min(row[j]! + 1, row[j - 1]! + 1, prev + cost);
      prev = temp;
    }
  }
  return row[n]!;
}

/** Similarity 0–1 based on edit distance + token overlap + first-name boost */
export function nameSimilarity(a: string, b: string): number {
  const na = normalizeName(a);
  const nb = normalizeName(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;

  if (na.includes(nb) || nb.includes(na)) {
    const shorter = Math.min(na.length, nb.length);
    const longer = Math.max(na.length, nb.length);
    if (shorter >= 3 && shorter / longer >= 0.35) {
      return Math.max(0.78, shorter / longer);
    }
  }

  const distance = levenshtein(na, nb);
  const maxLen = Math.max(na.length, nb.length);
  const editScore = 1 - distance / maxLen;

  const tokensA = significantNameTokens(a);
  const tokensB = significantNameTokens(b);
  const setA = new Set(tokensA);
  const setB = new Set(tokensB);
  let overlap = 0;
  for (const t of setA) {
    if (setB.has(t)) overlap += 1;
  }
  const tokenScore =
    setA.size === 0 || setB.size === 0
      ? 0
      : overlap / Math.max(setA.size, setB.size);

  let score = Math.max(editScore, (editScore + tokenScore) / 2);

  const firstA = tokensA[0];
  const firstB = tokensB[0];
  if (firstA && firstB && firstA === firstB) {
    score = Math.max(score, 0.72 + tokenScore * 0.25);
  }

  // Same significant surname (last token) + any shared first token
  const lastA = tokensA[tokensA.length - 1];
  const lastB = tokensB[tokensB.length - 1];
  if (lastA && lastB && lastA === lastB && lastA.length >= 4) {
    score = Math.max(score, overlap > 0 ? 0.85 : 0.7);
  }

  return Math.min(1, score);
}

/**
 * Score how well an order name appears in Bunq payer name AND/OR description.
 * Tikkie puts the buyer in the description: "…, Van Merlijn van Geffen, NL…"
 */
export function orderNameMatchScore(
  orderName: string,
  payerName: string,
  description: string,
  tikkiePayerName = "",
): number {
  const parsedFromDesc =
    tikkiePayerName ||
    description.match(/,\s*Van\s+([^,]+?)(?:,\s*NL|$)/i)?.[1]?.trim() ||
    "";

  const direct = nameSimilarity(orderName, payerName);
  const vsTikkieName = parsedFromDesc
    ? nameSimilarity(orderName, parsedFromDesc)
    : 0;
  const vsDescription = nameSimilarity(orderName, description);
  const blob = normalizeName(
    `${payerName} ${parsedFromDesc} ${description}`,
  );
  const full = normalizeName(orderName);

  let inText = 0;
  if (full.length >= 5 && blob.includes(full)) {
    inText = 0.99;
  } else {
    const tokens = significantNameTokens(orderName);
    if (tokens.length > 0) {
      const hits = tokens.filter((t) => blob.includes(t)).length;
      inText = hits / tokens.length;
      if (tokens.length >= 2 && hits >= 2) {
        inText = Math.max(inText, 0.92);
      }
    }
  }

  return Math.max(direct, vsTikkieName, vsDescription, inText);
}

export function namesLikelyMatch(
  orderName: string,
  payerName: string,
  description = "",
  tikkiePayerName = "",
  threshold = 0.62,
): boolean {
  return (
    orderNameMatchScore(orderName, payerName, description, tikkiePayerName) >=
    threshold
  );
}

export function descriptionHasReference(
  description: string,
  orderReference: string,
): boolean {
  const hay = description.toUpperCase().replace(/\s+/g, "");
  const needle = orderReference.toUpperCase().replace(/\s+/g, "");
  return hay.includes(needle);
}

/** Bunq uses "YYYY-MM-DD HH:MM:SS.ssssss" without timezone */
export function parseBunqDate(value: string): number {
  if (!value) return Number.NaN;
  const trimmed = value.trim();
  const iso = trimmed.includes("T")
    ? trimmed
    : trimmed.replace(" ", "T");
  const withZone = /[zZ]|[+-]\d{2}:?\d{2}$/.test(iso) ? iso : `${iso}Z`;
  return Date.parse(withZone);
}

/** Max age of a payment relative to its order for auto-match (name+time). */
export const MATCH_WINDOW_MS = 15 * 60_000; // align with reservation hold
const CLOCK_SKEW_MS = 2 * 60_000;

/** Payment must fall near the order time (double-check with name). */
export function paymentWithinTimeWindow(
  paymentCreatedIso: string,
  orderCreatedIso: string,
): boolean {
  const paymentAt = parseBunqDate(paymentCreatedIso);
  const orderAt = Date.parse(orderCreatedIso);
  if (Number.isNaN(paymentAt) || Number.isNaN(orderAt)) return false;

  if (paymentAt < orderAt - CLOCK_SKEW_MS) return false;
  if (paymentAt - orderAt > MATCH_WINDOW_MS) return false;

  return true;
}

export function paymentTimeDistanceMs(
  paymentCreatedIso: string,
  orderCreatedIso: string,
): number {
  const paymentAt = parseBunqDate(paymentCreatedIso);
  const orderAt = Date.parse(orderCreatedIso);
  if (Number.isNaN(paymentAt) || Number.isNaN(orderAt)) {
    return Number.POSITIVE_INFINITY;
  }
  return Math.abs(paymentAt - orderAt);
}

/** @deprecated use paymentWithinTimeWindow */
export function paymentLikelyForOrder(
  paymentCreatedIso: string,
  orderCreatedIso: string,
): boolean {
  return paymentWithinTimeWindow(paymentCreatedIso, orderCreatedIso);
}
