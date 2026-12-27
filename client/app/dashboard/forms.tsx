"use client";

import { KeyRound } from "lucide-react";
import { Children, isValidElement, cloneElement, useId, useState, type ReactNode, type SelectHTMLAttributes } from "react";
import { Field, button, describeError, inputClass } from "./ui";
import { useI18n } from "@/lib/i18n";

export type FormErrorState = { message: string; details: string[] } | null;

export const formText = (form: FormData, key: string) => String(form.get(key) ?? "").trim();

export function useSubmit() {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<FormErrorState>(null);

  async function run(action: () => Promise<void>) {
    setSubmitting(true);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(describeError(err));
      setSubmitting(false);
    }
  }

  return { submitting, error, run };
}

export function ModalActions({ submitting, label, onCancel }: { submitting: boolean; label: string; onCancel: () => void }) {
  const { tText } = useI18n();
  return (
    <div className="flex justify-end gap-2 pt-2">
      <button type="button" onClick={onCancel} className={button("secondary")}>
        {tText("Annuler")}
      </button>
      <button type="submit" disabled={submitting} className={button("primary")}>
        {submitting && <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden />}
        {submitting ? tText("Enregistrement...") : tText(label)}
      </button>
    </div>
  );
}

function generatePassword(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(18));
  const chars = Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
  return `${chars.slice(0, 6)}-${chars.slice(6, 12)}-${chars.slice(12)}`;
}

export function PasswordField({
  value,
  onChange,
  label = "Mot de passe initial",
  hint = "12 caractères minimum. Transmettez-le à la personne de façon sécurisée.",
  required = true,
}: {
  value: string;
  onChange: (value: string) => void;
  label?: string;
  hint?: string;
  required?: boolean;
}) {
  const { tText } = useI18n();
  return (
    <div className="space-y-1.5">
      <div className="flex items-end gap-2">
        <div className="flex-1">
          <Field
            label={tText(label)}
            name="password"
            type="text"
            required={required}
            minLength={12}
            maxLength={128}
            autoComplete="new-password"
            spellCheck={false}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            className="font-mono"
          />
        </div>
        <button type="button" onClick={() => onChange(generatePassword())} className={`${button("secondary")} shrink-0`}>
          <KeyRound className="h-4 w-4" aria-hidden />
          {tText("Générer")}
        </button>
      </div>
      {hint && <p className="text-xs text-stone-500">{tText(hint)}</p>}
    </div>
  );
}

export function SelectField({ label, children, ...props }: { label: string; children: ReactNode } & SelectHTMLAttributes<HTMLSelectElement>) {
  const { tText } = useI18n();
  const id = useId();

  const translatedChildren = Children.map(children, (child) => {
    if (isValidElement(child) && (child as any).props && typeof (child as any).props.children === "string") {
      return cloneElement(child as any, {}, tText((child as any).props.children));
    }
    return child;
  });

  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-xs font-semibold text-stone-700">
        {tText(label)}
      </label>
      <select id={id} className={inputClass} {...props}>
        {translatedChildren}
      </select>
    </div>
  );
}

// Shown once after an account is created or its password reset: the password is never shown again.
export function OneTimeCredentials({ email, password, onDone }: { email: string; password: string; onDone: () => void }) {
  const { tText } = useI18n();
  const [copied, setCopied] = useState<"tout" | "mdp" | null>(null);

  async function copy(what: "tout" | "mdp") {
    try {
      await navigator.clipboard.writeText(what === "mdp" ? password : `${tText("Identifiant")} : ${email}\n${tText("Mot de passe temporaire")} : ${password}`);
      setCopied(what);
    } catch {
      // Clipboard blocked: the user can still read and type it.
    }
  }

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
        {tText("Notez ces identifiants maintenant : le mot de passe ne sera plus affiché. Il devra être changé à la première connexion.")}
      </div>
      <dl className="space-y-2 rounded-xl border border-stone-200 bg-stone-50/70 p-4 text-sm">
        <div className="flex justify-between gap-4">
          <dt className="text-stone-500">{tText("Identifiant")}</dt>
          <dd className="font-medium text-ink">{email}</dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt className="text-stone-500">{tText("Mot de passe temporaire")}</dt>
          <dd className="font-mono font-semibold text-ink">{password}</dd>
        </div>
      </dl>
      <div className="flex flex-wrap justify-end gap-3">
        <button type="button" onClick={() => void copy("tout")} className={button("secondary")}>
          {copied === "tout" ? tText("Copié") : tText("Copier tout")}
        </button>
        <button type="button" onClick={() => void copy("mdp")} className={button("secondary")}>
          <KeyRound className="h-4 w-4" aria-hidden />
          {copied === "mdp" ? tText("Copié") : tText("Copier le mot de passe")}
        </button>
        <button type="button" onClick={onDone} className={button("primary")}>
          {tText("Terminé")}
        </button>
      </div>
    </div>
  );
}
