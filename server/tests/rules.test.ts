import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import type { Request, Response } from "express";
import Joi from "joi";

import { requireAuth, requireRole } from "../middleware/auth";
import { csrfProtection } from "../middleware/csrf";
import { accountKey, connectionKey, loginKey } from "../middleware/rateLimiters";
import { validate } from "../middleware/validate";
import { AccesRevoque } from "../models/AccesRevoque";
import { SuperAdmin } from "../models/SuperAdmin";
import { RefreshToken } from "../models/RefreshToken";
import { money, periode, withBody } from "../routes/schemas";
import { rotateSession } from "../services/auth.service";
import { addMonths } from "../services/abonnement.service";
import { chargesAEnvoyer, dernierePeriodeApres, heureAlger, prochainEnvoi } from "../services/automatisation.service";
import { moisDepense } from "../services/comptes.service";
import { contractStatut } from "../services/documents.service";
import { dePeriode, periodeLabel, repartir } from "../services/finances.service";
import { toCsv } from "../services/rapports.service";
import { revoquerAcces } from "../services/revocation.service";
import { assertCanEditRecord, assertResidenceWriter, type StaffScope } from "../services/scope.service";
import { generateTemporaryPassword, signAccessToken, verifyAccessToken } from "../services/token.service";
import { roomsFor } from "../socket";
import { chargeAppliesTo, round2, statutFacture } from "../utils/format";
import { motDePasseCourant } from "../utils/password";
import { codeTotp, pasDuCode } from "../utils/totp";

// ---- tiny express doubles ------------------------------------------------------------

function fakeReq(init: Partial<Request> & { headers?: Record<string, string> }): Request {
  return { headers: {}, method: "GET", originalUrl: "/api/x", body: {}, query: {}, params: {}, signedCookies: {}, cookies: {}, ...init } as unknown as Request;
}

function fakeRes() {
  const res = { statusCode: 200, body: undefined as unknown };
  const api = {
    status(code: number) {
      res.statusCode = code;
      return api;
    },
    json(body: unknown) {
      res.body = body;
      return api;
    },
  };
  return { res, api: api as unknown as Response };
}

function run(mw: (req: Request, res: Response, next: () => void) => unknown, req: Request) {
  const { res, api } = fakeRes();
  let nextCalled = false;
  mw(req, api, () => {
    nextCalled = true;
  });
  return { ...res, nextCalled };
}

// ---- access tokens -------------------------------------------------------------------

describe("access tokens", () => {
  test("carry the account scope and the first-login flag", () => {
    const token = signAccessToken("507f1f77bcf86cd799439011", ["sub_admin"], {
      idResidence: "507f1f77bcf86cd799439012",
      idBatiment: "507f1f77bcf86cd799439013",
      mustChangePassword: true,
    });
    const user = verifyAccessToken(token);
    expect(user.sub).toBe("507f1f77bcf86cd799439011");
    expect(user.roles).toEqual(["sub_admin"]);
    expect(user.idBatiment).toBe("507f1f77bcf86cd799439013");
    expect(user.mustChangePassword).toBe(true);
  });

  test("reject a tampered token", () => {
    const token = signAccessToken("507f1f77bcf86cd799439011", ["resident"]);
    const [h, p, s] = token.split(".");
    const forged = JSON.parse(Buffer.from(p!, "base64url").toString());
    forged.roles = ["super_admin"];
    const tampered = `${h}.${Buffer.from(JSON.stringify(forged)).toString("base64url")}.${s}`;
    expect(() => verifyAccessToken(tampered)).toThrow();
  });
});

describe("temporary passwords", () => {
  test("are long, mixed and unique", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 200; i++) {
      const pwd = generateTemporaryPassword();
      expect(pwd).toHaveLength(10);
      expect(pwd).toMatch(/[a-z]/);
      expect(pwd).toMatch(/[A-Z]/);
      expect(pwd).toMatch(/[2-9]/);
      expect(pwd).not.toMatch(/[01lIO]/);
      seen.add(pwd);
    }
    expect(seen.size).toBe(200);
  });
});

