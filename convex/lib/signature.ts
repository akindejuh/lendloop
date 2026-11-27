// HMAC-SHA256 over `${timestamp}.${body}`, sent as two headers. The timestamp
// is unix seconds and is part of the signed message, so an old request cannot
// be replayed with a fresh timestamp.

export const TIMESTAMP_HEADER = "x-lendloop-timestamp";
export const SIGNATURE_HEADER = "x-lendloop-signature";
export const MAX_AGE_SECONDS = 300;

const encoder = new TextEncoder();

function importKey(secret: string, usage: "sign" | "verify") {
  return crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    [usage],
  );
}

export async function sign(secret: string, timestamp: string, body: string) {
  const key = await importKey(secret, "sign");
  const mac = await crypto.subtle.sign("HMAC", key, encoder.encode(`${timestamp}.${body}`));
  return Array.from(new Uint8Array(mac), (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function signedHeaders(secret: string, body: string, nowMs = Date.now()) {
  const timestamp = Math.floor(nowMs / 1000).toString();
  return {
    "content-type": "application/json",
    [TIMESTAMP_HEADER]: timestamp,
    [SIGNATURE_HEADER]: await sign(secret, timestamp, body),
  };
}

export type VerifyResult = { ok: true } | { ok: false; reason: string };

export async function verify(args: {
  secret: string;
  timestamp: string | null;
  signature: string | null;
  body: string;
  nowMs?: number;
}): Promise<VerifyResult> {
  const { secret, timestamp, signature, body, nowMs = Date.now() } = args;
  if (!timestamp || !signature) return { ok: false, reason: "missing signature headers" };
  if (!/^\d{1,12}$/.test(timestamp)) return { ok: false, reason: "bad timestamp" };
  const age = Math.abs(nowMs / 1000 - Number(timestamp));
  if (age > MAX_AGE_SECONDS) return { ok: false, reason: "stale timestamp" };
  if (!/^[0-9a-f]{64}$/.test(signature)) return { ok: false, reason: "bad signature" };

  const mac = new Uint8Array(signature.match(/../g)!.map((h) => parseInt(h, 16)));
  const key = await importKey(secret, "verify");
  // subtle.verify compares in constant time.
  const valid = await crypto.subtle.verify(
    "HMAC",
    key,
    mac,
    encoder.encode(`${timestamp}.${body}`),
  );
  return valid ? { ok: true } : { ok: false, reason: "bad signature" };
}
