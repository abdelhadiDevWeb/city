import { clearAllCache } from "./cache";

export type Role = "super_admin" | "admin" | "sub_admin";

type AccountBase = {
  id: string;
  email: string;
  roles: Role[];
  createdAt: string;
  updatedAt: string;
  // First login with a password someone else chose: it must be replaced before anything else.
  mustChangePassword?: boolean;
};

// The paid subscription that keeps an admin / sub-admin account active (from GET /me).
export type SubscriptionInfo = {
  nom: string | null;
  debut: string;
  fin: string;
  joursRestants: number;
  renouvele: boolean;
  alerte: boolean;
  payeParAdmin: boolean;
} | null;

export type Account =
  | (AccountBase & { type: "SuperAdmin"; nomComplet: string; deuxEtapesActif?: boolean })
  | (AccountBase & {
      type: "Admin";
      prenom: string;
      nom: string;
      telephone: string;
      wilaya: string;
      daira: string;
      baladia: string;
      role: "admin" | "sub_admin";
      idResidence: string | null;
      idBatiment: string | null;
    });

type ApiBody = { ok: boolean; message?: string; details?: string[] } & Record<string, unknown>;

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly details: string[] = [],
    public readonly code?: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

// Kept in memory only (never localStorage) so an XSS bug can't read a long-lived credential.
// The refresh token lives in an httpOnly cookie the JS can't touch.
let accessToken: string | null = null;
let csrfToken: string | null = null;
let refreshInFlight: Promise<Account | null> | null = null;

async function parse(res: Response): Promise<ApiBody> {
  const text = await res.text();
  if (!text) return { ok: res.ok };
  try {
    return JSON.parse(text) as ApiBody;
  } catch {
    // Not JSON: the answer comes from the web server in front of the API, which is down.
    if (res.status >= 500) return { ok: false, message: "Serveur injoignable. Vérifiez votre connexion." };
    return { ok: false, message: res.statusText || "Unexpected response" };
  }
}

async function fetchCsrfToken(): Promise<string> {
  const res = await fetch("/api/auth/csrf", { credentials: "same-origin", cache: "no-store" });
  const body = await parse(res);
  if (!res.ok || typeof body.csrfToken !== "string") {
    throw new ApiError(res.status, body.message ?? "Could not get CSRF token");
  }
  csrfToken = body.csrfToken;
  return csrfToken;
}

type RequestOptions = {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  auth?: boolean;
  // Sent as-is (file uploads) instead of JSON.
  rawBody?: Blob;
  headers?: Record<string, string>;
};

async function send(path: string, { method = "GET", body, auth = true, rawBody, headers: extra }: RequestOptions): Promise<Response> {
  if (auth && !accessToken) {
    await refreshSession();
  }
  const headers: Record<string, string> = { accept: "application/json", ...extra };
  if (body !== undefined && !rawBody) headers["content-type"] = "application/json";
  if (method !== "GET") headers["x-csrf-token"] = csrfToken ?? (await fetchCsrfToken());
  if (auth && accessToken) headers.authorization = `Bearer ${accessToken}`;

  return fetch(`/api${path}`, {
    method,
    headers,
    body: rawBody ?? (body === undefined ? undefined : JSON.stringify(body)),
    credentials: "same-origin",
    cache: "no-store",
  });
}

// Same auth / CSRF / retry handling as apiRequest, but returns the raw Response (downloads, uploads).
export async function apiRaw(path: string, options: RequestOptions = {}): Promise<Response> {
  let res = await send(path, options);
  if (res.status === 403 && options.method && options.method !== "GET") {
    const body = await parse(res.clone());
    if (/csrf/i.test(body.message ?? "")) {
      await fetchCsrfToken();
      res = await send(path, options);
    }
  }
  if (res.status === 401 && options.auth !== false && (await refreshSession())) {
    res = await send(path, options);
  }
  if (!res.ok) {
    const body = await parse(res);
    throw new ApiError(res.status, body.message ?? `Request failed (${res.status})`, body.details, body.code as string | undefined);
  }
  return res;
}