// ---- middleware ----------------------------------------------------------------------

describe("requireAuth", () => {
  const bearer = (token: string) => ({ authorization: `Bearer ${token}` });

  test("rejects a missing token", () => {
    expect(run(requireAuth, fakeReq({})).statusCode).toBe(401);
  });

  test("blocks everything but the password change while the flag is set", () => {
    const token = signAccessToken("507f1f77bcf86cd799439011", ["resident"], { mustChangePassword: true });
    const blocked = run(requireAuth, fakeReq({ headers: bearer(token), originalUrl: "/api/me/charges" }));
    expect(blocked.statusCode).toBe(403);
    expect((blocked.body as { code: string }).code).toBe("PASSWORD_CHANGE_REQUIRED");

    for (const url of ["/api/auth/change-password", "/api/me", "/API/Me/", "/api/auth/logout"]) {
      expect(run(requireAuth, fakeReq({ headers: bearer(token), originalUrl: url })).nextCalled).toBe(true);
    }
  });

  test("lets a normal token through", () => {
    const token = signAccessToken("507f1f77bcf86cd799439011", ["admin"]);
    expect(run(requireAuth, fakeReq({ headers: bearer(token), originalUrl: "/api/finances" })).nextCalled).toBe(true);
  });
});

describe("requireRole", () => {
  test("forbids other roles", () => {
    const req = fakeReq({});
    (req as unknown as { user: unknown }).user = { sub: "x", roles: ["resident"] };
    expect(run(requireRole("admin", "sub_admin"), req).statusCode).toBe(403);
  });
});

describe("csrfProtection", () => {
  test("skips mobile requests (they never authenticate with cookies)", () => {
    const req = fakeReq({ method: "POST", headers: { "x-mobile-app": "true" } });
    expect(run(csrfProtection, req).nextCalled).toBe(true);
  });

  test("refuses a browser write without a session", () => {
    const req = fakeReq({ method: "POST" });
    expect(run(csrfProtection, req).statusCode).toBe(403);
  });
});

describe("validate", () => {
  const schema = withBody(Joi.object({ montant: money.greater(0).required(), periode: periode.required() }));

  test("rejects negative amounts and malformed months", () => {
    const r = run(validate(schema), fakeReq({ body: { montant: -5, periode: "2026-13" } }));
    expect(r.statusCode).toBe(400);
    const details = (r.body as { details: string[] }).details.join(" ");
    expect(details).toContain("montant");
    expect(details).toContain("AAAA-MM");
  });

  test("strips fields the route doesn't accept", () => {
    const req = fakeReq({ body: { montant: 3500, periode: "2026-11", idResidence: "attacker", isAdmin: true } });
    const r = run(validate(schema), req);
    expect(r.nextCalled).toBe(true);
    expect(req.body).toEqual({ montant: 3500, periode: "2026-11" });
  });
});

// ---- scope rules ---------------------------------------------------------------------

describe("staff scope", () => {
  const admin: StaffScope = { role: "admin", idResidence: "r1", actorId: "a", actorName: "A" };
  const sub: StaffScope = { role: "sub_admin", idResidence: "r1", idBatiment: "b1", actorId: "s", actorName: "S" };

  test("sub-admins can't change residence-level records", () => {
    expect(() => assertResidenceWriter(admin)).not.toThrow();
    expect(() => assertResidenceWriter(sub)).toThrow();
  });

  test("sub-admins only edit their own building's records", () => {
    expect(() => assertCanEditRecord(sub, "b1")).not.toThrow();
    expect(() => assertCanEditRecord(sub, "b2")).toThrow();
    expect(() => assertCanEditRecord(sub, null)).toThrow();
    expect(() => assertCanEditRecord(admin, "b2")).not.toThrow();
  });
});

