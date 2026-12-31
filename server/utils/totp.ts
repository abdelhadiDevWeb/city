import crypto from "node:crypto";

// Six-digit codes of the phone apps (Google Authenticator, Microsoft Authenticator…): RFC 6238.
const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const PERIODE_S = 30;

export function nouveauSecret(): string {
  return [...crypto.randomBytes(32)].map((b) => ALPHABET[b % 32]).join("");
}

function decode(secret: string): Buffer {
  let bits = "";
  for (const c of secret) bits += ALPHABET.indexOf(c).toString(2).padStart(5, "0");
  return Buffer.from((bits.match(/.{8}/g) ?? []).map((b) => parseInt(b, 2)));
}

export function codeTotp(secret: string, pas: number): string {
  const compteur = Buffer.alloc(8);
  compteur.writeBigUInt64BE(BigInt(pas));
  const h = crypto.createHmac("sha1", decode(secret)).update(compteur).digest();
  const debut = h[h.length - 1]! & 0xf;
  return String((h.readUInt32BE(debut) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

// The 30-second step a code belongs to, or null when it is wrong. One step before and after is
// accepted (phone clocks drift). A step already used (`dernier`) is refused: a code works once.
export function pasDuCode(secret: string, code: string, dernier = 0, now = Date.now()): number | null {
  const actuel = Math.floor(now / 1000 / PERIODE_S);
  for (const pas of [actuel - 1, actuel, actuel + 1]) {
    if (pas > dernier && code.length === 6 && crypto.timingSafeEqual(Buffer.from(codeTotp(secret, pas)), Buffer.from(code))) return pas;
  }
  return null;
}

export function adresseTotp(secret: string, email: string): string {
  return `otpauth://totp/${encodeURIComponent(`City Connect:${email}`)}?secret=${secret}&issuer=City%20Connect`;
}
