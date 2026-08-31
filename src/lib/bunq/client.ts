import { createSign, generateKeyPairSync, randomUUID } from "crypto";
import { createServiceClient } from "@/lib/supabase/admin";

/** Bump key to invalidate sessions that stored the wrong UserApiKey id */
const SESSION_KEY = "bunq_session_v2";

export type IncomingPayment = {
  id: string;
  amountCents: number;
  description: string;
  /** Bank counterparty (often "AAB INZ TIKKIE") */
  payerName: string;
  /** Name parsed from Tikkie description ("Van …") when available */
  tikkiePayerName: string;
  tikkieId: string;
  created: string;
};

type BunqSessionData = {
  privateKey: string;
  publicKey: string;
  installationToken: string;
  serverPublicKey?: string;
  sessionToken: string;
  userId: number;
  expiresAt: string;
  environment: "SANDBOX" | "PRODUCTION";
  /** First 12 chars of API key — invalidate session when key changes */
  apiKeyFingerprint?: string;
};

type BunqEnvelope = {
  Response?: Array<Record<string, unknown>>;
  Error?: Array<{ error_description?: string }>;
};

function baseUrl(env: "SANDBOX" | "PRODUCTION") {
  return env === "SANDBOX"
    ? "https://public-api.sandbox.bunq.com/v1"
    : "https://api.bunq.com/v1";
}

function requireBunqConfig() {
  const apiKey = process.env.BUNQ_API_KEY;
  if (!apiKey) throw new Error("Missing BUNQ_API_KEY");

  return {
    apiKey,
    environment:
      process.env.BUNQ_ENVIRONMENT === "SANDBOX"
        ? ("SANDBOX" as const)
        : ("PRODUCTION" as const),
    monetaryAccountId: process.env.BUNQ_MONETARY_ACCOUNT_ID
      ? Number(process.env.BUNQ_MONETARY_ACCOUNT_ID)
      : null,
    deviceName: process.env.BUNQ_DEVICE_NAME ?? "TicketHouse",
  };
}

function signBody(body: string, privateKey: string): string {
  return createSign("SHA256").update(body).sign(privateKey, "base64");
}

function unwrapResponse(json: BunqEnvelope): Record<string, unknown>[] {
  if (json.Error?.length) {
    throw new Error(
      json.Error.map((e) => e.error_description ?? "Bunq error").join("; "),
    );
  }
  return json.Response ?? [];
}

function findTyped<T>(
  response: Record<string, unknown>[],
  key: string,
): T | undefined {
  for (const item of response) {
    if (key in item) return item[key] as T;
  }
  return undefined;
}

/** Resolve real user id — UserApiKey.id is NOT a user id. */
function extractUserId(sessionRes: Record<string, unknown>[]): number | undefined {
  const userPerson = findTyped<{ id: number }>(sessionRes, "UserPerson");
  if (userPerson?.id) return userPerson.id;

  const userCompany = findTyped<{ id: number }>(sessionRes, "UserCompany");
  if (userCompany?.id) return userCompany.id;

  const userApiKey = findTyped<{
    granted_by_user?: Record<string, { id?: number }>;
    requested_by_user?: Record<string, { id?: number }>;
  }>(sessionRes, "UserApiKey");

  for (const bag of [
    userApiKey?.granted_by_user,
    userApiKey?.requested_by_user,
  ]) {
    if (!bag) continue;
    for (const value of Object.values(bag)) {
      if (value && typeof value.id === "number") return value.id;
    }
  }

  return undefined;
}

async function bunqRequest(input: {
  method: "GET" | "POST";
  path: string;
  environment: "SANDBOX" | "PRODUCTION";
  token?: string | null;
  privateKey?: string | null;
  body?: Record<string, unknown> | null;
}): Promise<Record<string, unknown>[]> {
  const bodyStr = input.body ? JSON.stringify(input.body) : "";
  const headers: Record<string, string> = {
    "Cache-Control": "no-cache",
    "User-Agent": "TicketHouse/1.0",
    "X-Bunq-Language": "en_US",
    "X-Bunq-Region": "nl_NL",
    "X-Bunq-Geolocation": "0 0 0 0 NL",
    "X-Bunq-Client-Request-Id": randomUUID(),
  };

  if (input.token) {
    headers["X-Bunq-Client-Authentication"] = input.token;
  }

  if (bodyStr) {
    headers["Content-Type"] = "application/json";
  }

  if (input.privateKey && bodyStr) {
    headers["X-Bunq-Client-Signature"] = signBody(bodyStr, input.privateKey);
  }

  const res = await fetch(`${baseUrl(input.environment)}${input.path}`, {
    method: input.method,
    headers,
    body: bodyStr || undefined,
  });

  const text = await res.text();
  let json: BunqEnvelope;
  try {
    json = JSON.parse(text) as BunqEnvelope;
  } catch {
    throw new Error(`Bunq ${input.method} ${input.path} → ${res.status}: ${text}`);
  }

  if (!res.ok) {
    const detail =
      json.Error?.map((e) => e.error_description).join("; ") ?? text;
    throw new Error(
      `Bunq ${input.method} ${input.path} → ${res.status}: ${detail}`,
    );
  }

  return unwrapResponse(json);
}