describe("socket rooms", () => {
  test("come from the token only", () => {
    expect(roomsFor({ sub: "u1", roles: ["resident"], idResidence: "r1", idBatiment: "b1" }).sort()).toEqual(
      ["batiment:b1", "chat:batiment:b1", "chat:residence:r1", "residence:r1", "user:u1"].sort(),
    );
    expect(roomsFor({ sub: "a1", roles: ["admin"], idResidence: "r1" }).sort()).toEqual(["residence:r1", "staff:r1", "user:a1"].sort());
    // Staff never join the residents' chat rooms; super admins join nothing residence-specific.
    expect(roomsFor({ sub: "s1", roles: ["sub_admin"], idResidence: "r1", idBatiment: "b1" })).not.toContain("chat:batiment:b1");
    expect(roomsFor({ sub: "sa", roles: ["super_admin"] })).toEqual(["user:sa"]);
  });
});

// ---- business rules ------------------------------------------------------------------

describe("contract status", () => {
  const now = new Date("2026-11-23T12:00:00Z");
  test("is derived from the end date", () => {
    expect(contractStatut("2026-11-01", now)).toBe("Expiré");
    expect(contractStatut("10/12/2026", now)).toBe("Expire bientôt");
    expect(contractStatut("2027-06-30", now)).toBe("Actif");
    expect(contractStatut(undefined, now)).toBe("Actif");
    expect(contractStatut("31 Déc 2026", now)).toBe("Expire bientôt");
    expect(contractStatut("1 août 2026", now)).toBe("Expiré");
    expect(contractStatut("31 Décembre 2027", now)).toBe("Actif");
  });

  test("a contract still counts on its last day", () => {
    const afternoon = new Date("2026-12-14T15:00:00Z");
    expect(contractStatut("2026-12-14", afternoon)).toBe("Expire bientôt");
    expect(contractStatut("2026-12-13", afternoon)).toBe("Expiré");
  });
});

describe("dates", () => {
  test("adding months clamps to the end of shorter months", () => {
    expect(addMonths(new Date("2026-01-31T00:00:00Z"), 1).toISOString().slice(0, 10)).toBe("2026-02-28");
    expect(addMonths(new Date("2026-03-15T00:00:00Z"), 12).toISOString().slice(0, 10)).toBe("2027-03-15");
  });

  test("billing periods read naturally", () => {
    expect(periodeLabel("2026-11")).toBe("novembre 2026");
  });
});

describe("amounts", () => {
  test("sums with cents are exact", () => {
    expect(round2(100.1 + 200.2)).toBe(300.3);
    expect(round2(2000 + 1500 + 100.1 + 200.2)).toBe(3800.3);
  });
});

describe("CSV exports", () => {
  test("neutralise spreadsheet formulas and quote special characters", () => {
    const csv = toCsv([{ Nom: "=HYPERLINK(\"http://evil\")", Note: "a;b", Montant: 3500 }]);
    expect(csv.startsWith("﻿")).toBe(true);
    expect(csv).toContain(`"'=HYPERLINK(""http://evil"")"`);
    expect(csv).toContain(`"a;b"`);
    expect(csv).toContain("3500");
  });

  test("write amounts so that French Excel reads them as numbers", () => {
    expect(toCsv([{ Solde: -1250.75, Montant: 3500.5 }])).toContain("-1250,75;3500,5");
  });
});

