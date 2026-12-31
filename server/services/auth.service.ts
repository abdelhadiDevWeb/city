import crypto from "node:crypto";
import { env } from "../config/env";
import { httpLogger } from "../middleware/logger";
import { RefreshToken } from "../models/RefreshToken";
import type { AdminDocument } from "../models/Admin";
import { AppError } from "../utils/AppError";
import { PASSWORD_COMMON_MESSAGE, PASSWORD_POLICY, PASSWORD_POLICY_MESSAGE, motDePasseCourant } from "../utils/password";
import {
  accountTypeFromRoles,
  findAccountByEmail,
  findAccountById,
  incrementFailedLogins,
  rolesOf,
  updateAccount,
  type Account,
} from "./account.service";
import { CODE_INCORRECT, verifierCode } from "./deuxEtapes.service";
import { INACTIVE_ACCOUNT_MESSAGE, isAccountActive, hasPaidSubscription } from "./accountStatus.service";
import { revoquerAcces } from "./revocation.service";
import { generateOpaqueToken, hashToken, signAccessToken } from "./token.service";

const MAX_FAILED_LOGINS = 5;
const LOCK_DURATION_MS = 15 * 60 * 1000;
const INVALID_CREDENTIALS = "Invalid email or password";

export type ClientMeta = { ip?: string; userAgent?: string };

export type Session = {
  account: Account;
  accessToken: string;
  refreshToken: string;
};

export function hashPassword(password: string): Promise<string> {
  return Bun.password.hash(password, { algorithm: "argon2id" });
}

// Verifying against a throwaway hash when the email is unknown keeps response times
// indistinguishable, so attackers cannot enumerate registered emails.
let dummyHash: Promise<string> | null = null;
function getDummyHash(): Promise<string> {
  dummyHash ??= hashPassword(crypto.randomBytes(32).toString("hex"));
  return dummyHash;
}

export async function login(email: string, password: string, code?: string): Promise<Account> {
  const account = await findAccountByEmail(email, true);

  if (!account) {
    await Bun.password.verify(password, await getDummyHash());
    throw new AppError(401, INVALID_CREDENTIALS);
  }

  const { motDePasseHash, tentativesEchouees, verrouilleJusqua } = account.doc;
  if (!motDePasseHash) {
    await Bun.password.verify(password, await getDummyHash());
    throw new AppError(401, INVALID_CREDENTIALS);
  }

  const passwordOk = await Bun.password.verify(password, motDePasseHash);
  const isLocked = !!verrouilleJusqua && verrouilleJusqua.getTime() > Date.now();

  if (isLocked) throw new AppError(401, INVALID_CREDENTIALS);

  // Second step, only for a Super Admin who switched it on. A wrong code counts as a wrong password.
  const deuxEtapes = passwordOk && account.type === "SuperAdmin" && account.doc.deuxEtapesActif;
  if (deuxEtapes && !code) throw new AppError(401, "Entrez le code de votre application.", "CODE_REQUIRED");
  const codeOk = !deuxEtapes || (await verifierCode(account.doc.id, code!));

  if (!passwordOk || !codeOk) {
    if ((await incrementFailedLogins(account)) >= MAX_FAILED_LOGINS) {
      await updateAccount(account, {
        $set: { verrouilleJusqua: new Date(Date.now() + LOCK_DURATION_MS), tentativesEchouees: 0 },
      });
      httpLogger.logger.warn({ accountId: account.doc.id, type: account.type }, "account locked after repeated failed logins");
    }
    throw codeOk ? new AppError(401, INVALID_CREDENTIALS) : new AppError(401, CODE_INCORRECT, "CODE_REQUIRED");
  }

  if ((tentativesEchouees ?? 0) > 0 || verrouilleJusqua) {
    await updateAccount(account, { $set: { tentativesEchouees: 0, verrouilleJusqua: null } });
  }

  // Checked only after the password, so the status can't be used to probe which emails exist.
  await assertActive(account);
  return account;
}

export async function assertActive(account: Account): Promise<void> {
  if (account.type === "Admin" && !(await isAccountActive(account.doc))) throw new AppError(403, INACTIVE_ACCOUNT_MESSAGE);
}

// For admin / sub_admin routes: the token may outlive the subscription, so the status is rechecked.
export async function loadActiveAdmin(id: string): Promise<AdminDocument> {
  // Asked together: this runs on every admin request. A sub-admin depends on their residence's admin.
  const [account, paid] = await Promise.all([findAccountById("Admin", id), hasPaidSubscription(id)]);
  if (!account || account.type !== "Admin") throw new AppError(401, "Invalid token");
  if (account.doc.role === "admin") {
    if (!paid) throw new AppError(403, INACTIVE_ACCOUNT_MESSAGE);
  } else await assertActive(account);
  return account.doc;
}