// Downloads a file from the API (CSV report, attached document) and hands it to the browser.
export async function downloadFromApi(path: string, fallbackName: string): Promise<void> {
  const res = await apiRaw(path);
  const disposition = res.headers.get("content-disposition") ?? "";
  const match = /filename\*=UTF-8''([^;]+)|filename="([^"]+)"/i.exec(disposition);
  const name = match ? decodeURIComponent(match[1] ?? match[2] ?? fallbackName) : fallbackName;
  const url = URL.createObjectURL(await res.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export async function apiRequest<T = ApiBody>(path: string, options: RequestOptions = {}): Promise<T> {
  let res = await send(path, options);
  let body = await parse(res);

  // CSRF token expired or the session cookie was reset: get a fresh one and retry once.
  if (res.status === 403 && /csrf/i.test(body.message ?? "")) {
    await fetchCsrfToken();
    res = await send(path, options);
    body = await parse(res);
  }

  // Access token expired: rotate the session and retry once.
  if (res.status === 401 && options.auth !== false) {
    if (await refreshSession()) {
      res = await send(path, options);
      body = await parse(res);
    }
  }

  if (!res.ok) throw new ApiError(res.status, body.message ?? `Request failed (${res.status})`, body.details, body.code as string | undefined);
  return body as T;
}

type SessionResponse = { ok: true; account: Account; accessToken: string };

async function doRefresh(): Promise<Account | null> {
  try {
    const { account, accessToken: token } = await apiRequest<SessionResponse>("/auth/refresh", {
      method: "POST",
      auth: false,
    });
    accessToken = token;
    return account;
  } catch (err) {
    accessToken = null;
    // Only a clear refusal means "signed out". A server that is down or busy says nothing about
    // the session, so the caller gets the error and can try again.
    if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
      // Signed out or blocked while a page is open: its empty tables would look like real figures.
      if (window.location.pathname.startsWith("/dashboard")) window.location.replace("/login");
      return null;
    }
    throw err;
  }
}

// Refresh tokens are single-use: two concurrent refreshes (React StrictMode double effects,
// or two open tabs) would look like token theft and revoke the session. So refreshes are
// de-duplicated within the tab and serialized across tabs with the Web Locks API.
export function refreshSession(): Promise<Account | null> {
  if (!refreshInFlight) {
    const run = async (): Promise<Account | null> => {
      if (typeof navigator !== "undefined" && navigator.locks) {
        return await navigator.locks.request("city-auth-refresh", doRefresh);
      }
      return doRefresh();
    };
    refreshInFlight = run().finally(() => {
      refreshInFlight = null;
    });
  }
  return refreshInFlight;
}

export const RESIDENT_ON_WEB_MESSAGE = "Les résidents se connectent depuis l'application mobile CITY.";

// The dashboard is for staff only. Residents share the login endpoint (their account type is
// "User"), so they are turned away here and signed out instead of landing on pages that all 403.
function isStaffAccount(account: { type?: string }): boolean {
  return account.type === "SuperAdmin" || account.type === "Admin";
}

export async function login(email: string, password: string, code?: string): Promise<Account> {
  const res = await apiRequest<SessionResponse>("/auth/login", { method: "POST", body: { email, password, ...(code ? { code } : {}) }, auth: false });
  accessToken = res.accessToken;
  if (!isStaffAccount(res.account)) {
    await logout().catch(() => {});
    throw new ApiError(403, RESIDENT_ON_WEB_MESSAGE);
  }
  return res.account;
}

export async function logout(): Promise<void> {
  try {
    await apiRequest("/auth/logout", { method: "POST", auth: false });
  } finally {
    accessToken = null;
    clearAllCache();
  }
}

export async function logoutAll(): Promise<void> {
  try {
    await apiRequest("/auth/logout-all", { method: "POST" });
  } finally {
    accessToken = null;
    clearAllCache();
  }
}

export async function getMe(): Promise<Account> {
  return (await getMeWithSubscription()).account;
}

export async function getMeWithSubscription(): Promise<{ account: Account; abonnement: SubscriptionInfo }> {
  const res = await apiRequest<{ ok: true; account: Account; abonnement?: SubscriptionInfo }>("/me");
  if (!isStaffAccount(res.account)) {
    await logout().catch(() => {});
    throw new ApiError(403, RESIDENT_ON_WEB_MESSAGE);
  }
  return { account: res.account, abonnement: res.abonnement ?? null };
}

// Checks the current password, sets the new one, and signs out every other session.
// This tab gets a fresh session in return.
export async function changePassword(currentPassword: string, newPassword: string): Promise<Account> {
  const res = await apiRequest<SessionResponse>("/auth/change-password", { method: "POST", body: { currentPassword, newPassword } });
  accessToken = res.accessToken;
  clearAllCache();
  return res.account;
}

// Second step at sign-in (Super Admins).
export const preparerDeuxEtapes = (password: string) => apiRequest<{ secret: string; adresse: string }>("/auth/deux-etapes/preparer", { method: "POST", body: { password } });
export const activerDeuxEtapes = async (code: string) => (await apiRequest<{ codesSecours: string[] }>("/auth/deux-etapes/activer", { method: "POST", body: { code } })).codesSecours;
export const desactiverDeuxEtapes = (password: string, code: string) => apiRequest("/auth/deux-etapes/desactiver", { method: "POST", body: { password, code } });

export const PASSWORD_RULE = "Au moins 8 caractères, dont une lettre et un chiffre.";
export function passwordProblem(password: string): string | null {
  return /^(?=.*[a-zA-Z])(?=.*\d).{8,128}$/.test(password) ? null : PASSWORD_RULE;
}

export async function getHealth(): Promise<boolean> {
  try {
    const res = await apiRequest<{ ok: boolean }>("/health", { auth: false });
    return res.ok === true;
  } catch {
    return false;
  }
}

export function getAccessToken(): string | null {
  return accessToken;
}

