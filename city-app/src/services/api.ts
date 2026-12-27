import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import { getSocketUrl } from '@/utils/socket';

// The refresh token stays in the device keychain / keystore so the resident stays signed in
// across restarts. The access token (short-lived) only lives in memory.
const REFRESH_KEY = 'city.refreshToken';

let accessToken: string | null = null;
let refreshInFlight: Promise<boolean> | null = null;
let onSessionLost: (() => void) | null = null;
let onAccessToken: ((token: string | null) => void) | null = null;

async function readRefresh(): Promise<string | null> {
  try {
    if (Platform.OS === 'web') return await AsyncStorage.getItem(REFRESH_KEY);
    return await SecureStore.getItemAsync(REFRESH_KEY);
  } catch {
    return null;
  }
}

async function writeRefresh(token: string | null): Promise<void> {
  try {
    if (Platform.OS === 'web') {
      if (token) await AsyncStorage.setItem(REFRESH_KEY, token);
      else await AsyncStorage.removeItem(REFRESH_KEY);
      return;
    }
    if (token) await SecureStore.setItemAsync(REFRESH_KEY, token);
    else await SecureStore.deleteItemAsync(REFRESH_KEY);
  } catch {
    // Storage unavailable: the session just won't survive a restart.
  }
}

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly code?: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export type ServerAccount = {
  id: string;
  type: 'User' | 'Admin' | 'SuperAdmin';
  roles: string[];
  prenom?: string;
  nom?: string;
  email: string;
  telephone?: string;
  idResidence?: string | null;
  idBatiment?: string | null;
  idAppartement?: string | null;
  mustChangePassword?: boolean;
  createdAt?: string;
  residence?: { id: string; nom: string; localisation: string } | null;
  batiment?: { id: string; nom: string } | null;
  appartement?: { id: string; nom: string; etage: number } | null;
};

type SessionPayload = { account: ServerAccount; accessToken: string; refreshToken: string };

export function setSessionListeners(listeners: { onLost?: () => void; onAccessToken?: (token: string | null) => void }) {
  onSessionLost = listeners.onLost ?? null;
  onAccessToken = listeners.onAccessToken ?? null;
}

export function getAccessToken(): string | null {
  return accessToken;
}

async function storeSession(session: SessionPayload) {
  accessToken = session.accessToken;
  await writeRefresh(session.refreshToken);
  onAccessToken?.(accessToken);
}

export async function clearSession() {
  accessToken = null;
  await writeRefresh(null);
  onAccessToken?.(null);
}

const TIMEOUT_MS = 15000;

async function rawFetch(path: string, init: { method?: string; body?: unknown; auth?: boolean } = {}): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  const headers: Record<string, string> = { accept: 'application/json', 'x-mobile-app': 'true' };
  if (init.body !== undefined) headers['content-type'] = 'application/json';
  if (init.auth !== false && accessToken) headers.authorization = `Bearer ${accessToken}`;
  try {
    return await fetch(`${getSocketUrl()}/api${path}`, {
      method: init.method ?? 'GET',
      headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: controller.signal,
      // The mobile app never relies on cookies.
      credentials: 'omit',
    });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new ApiError(0, 'Le serveur ne répond pas. Vérifiez votre connexion et réessayez.');
    }
    throw new ApiError(0, 'Pas de connexion internet. Vos données s’afficheront dès le retour du réseau.');
  } finally {
    clearTimeout(timer);
  }
}

async function parse(res: Response): Promise<Record<string, unknown>> {
  const text = await res.text();
  if (!text) return {};
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    return {};
  }
}

// Rotates the session with the stored refresh token. Concurrent callers share one attempt
// (refresh tokens are single-use: two parallel refreshes would revoke the session).
export function refreshSession(): Promise<boolean> {
  if (!refreshInFlight) {
    refreshInFlight = (async () => {
      const refreshToken = await readRefresh();
      if (!refreshToken) return false;
      const res = await rawFetch('/auth/refresh', { method: 'POST', body: { refreshToken }, auth: false });
      if (!res.ok) {
        if (res.status === 401 || res.status === 403) {
          await clearSession();
          return false;
        }
        // Server busy or restarting: the saved session is still good, let the caller retry.
        throw new ApiError(0, 'Le serveur ne répond pas. Réessayez dans un instant.');
      }
      await storeSession((await parse(res)) as unknown as SessionPayload);
      return true;
    })().finally(() => {
      refreshInFlight = null;
    });
  }
  return refreshInFlight;
}