async function loadSession(): Promise<BunqSessionData | null> {
  const supabase = createServiceClient();
  const { data, error } = await supabase
    .from("app_settings")
    .select("value")
    .eq("key", SESSION_KEY)
    .maybeSingle();

  if (error) throw new Error(`Failed to load bunq session: ${error.message}`);
  if (!data?.value) return null;
  return data.value as BunqSessionData;
}

async function saveSession(session: BunqSessionData): Promise<void> {
  const supabase = createServiceClient();
  const { error } = await supabase.from("app_settings").upsert({
    key: SESSION_KEY,
    value: session,
    updated_at: new Date().toISOString(),
  });
  if (error) throw new Error(`Failed to save bunq session: ${error.message}`);
}

function apiKeyFingerprint(apiKey: string) {
  return apiKey.slice(0, 12);
}

function sessionValid(session: BunqSessionData): boolean {
  const config = requireBunqConfig();
  if (session.environment !== config.environment) return false;
  // Legacy sessions without fingerprint are unsafe after API key rotation
  if (!session.apiKeyFingerprint) return false;
  if (session.apiKeyFingerprint !== apiKeyFingerprint(config.apiKey)) {
    return false;
  }
  return new Date(session.expiresAt).getTime() > Date.now() + 60_000;
}

async function clearSession(): Promise<void> {
  const supabase = createServiceClient();
  await supabase.from("app_settings").delete().eq("key", SESSION_KEY);
}

async function createSession(): Promise<BunqSessionData> {
  const config = requireBunqConfig();

  const { privateKey, publicKey } = generateKeyPairSync("rsa", {
    modulusLength: 2048,
    publicKeyEncoding: { type: "spki", format: "pem" },
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
  });

  const installRes = await bunqRequest({
    method: "POST",
    path: "/installation",
    environment: config.environment,
    body: { client_public_key: publicKey },
  });

  const tokenObj = findTyped<{ token: string }>(installRes, "Token");
  const serverKey = findTyped<{ server_public_key: string }>(
    installRes,
    "ServerPublicKey",
  );
  if (!tokenObj?.token) throw new Error("Bunq installation: missing token");

  const installationToken = tokenObj.token;

  await bunqRequest({
    method: "POST",
    path: "/device-server",
    environment: config.environment,
    token: installationToken,
    privateKey,
    body: {
      description: config.deviceName,
      secret: config.apiKey,
      permitted_ips: ["*"],
    },
  });

  const sessionRes = await bunqRequest({
    method: "POST",
    path: "/session-server",
    environment: config.environment,
    token: installationToken,
    privateKey,
    body: { secret: config.apiKey },
  });

  const sessionToken = findTyped<{ token: string }>(sessionRes, "Token");
  const userId = extractUserId(sessionRes);

  if (!sessionToken?.token || !userId) {
    throw new Error("Bunq session: missing token or user id");
  }

  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

  const session: BunqSessionData = {
    privateKey,
    publicKey,
    installationToken,
    serverPublicKey: serverKey?.server_public_key,
    sessionToken: sessionToken.token,
    userId,
    expiresAt,
    environment: config.environment,
    apiKeyFingerprint: apiKeyFingerprint(config.apiKey),
  };

  await saveSession(session);
  return session;
}

async function refreshSession(existing: BunqSessionData): Promise<BunqSessionData> {
  const config = requireBunqConfig();

  const sessionRes = await bunqRequest({
    method: "POST",
    path: "/session-server",
    environment: existing.environment,
    token: existing.installationToken,
    privateKey: existing.privateKey,
    body: { secret: config.apiKey },
  });

  const sessionToken = findTyped<{ token: string }>(sessionRes, "Token");
  const userId = extractUserId(sessionRes) ?? existing.userId;

  if (!sessionToken?.token || !userId) {
    throw new Error("Bunq session refresh failed");
  }

  const session: BunqSessionData = {
    ...existing,
    sessionToken: sessionToken.token,
    userId,
    expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
    apiKeyFingerprint: apiKeyFingerprint(config.apiKey),
  };

  await saveSession(session);
  return session;
}

async function getOrCreateSession(): Promise<BunqSessionData> {
  const existing = await loadSession();
  if (existing && sessionValid(existing)) return existing;

  // Key/environment changed or expired — drop old session and recreate
  if (existing) {
    const sameKey =
      !existing.apiKeyFingerprint ||
      existing.apiKeyFingerprint ===
        apiKeyFingerprint(requireBunqConfig().apiKey);

    if (sameKey && existing.installationToken && existing.privateKey) {
      try {
        return await refreshSession(existing);
      } catch {
        await clearSession();
      }
    } else {
      await clearSession();
    }
  }

  try {
    return await createSession();
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (/incorrect api key or ip/i.test(message)) {
      throw new Error(
        "Bunq API key/IP afgewezen. In de bunq-app: Profiel → Beveiliging → Developers → API keys → zet toegestane IP's op * (alle IP's) en plak de key opnieuw in .env.local.",
      );
    }
    throw err;
  }
}