// Regression: `mongoose.trusted()` on a whole filter does NOT protect nested operators, so
// queries built by the server silently matched nothing under `sanitizeFilter`.
describe("trustedFilter", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const sanitizeFilter = require("mongoose/lib/helpers/query/sanitizeFilter") as (f: object) => Record<string, unknown>;

  test("keeps server-built operators, nested and inside $or", async () => {
    const { trustedFilter } = await import("../utils/mongo");
    const now = new Date();
    const filter = sanitizeFilter(
      trustedFilter({ debut: { $lte: now }, "pushTokens.0": { $exists: true }, $or: [{ fin: { $gt: now } }, { idBatiment: null }] }),
    );
    const plain = (o: unknown) => Object.fromEntries(Object.entries(o as object)); // ignores the trusted marker
    expect(plain(filter.debut)).toEqual({ $lte: now });
    expect(plain(filter["pushTokens.0"])).toEqual({ $exists: true });
    expect(plain((filter.$or as Record<string, unknown>[])[0]!.fin)).toEqual({ $gt: now });
  });

  test("single operator objects are trusted too", async () => {
    const { trustedFilter } = await import("../utils/mongo");
    const ids = ["a", "b"];
    expect(Object.fromEntries(Object.entries(sanitizeFilter({ _id: trustedFilter({ $in: ids }) })._id as object))).toEqual({ $in: ids });
  });

  test("operators coming from a request are still neutralised", () => {
    const fromRequest = { email: { $ne: null } };
    expect(sanitizeFilter(fromRequest).email).toEqual({ $eq: { $ne: null } });
  });
});

describe("charges limited to one building", () => {
  test("the building is recognised with or without the word in front", () => {
    for (const scope of ["A", "Bâtiment A", "batiment a", "Bat. A", "Bloc A"]) {
      expect(chargeAppliesTo(scope, "A", ["A", "B"])).toBe(true);
      expect(chargeAppliesTo(scope, "B", ["A", "B"])).toBe(false);
    }
    expect(chargeAppliesTo("A", "Bâtiment B", ["Bâtiment A", "Bâtiment B"])).toBe(false);
  });
  test("an exact name wins over a shared letter", () => {
    expect(chargeAppliesTo("Bloc A", "Tour A", ["Bloc A", "Tour A"])).toBe(false);
    expect(chargeAppliesTo("Bloc A", "Bloc A", ["Bloc A", "Tour A"])).toBe(true);
  });
  test("any other scope is billed to every flat", () => {
    expect(chargeAppliesTo("Tous les logements", "B", ["A", "B"])).toBe(true);
  });
});

describe("overdue invoices", () => {
  const now = new Date(2026, 11, 24, 10);
  test("an unpaid invoice is overdue the day after its due date", () => {
    expect(statutFacture("À payer", "15/11/2026", now)).toBe("En retard");
    expect(statutFacture("À payer", "2026-12-23", now)).toBe("En retard");
    expect(statutFacture("À payer", "24/12/2026", now)).toBe("À payer");
  });
  test("a paid invoice or one without a real date keeps its status", () => {
    expect(statutFacture("Payée", "15/11/2026", now)).toBe("Payée");
    expect(statutFacture("À payer", "fin du mois", now)).toBe("À payer");
  });
});

describe("request limits", () => {
  const bearer = (token: string) => fakeReq({ ip: "10.0.0.1", headers: { authorization: `Bearer ${token}` } } as never);

  test("neighbours on one address are counted per account", () => {
    const a = accountKey(bearer(signAccessToken("a1", ["resident"])));
    const b = accountKey(bearer(signAccessToken("b2", ["resident"])));
    expect(a).toBe("u:a1");
    expect(b).toBe("u:b2");
  });

  test("an invented token gets no counter of its own", () => {
    expect(accountKey(bearer("abc.def.ghi"))).toBeNull();
    expect(accountKey(fakeReq({}))).toBeNull();
  });

  test("sign-in attempts are counted per address and email", () => {
    const key = (ip: string, email: unknown) => loginKey(fakeReq({ ip, body: { email } } as never));
    expect(key("10.0.0.1", "A@example.com ")).toBe(key("10.0.0.1", "a@example.com"));
    expect(key("10.0.0.1", "a@example.com")).not.toBe(key("10.0.0.1", "b@example.com"));
    expect(key("10.0.0.1", "a@example.com")).not.toBe(key("10.0.0.2", "a@example.com"));
  });
});

