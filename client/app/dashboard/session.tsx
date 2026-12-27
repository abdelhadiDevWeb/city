"use client";

import { KeyRound, LogOut } from "lucide-react";
import { useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useState, type FormEvent, type ReactNode } from "react";
import {
  ApiError,
  changePassword,
  getMeWithSubscription,
  logout as apiLogout,
  passwordProblem,
  PASSWORD_RULE,
  type Account,
  type SubscriptionInfo,
} from "@/lib/api";
import { useI18n } from "@/lib/i18n";

type SessionValue = {
  account: Account;
  abonnement: SubscriptionInfo;
  logout: () => Promise<void>;
  // Called after the account changes (profile edit, password change).
  setAccount: (account: Account) => void;
};

const SessionContext = createContext<SessionValue | null>(null);

// Nothing under /dashboard renders until the backend has verified the access token
// (signature, expiry, issuer/audience, and that the account still exists) via /api/me.
export function SessionGate({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [account, setAccount] = useState<Account | null>(null);
  const [abonnement, setAbonnement] = useState<SubscriptionInfo>(null);
  const [unreachable, setUnreachable] = useState(false);
  const { tText } = useI18n();

  useEffect(() => {
    let active = true;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const check = () =>
      getMeWithSubscription()
        .then((me) => {
          if (!active) return;
          setAccount(me.account);
          setAbonnement(me.abonnement);
        })
        .catch((err) => {
          if (!active) return;
          if (err instanceof ApiError && (err.status === 401 || err.status === 403)) return router.replace("/login");
          // Server unreachable: the session may still be valid, so keep trying instead of signing out.
          setUnreachable(true);
          retry = setTimeout(check, 4000);
        });
    void check();
    return () => {
      active = false;
      clearTimeout(retry);
    };
  }, [router]);

  if (!account) {
    return (
      <div className="flex min-h-screen flex-1 flex-col items-center justify-center gap-4 bg-background px-6 text-center">
        {unreachable && (
          <p role="alert" className="max-w-sm text-sm text-stone-600">
            {tText("Le serveur ne répond pas. Nouvelle tentative automatique, vous restez connecté.")}
          </p>
        )}
        <span aria-label="Checking your session" className="h-8 w-8 animate-spin rounded-full border-2 border-stone-300 border-t-accent" />
      </div>
    );
  }

  async function logout() {
    try {
      await apiLogout();
    } finally {
      router.replace("/login");
    }
  }

  // First login with a password someone else chose: nothing else until it is replaced.
  if (account.mustChangePassword) {
    return <ForcedPasswordChange onDone={setAccount} onLogout={logout} />;
  }

  return <SessionContext.Provider value={{ account, abonnement, logout, setAccount }}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionValue {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error("useSession must be used inside <SessionGate>");
  return ctx;
}

const input =
  "block w-full rounded-xl border border-stone-300 bg-white px-4 py-3 text-sm text-ink placeholder:text-stone-400 shadow-sm outline-none transition focus:border-accent focus:ring-4 focus:ring-accent/15";

function ForcedPasswordChange({ onDone, onLogout }: { onDone: (account: Account) => void; onLogout: () => Promise<void> }) {
  const { tText } = useI18n();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    const problem = passwordProblem(next);
    if (problem) return setError(tText(problem));
    if (next !== confirm) return setError(tText("Les deux mots de passe ne correspondent pas."));
    setSaving(true);
    try {
      onDone(await changePassword(current, next));
    } catch (err) {
      setError(err instanceof Error ? tText(err.message) : tText("Une erreur est survenue."));
      setSaving(false);
    }
  }

  return (
    <main className="flex min-h-screen flex-1 items-center justify-center bg-background px-4 py-10">
      <form onSubmit={onSubmit} className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-6 shadow-sm sm:p-8">
        <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-stone-100 text-ink">
          <KeyRound className="h-6 w-6" aria-hidden />
        </span>
        <h1 className="mt-4 text-xl font-bold text-ink">{tText("Choisissez votre mot de passe")}</h1>
        <p className="mt-1 text-sm text-stone-500">
          {tText("Votre compte a été créé avec un mot de passe temporaire. Remplacez-le par un mot de passe que vous seul connaissez.")}
        </p>

        <div className="mt-6 space-y-4">
          <label className="block text-sm font-medium text-ink">
            {tText("Mot de passe temporaire")}
            <input type="password" required autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} className={`${input} mt-1.5`} />
          </label>
          <label className="block text-sm font-medium text-ink">
            {tText("Nouveau mot de passe")}
            <input type="password" required minLength={8} autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} className={`${input} mt-1.5`} />
            <span className="mt-1 block text-xs font-normal text-stone-500">{tText(PASSWORD_RULE)}</span>
          </label>
          <label className="block text-sm font-medium text-ink">
            {tText("Confirmer le mot de passe")}
            <input type="password" required autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} className={`${input} mt-1.5`} />
          </label>
        </div>

        {error && (
          <p role="alert" className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </p>
        )}

        <button type="submit" disabled={saving} className="mt-6 inline-flex w-full items-center justify-center rounded-xl bg-ink px-4 py-3 text-sm font-semibold text-white transition hover:bg-ink/90 disabled:opacity-60">
          {saving ? tText("Enregistrement...") : tText("Enregistrer et continuer")}
        </button>
        <button type="button" onClick={() => void onLogout()} className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-medium text-stone-500 hover:text-ink">
          <LogOut className="h-4 w-4" aria-hidden />
          {tText("Se déconnecter")}
        </button>
      </form>
    </main>
  );
}
