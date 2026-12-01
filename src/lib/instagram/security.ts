import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

function encryptionKey() {
  const raw = process.env.INSTAGRAM_TOKEN_ENCRYPTION_KEY;
  if (!raw) throw new Error("INSTAGRAM_TOKEN_ENCRYPTION_KEY não configurada.");
  const key = /^[a-f0-9]{64}$/i.test(raw) ? Buffer.from(raw, "hex") : Buffer.from(raw, "base64");
  if (key.length !== 32) throw new Error("A chave de criptografia do Instagram deve ter 32 bytes (base64 ou 64 caracteres hex).");
  return key;
}
function stateSecret() {
  const secret = process.env.INSTAGRAM_OAUTH_STATE_SECRET;
  if (!secret || secret.length < 32) throw new Error("INSTAGRAM_OAUTH_STATE_SECRET não configurado (mínimo 32 caracteres).");
  return secret;
}
export function encryptInstagramToken(token: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(token, "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), ciphertext.toString("base64url")].join(".");
}
export function decryptInstagramToken(value: string) {
  const [version, iv, tag, ciphertext] = value.split(".");
  if (version !== "v1" || !iv || !tag || !ciphertext) throw new Error("Token Instagram inválido.");
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), Buffer.from(iv, "base64url"));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(ciphertext, "base64url")), decipher.final()]).toString("utf8");
}
export function signOAuthState(payload: object) {
  const data = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signature = createHmac("sha256", stateSecret()).update(data).digest("base64url");
  return data + "." + signature;
}
export function verifyOAuthState(value: string) {
  const [data, signature] = value.split(".");
  if (!data || !signature) return null;
  const expected = createHmac("sha256", stateSecret()).update(data).digest();
  const actual = Buffer.from(signature, "base64url");
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
  try { return JSON.parse(Buffer.from(data, "base64url").toString("utf8")); } catch { return null; }
}