export async function api<T = Record<string, unknown>>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  if (!accessToken) await refreshSession();
  let res = await rawFetch(path, init);
  if (res.status === 401 && (await refreshSession())) {
    res = await rawFetch(path, init);
  }
  const body = await parse(res);
  if (!res.ok) {
    if (res.status === 401) {
      await clearSession();
      onSessionLost?.();
    }
    throw new ApiError(res.status, String(body.message ?? `Erreur ${res.status}`), body.code as string | undefined);
  }
  return body as T;
}

export async function login(email: string, password: string): Promise<ServerAccount> {
  const res = await rawFetch('/auth/login', { method: 'POST', body: { email: email.trim().toLowerCase(), password }, auth: false });
  const body = await parse(res);
  if (!res.ok) {
    const message =
      res.status === 401 ? 'Email ou mot de passe incorrect.' : res.status === 429 ? 'Trop de tentatives. Patientez une minute.' : String(body.message ?? 'Connexion impossible.');
    throw new ApiError(res.status, message);
  }
  const session = body as unknown as SessionPayload;
  if (session.account.type !== 'User') {
    // Staff use the web dashboard; don't keep their session on a resident device.
    await rawFetch('/auth/logout', { method: 'POST', body: { refreshToken: session.refreshToken }, auth: false }).catch(() => {});
    throw new ApiError(403, 'Cette application est réservée aux résidents. Les gestionnaires utilisent le tableau de bord web.');
  }
  await storeSession(session);
  return session.account;
}

// Restores the session saved on the device, if any. Throws when the server can't be reached:
// that is not a reason to sign the resident out.
export async function resumeSession(): Promise<ServerAccount | null> {
  if (!(await refreshSession())) return null;
  try {
    return (await api<{ account: ServerAccount }>('/me')).account;
  } catch (err) {
    if (err instanceof ApiError && (err.status === 401 || err.status === 403)) return null;
    throw err;
  }
}

export async function logout(): Promise<void> {
  const refreshToken = await readRefresh();
  if (refreshToken) {
    await rawFetch('/auth/logout', { method: 'POST', body: { refreshToken }, auth: false }).catch(() => {});
  }
  await clearSession();
}

export async function changePassword(currentPassword: string, newPassword: string): Promise<ServerAccount> {
  const res = await rawFetch('/auth/change-password', { method: 'POST', body: { currentPassword, newPassword } });
  const body = await parse(res);
  if (!res.ok) throw new ApiError(res.status, String(body.message ?? 'Modification impossible.'));
  const session = body as unknown as SessionPayload;
  await storeSession(session);
  return session.account;
}

export const PASSWORD_RULE = 'Au moins 8 caractères, dont une lettre et un chiffre.';
export function passwordProblem(password: string): string | null {
  return /^(?=.*[a-zA-Z])(?=.*\d).{8,128}$/.test(password) ? null : PASSWORD_RULE;
}

// Uploads a photo picked on the device (file://, blob: or data: URI) and returns the server
// path to put in a post. The server checks the real format (JPEG, PNG, WEBP) and size (5 MB).
export async function uploadPostImage(localUri: string): Promise<string> {
  const blob = await (await fetch(localUri)).blob();
  if (blob.size > 5 * 1024 * 1024) throw new ApiError(413, 'Image trop volumineuse (5 Mo maximum).');
  if (!accessToken) await refreshSession();
  const send = () =>
    fetch(`${getSocketUrl()}/api/posts/images`, {
      method: 'PUT',
      headers: {
        'x-mobile-app': 'true',
        'content-type': blob.type && blob.type.startsWith('image/') ? blob.type : 'application/octet-stream',
        ...(accessToken ? { authorization: `Bearer ${accessToken}` } : {}),
      },
      body: blob,
      credentials: 'omit',
    });
  let res = await send().catch(() => null);
  if (res?.status === 401 && (await refreshSession())) res = await send().catch(() => null);
  if (!res) throw new ApiError(0, 'Envoi de la photo impossible : vérifiez votre connexion.');
  const body = await parse(res);
  if (!res.ok) throw new ApiError(res.status, String(body.message ?? 'Envoi de la photo impossible.'));
  return String(body.imageUrl);
}

// Images stored by the server are referenced by path ("/api/…"); make them loadable.
export function resolveImageUrl(url?: string | null): string | undefined {
  if (!url) return undefined;
  return url.startsWith('/api/') ? `${getSocketUrl()}${url}` : url;
}