async function issueRefreshToken(account: Account, family: string, meta: ClientMeta): Promise<string> {
  const refreshToken = generateOpaqueToken();
  await RefreshToken.create({
    accountId: account.doc._id,
    accountType: account.type,
    tokenHash: hashToken(refreshToken),
    family,
    expiresAt: new Date(Date.now() + env.refreshTokenTtlDays * 24 * 60 * 60 * 1000),
    createdByIp: meta.ip?.slice(0, 64),
    userAgent: meta.userAgent?.slice(0, 512),
  });
  return refreshToken;
}

// The token carries the account's scope so sockets and routes can trust it without a DB read.
function accessTokenFor(account: Account): string {
  const doc = account.doc as { idResidence?: unknown; idBatiment?: unknown; mustChangePassword?: boolean };
  return signAccessToken(account.doc.id, rolesOf(account), {
    idResidence: doc.idResidence ? String(doc.idResidence) : undefined,
    idBatiment: doc.idBatiment ? String(doc.idBatiment) : undefined,
    mustChangePassword: doc.mustChangePassword === true,
  });
}

// Changes the password of any account, clears the first-login flag and signs out every other
// session. Returns a fresh session so the caller stays signed in on this device.
export async function changePassword(
  accountId: string,
  roles: string[],
  currentPassword: string,
  newPassword: string,
  meta: ClientMeta,
): Promise<Session> {
  const type = accountTypeFromRoles(roles);
  const account = await findAccountById(type, accountId, true);
  if (!account) throw new AppError(401, "Invalid token");

  const hash = account.doc.motDePasseHash;
  if (!hash || !(await Bun.password.verify(currentPassword, hash))) {
    throw new AppError(400, "Mot de passe actuel incorrect");
  }
  if (!PASSWORD_POLICY.test(newPassword)) throw new AppError(400, PASSWORD_POLICY_MESSAGE);
  if (motDePasseCourant(newPassword)) throw new AppError(400, PASSWORD_COMMON_MESSAGE);
  if (await Bun.password.verify(newPassword, hash)) {
    throw new AppError(400, "Le nouveau mot de passe doit être différent de l'actuel");
  }

  await updateAccount(account, { $set: { motDePasseHash: await hashPassword(newPassword), mustChangePassword: false } });
  await revokeAllSessions(accountId);

  const fresh = await findAccountById(type, accountId);
  if (!fresh) throw new AppError(401, "Invalid token");
  await assertActive(fresh);
  return createSession(fresh, meta);
}

export async function createSession(account: Account, meta: ClientMeta): Promise<Session> {
  const refreshToken = await issueRefreshToken(account, crypto.randomUUID(), meta);
  return { account, accessToken: accessTokenFor(account), refreshToken };
}

async function revokeFamily(family: string): Promise<void> {
  await RefreshToken.updateMany({ family, revokedAt: null }, { $set: { revokedAt: new Date() } });
}

// A page closed or a connection lost during a renewal never receives the new token. For a short
// time the old one is accepted again, as long as the token that replaced it was never used.
const RENEWAL_GRACE_MS = 60_000;

// Atomically claims a token so two concurrent refreshes cannot both succeed.
const claimToken = (tokenHash: string) =>
  RefreshToken.findOneAndUpdate({ tokenHash, revokedAt: null }, { $set: { revokedAt: new Date() } });

export async function rotateSession(rawRefreshToken: string, meta: ClientMeta): Promise<Session> {
  const tokenHash = hashToken(rawRefreshToken);

  let current = await claimToken(tokenHash);
  const reused = current ? null : await RefreshToken.findOne({ tokenHash });
  if (reused?.replacedByHash && reused.revokedAt && Date.now() - reused.revokedAt.getTime() < RENEWAL_GRACE_MS) {
    current = await claimToken(reused.replacedByHash);
  }

  if (!current) {
    if (reused) {
      await revokeFamily(reused.family);
      httpLogger.logger.warn({ accountId: String(reused.accountId) }, "refresh token reuse detected; session family revoked");
    }
    throw new AppError(401, "Invalid session");
  }

  if (current.expiresAt.getTime() <= Date.now()) throw new AppError(401, "Session expired");

  const account = await findAccountById(current.accountType, String(current.accountId));
  if (!account) {
    await revokeFamily(current.family);
    throw new AppError(401, "Invalid session");
  }

  try {
    await assertActive(account);
  } catch (err) {
    await revokeFamily(current.family);
    throw err;
  }

  const refreshToken = await issueRefreshToken(account, current.family, meta);
  await RefreshToken.updateOne({ _id: current._id }, { $set: { replacedByHash: hashToken(refreshToken) } });

  return { account, accessToken: accessTokenFor(account), refreshToken };
}

export async function revokeSession(rawRefreshToken: string): Promise<void> {
  const current = await RefreshToken.findOne({ tokenHash: hashToken(rawRefreshToken) });
  if (current) await revokeFamily(current.family);
}

// Signs an account out everywhere, at once: renewals, access keys and live connections.
export async function revokeAllSessions(accountId: string): Promise<void> {
  await revoquerAcces([accountId]);
  await RefreshToken.updateMany({ accountId, revokedAt: null }, { $set: { revokedAt: new Date() } });
}