type MonetaryAccount = {
  id: number;
  status?: string;
  type: string;
  description?: string;
};

function parseAccounts(response: Record<string, unknown>[]): MonetaryAccount[] {
  const accounts: MonetaryAccount[] = [];
  for (const item of response) {
    for (const [key, value] of Object.entries(item)) {
      if (!key.startsWith("MonetaryAccount") || !value || typeof value !== "object") {
        continue;
      }
      const acc = value as {
        id?: number;
        status?: string;
        description?: string;
      };
      if (typeof acc.id === "number") {
        accounts.push({
          id: acc.id,
          status: acc.status,
          type: key,
          description: acc.description,
        });
      }
    }
  }
  return accounts;
}

function pickMonetaryAccount(
  accounts: MonetaryAccount[],
  preferredId: number | null,
): MonetaryAccount | undefined {
  if (preferredId != null) {
    return accounts.find((a) => a.id === preferredId);
  }

  const active = accounts.filter((a) => a.status === "ACTIVE");
  const pool = active.length > 0 ? active : accounts;

  // Tikkie lands on the bank account — savings often comes first in the API list
  return (
    pool.find((a) => a.type === "MonetaryAccountBank") ??
    pool.find((a) => /bank/i.test(a.description ?? "")) ??
    pool.find((a) => a.type !== "MonetaryAccountSavings") ??
    pool[0]
  );
}

type PaymentApi = {
  id: number;
  created?: string;
  amount?: { value?: string; currency?: string };
  description?: string;
  counterparty_alias?: {
    display_name?: string;
    label_user?: { display_name?: string };
    name?: string;
  };
};

/**
 * Tikkie description example:
 * "Tikkie ID 001277163347, House warming 1, Van Merlijn van Geffen, NL95BUNQ…"
 */
export function parseTikkieDescription(description: string): {
  tikkieId: string;
  tikkiePayerName: string;
} {
  const tikkieId =
    description.match(/Tikkie\s*ID\s*([0-9]+)/i)?.[1]?.trim() ?? "";

  // Prefer ", Van Name, NL…" segment
  const vanMatch =
    description.match(
      /,\s*Van\s+([^,]+?)(?:,\s*NL[0-9A-Z]+|$)/i,
    ) ??
    description.match(
      /\bVan\s+([A-Za-zÀ-ÿ][^,]{1,80}?)(?:,\s*NL[0-9A-Z]+|$)/i,
    );

  let tikkiePayerName = vanMatch?.[1]?.trim() ?? "";
  // Avoid grabbing "Van" as part of empty / IBAN-only
  if (/^NL[0-9]/i.test(tikkiePayerName)) tikkiePayerName = "";

  return { tikkieId, tikkiePayerName };
}

/**
 * List recent incoming bunq payments (positive amounts).
 */
export async function listIncomingPayments(
  count = 50,
): Promise<IncomingPayment[]> {
  const config = requireBunqConfig();
  const session = await getOrCreateSession();

  const accountsRes = await bunqRequest({
    method: "GET",
    path: `/user/${session.userId}/monetary-account`,
    environment: session.environment,
    token: session.sessionToken,
    privateKey: session.privateKey,
  });

  const accounts = parseAccounts(accountsRes);
  const account = pickMonetaryAccount(accounts, config.monetaryAccountId);

  if (!account) throw new Error("No bunq monetary account found");

  console.info(
    `[bunq] using account ${account.id} (${account.type}, ${account.description ?? "no label"})`,
  );

  const paymentsRes = await bunqRequest({
    method: "GET",
    path: `/user/${session.userId}/monetary-account/${account.id}/payment?count=${count}`,
    environment: session.environment,
    token: session.sessionToken,
    privateKey: session.privateKey,
  });

  const payments: IncomingPayment[] = [];

  for (const item of paymentsRes) {
    const payment = item.Payment as PaymentApi | undefined;
    if (!payment?.id) continue;

    const value = Number.parseFloat(payment.amount?.value ?? "0");
    const amountCents = Math.round(value * 100);
    if (amountCents <= 0) continue;

    const description = payment.description ?? "";
    const { tikkieId, tikkiePayerName } = parseTikkieDescription(description);
    const counterparty =
      payment.counterparty_alias?.display_name ||
      payment.counterparty_alias?.label_user?.display_name ||
      payment.counterparty_alias?.name ||
      "";

    payments.push({
      id: String(payment.id),
      amountCents,
      description,
      payerName: counterparty,
      tikkiePayerName,
      tikkieId,
      created: payment.created ?? "",
    });
  }

  return payments;
}