describe("sharing a payment between debts", () => {
  test("oldest first, the last one keeps the rest", () => {
    expect(repartir([3800.3, 3800.3, 2000], 5000)).toEqual([
      { montant: 3800.3, reste: 0 },
      { montant: 1199.7, reste: 2600.6 },
      { montant: 0, reste: 2000 },
    ]);
  });
  test("cents add up exactly", () => {
    expect(repartir([0.1, 0.2], 0.3)).toEqual([{ montant: 0.1, reste: 0 }, { montant: 0.2, reste: 0 }]);
  });
});

test("months starting with a vowel are elided", () => {
  expect(["2026-10", "2026-04", "2026-08", "2026-12"].map(dePeriode)).toEqual(["d'octobre 2026", "d'avril 2026", "d'août 2026", "de décembre 2026"]);
});

describe("automatic charges", () => {
  const auto = { chargesAuto: true, jourCharges: 5, dernierePeriodeAuto: undefined as string | undefined };
  test("the day follows Algerian time, not the server's", () => {
    expect(heureAlger(new Date("2026-12-31T23:30:00Z"))).toEqual({ periode: "2027-01", jour: 1, heure: 0 });
  });
  test("sent from the chosen day, once a month", () => {
    expect(chargesAEnvoyer(auto, new Date("2026-12-04T10:00:00Z"))).toBe(false);
    expect(chargesAEnvoyer(auto, new Date("2026-12-05T10:00:00Z"))).toBe(true);
    expect(chargesAEnvoyer({ ...auto, dernierePeriodeAuto: "2026-12" }, new Date("2026-12-06T10:00:00Z"))).toBe(false);
    expect(chargesAEnvoyer({ ...auto, chargesAuto: false }, new Date("2026-12-06T10:00:00Z"))).toBe(false);
  });
  test("switched on after the day: nobody is billed on the spot", () => {
    const now = new Date("2026-12-26T10:00:00Z");
    const derniere = dernierePeriodeApres({ ...auto, chargesAuto: false }, true, 5, now);
    expect(derniere).toBe("2026-12");
    expect(prochainEnvoi({ ...auto, dernierePeriodeAuto: derniere }, now)).toBe("2027-01-05");
    expect(dernierePeriodeApres({ ...auto, chargesAuto: false }, true, 28, now)).toBeUndefined();
  });
});

test("an expense counts in the month it was paid", () => {
  const createdAt = new Date("2026-10-10T10:00:00Z");
  expect(moisDepense({ payeLe: new Date("2026-12-02T10:00:00Z"), date: "10/10/2026", createdAt })).toBe("2026-12");
  expect(moisDepense({ date: "3/9/2026", createdAt })).toBe("2026-09");
  expect(moisDepense({ date: "2026-08-15", createdAt })).toBe("2026-08");
  expect(moisDepense({ date: "hier", createdAt })).toBe("2026-10");
});

