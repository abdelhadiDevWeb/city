import { describe, expect, test } from "bun:test";
import type { Request, Response } from "express";
import Joi from "joi";

import { requireAuth, requireRole } from "../middleware/auth";
import { csrfProtection } from "../middleware/csrf";
import { validate } from "../middleware/validate";
import { money, periode, withBody } from "../routes/schemas";
import { addMonths } from "../services/abonnement.service";
import { outcome } from "../services/assemblees.service";
import { contractStatut } from "../services/documents.service";
import { periodeLabel } from "../services/finances.service";
import { toCsv } from "../services/rapports.service";
import { assertCanEditRecord, assertResidenceWriter, type StaffScope } from "../services/scope.service";
import { generateTemporaryPassword, signAccessToken, verifyAccessToken } from "../services/token.service";
import { roomsFor } from "../socket";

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

describe("general assembly majorities", () => {
  test("Art. 24: more for than against among votes cast", () => {
    expect(outcome("Art. 24 (Majorité simple)", 300, 200, 1000, false)).toBe("Approuvée");
    expect(outcome("Art. 24 (Majorité simple)", 200, 300, 1000, false)).toBe("En cours");
    expect(outcome("Art. 24 (Majorité simple)", 200, 300, 1000, true)).toBe("Rejetée");
  });

  test("Art. 25: more than half of all tantièmes", () => {
    expect(outcome("Art. 25 (Majorité absolue)", 500, 0, 1000, true)).toBe("Rejetée");
    expect(outcome("Art. 25 (Majorité absolue)", 501, 0, 1000, false)).toBe("Approuvée");
  });

  test("Art. 26: two thirds of all tantièmes", () => {
    expect(outcome("Art. 26 (Double majorité)", 666, 0, 1000, true)).toBe("Rejetée");
    expect(outcome("Art. 26 (Double majorité)", 667, 0, 1000, false)).toBe("Approuvée");
  });
});

describe("contract status", () => {
  const now = new Date("2026-11-23T12:00:00Z");
  test("is derived from the end date", () => {
    expect(contractStatut("2026-11-01", now)).toBe("Expiré");
    expect(contractStatut("10/12/2026", now)).toBe("Expire bientôt");
    expect(contractStatut("2027-06-30", now)).toBe("Actif");
    expect(contractStatut(undefined, now)).toBe("Actif");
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

describe("CSV exports", () => {
  test("neutralise spreadsheet formulas and quote special characters", () => {
    const csv = toCsv([{ Nom: "=HYPERLINK(\"http://evil\")", Note: "a;b", Montant: 3500 }]);
    expect(csv.startsWith("﻿")).toBe(true);
    expect(csv).toContain(`"'=HYPERLINK(""http://evil"")"`);
    expect(csv).toContain(`"a;b"`);
    expect(csv).toContain("3500");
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