describe("renewing a session", () => {
  type Token = { _id: string; tokenHash: string; family: string; accountId: string; accountType: string; expiresAt: Date; revokedAt: Date | null; replacedByHash: string | null };
  const sha = (raw: string) => new Bun.CryptoHasher("sha256").update(raw).digest("hex");
  let store: Token[] = [];
  const spies: { mockRestore(): void }[] = [];

  beforeEach(() => {
    store = [{ _id: "1", tokenHash: sha("first"), family: "f", accountId: "a", accountType: "SuperAdmin", expiresAt: new Date(Date.now() + 86_400_000), revokedAt: null, replacedByHash: null }];
    const find = (f: Partial<Token>) => store.find((t) => Object.entries(f).every(([k, v]) => t[k as keyof Token] === v)) ?? null;
    const set = (t: Token | null, u: { $set: Partial<Token> }) => {
      const before = t && { ...t };
      if (t) Object.assign(t, u.$set);
      return before;
    };
    const fake = (name: string, fn: (...args: never[]) => unknown) => spies.push(spyOn(RefreshToken, name as "findOne").mockImplementation(fn as never));
    fake("findOne", async (f: Partial<Token>) => find(f));
    fake("findOneAndUpdate", async (f: Partial<Token>, u: { $set: Partial<Token> }) => set(find(f), u));
    fake("updateOne", async (f: Partial<Token>, u: { $set: Partial<Token> }) => set(find(f), u));
    fake("updateMany", async (f: { family: string }, u: { $set: Partial<Token> }) => store.filter((t) => t.family === f.family && !t.revokedAt).forEach((t) => set(t, u)));
    fake("create", async (t: Token) => void store.push({ ...t, _id: String(store.length + 1), revokedAt: null, replacedByHash: null }));
    const admin = { _id: "a", id: "a" };
    spies.push(spyOn(SuperAdmin, "findById").mockImplementation((() => Object.assign(Promise.resolve(admin), { select: async () => admin })) as never));
  });
  afterEach(() => spies.splice(0).forEach((s) => s.mockRestore()));

  test("an answer that never arrived does not sign the person out", async () => {
    await rotateSession("first", {});
    const again = await rotateSession("first", {});
    expect((await rotateSession(again.refreshToken, {})).refreshToken).toBeString();
  });
  test("an old token used after its replacement was used closes the session", async () => {
    const { refreshToken } = await rotateSession("first", {});
    await rotateSession(refreshToken, {});
    await expect(rotateSession("first", {})).rejects.toThrow("Invalid session");
    expect(store.every((t) => t.revokedAt)).toBe(true);
  });
  test("an old token is refused after a minute", async () => {
    await rotateSession("first", {});
    store[0]!.revokedAt = new Date(Date.now() - 61_000);
    await expect(rotateSession("first", {})).rejects.toThrow("Invalid session");
  });
});

// ---- account protection --------------------------------------------------------------

describe("account protection", () => {
  test("keys handed out before an account was signed out stop working, newer ones work", async () => {
    const save = spyOn(AccesRevoque, "bulkWrite").mockResolvedValue({} as never);
    const id = "507f1f77bcf86cd799439099";
    const old = signAccessToken(id, ["resident"]);
    const other = signAccessToken("507f1f77bcf86cd799439098", ["resident"]);
    await revoquerAcces([id]);
    expect(() => verifyAccessToken(old)).toThrow("Revoked");
    expect(verifyAccessToken(other).roles).toEqual(["resident"]);
    await Bun.sleep(2);
    expect(verifyAccessToken(signAccessToken(id, ["resident"])).sub).toBe(id);
    save.mockRestore();
  });

  test("easy passwords are refused, ordinary ones are not", () => {
    for (const p of ["password1", "Password123!", "P@ssw0rd1", "azerty2026", "Algerie213", "admin1234", "abc12345", "a1234567", "MotDePasse1"]) expect([p, motDePasseCourant(p)]).toEqual([p, true]);
    for (const p of ["olive4table", "Maison-verte7", "kR7mPq2xWz", "9chats noirs"]) expect([p, motDePasseCourant(p)]).toEqual([p, false]);
  });

  test("phone codes follow the standard, once each", () => {
    const secret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ"; // RFC 6238 test key
    expect(codeTotp(secret, Math.floor(59 / 30))).toBe("287082");
    expect(codeTotp(secret, Math.floor(1111111109 / 30))).toBe("081804");
    expect(pasDuCode(secret, "287082", 0, 59_000)).toBe(1);
    expect(pasDuCode(secret, "287082", 1, 59_000)).toBeNull();
    expect(pasDuCode(secret, "287082", 0, 200_000)).toBeNull();
  });

  test("an invented address does not change who is counted", () => {
    const from = (xff: string) => connectionKey(fakeReq({ headers: { "x-forwarded-for": xff }, socket: { remoteAddress: "203.0.113.9" } } as never));
    expect(from("1.1.1.1")).toBe(from("2.2.2.2"));
  });
});
