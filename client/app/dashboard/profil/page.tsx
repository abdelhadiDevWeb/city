"use client";

import { ShieldCheck, ShieldPlus } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { activerDeuxEtapes, changePassword, desactiverDeuxEtapes, passwordProblem, PASSWORD_RULE, preparerDeuxEtapes } from "@/lib/api";
import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import {
  createSuperAdmin,
  deleteSuperAdmin,
  listSuperAdmins,
  updateSuperAdmin,
  type SuperAdminAccount,
} from "@/lib/platform-api";
import { ROLE_LABELS, displayName, initials, primaryRole } from "@/lib/roles";
import { ModalActions, PasswordField, formText, useSubmit } from "../forms";
import { useSession } from "../session";
import { useI18n } from "@/lib/i18n";
import {
  ActionGroup,
  ConfirmModal,
  DataTable,
  Field as InputField,
  FormError,
  Modal,
  PageHeader,
  Pill,
  button,
  card,
  describeError,
  useToast,
  type Column,
} from "../ui";

function Field({ label, value }: { label: string; value: string }) {
  const { tText } = useI18n();
  return (
    <div className="space-y-1">
      <dt className="text-xs font-bold text-stone-500">{tText(label)}</dt>
      <dd className="text-sm font-medium text-ink">{value}</dd>
    </div>
  );
}

export default function ProfilePage() {
  const { account } = useSession();
  const { tText } = useI18n();
  const role = primaryRole(account);

  return (
    <div className="space-y-6">
      <PageHeader title={tText("Mon profil")} />

      <section className={`${card} p-6 sm:p-8`}>
        <div className="flex items-center gap-4 border-b border-stone-100 pb-6">
          <span aria-hidden className="flex h-14 w-14 items-center justify-center rounded-full bg-stone-100 text-lg font-semibold text-ink">
            {initials(account)}
          </span>
          <div className="min-w-0">
            <p className="truncate text-lg font-bold text-ink">{displayName(account)}</p>
            <p className="truncate text-sm text-stone-500">{account.email}</p>
          </div>
        </div>

        <dl className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {account.type === "SuperAdmin" ? (
            <>
              <Field label="Nom complet" value={account.nomComplet} />
              <Field label="Email" value={account.email} />
              <Field label="Rôle" value={tText(ROLE_LABELS[role])} />
            </>
          ) : (
            <>
              <Field label="Prénom" value={account.prenom} />
              <Field label="Nom" value={account.nom} />
              <Field label="Email" value={account.email} />
              <Field label="Téléphone" value={account.telephone} />
              <Field label="Rôle" value={tText(ROLE_LABELS[role])} />
              <Field label="Wilaya" value={account.wilaya} />
              <Field label="Daïra" value={account.daira} />
              <Field label="Baladia" value={account.baladia} />
            </>
          )}
          <Field label="Membre depuis" value={new Date(account.createdAt).toLocaleDateString("fr-FR")} />
        </dl>
      </section>

      <ChangePasswordSection />

      {role === "super_admin" && <DeuxEtapesSection />}

      {role === "super_admin" && <SuperAdminsSection currentId={account.id} />}
    </div>
  );
}

function ChangePasswordSection() {
  const { tText } = useI18n();
  const notify = useToast();
  const { setAccount } = useSession();
  const { submitting, error, run } = useSubmit();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLocalError(null);
    const problem = passwordProblem(next);
    if (problem) return setLocalError(tText(problem));
    if (next !== confirm) return setLocalError(tText("Les deux mots de passe ne correspondent pas."));
    void run(async () => {
      setAccount(await changePassword(current, next));
      setCurrent("");
      setNext("");
      setConfirm("");
      notify(tText("Mot de passe modifié. Vos autres sessions ont été déconnectées."));
    });
  }

  return (
    <section className={`${card} p-6 sm:p-8`}>
      <h2 className="text-base font-semibold text-ink">
        {tText("Changer mon mot de passe")}
      </h2>
      <p className="mt-1 text-sm text-stone-500">{tText("Toutes vos autres sessions seront déconnectées.")}</p>
      <form onSubmit={onSubmit} className="mt-5 grid gap-4 sm:grid-cols-3">
        <InputField label="Mot de passe actuel" type="password" required autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
        <InputField label="Nouveau mot de passe" type="password" required minLength={8} autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} hint={PASSWORD_RULE} />
        <InputField label="Confirmer" type="password" required autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        <div className="sm:col-span-3">
          <FormError error={localError ? { message: localError, details: [] } : error} />
          <button type="submit" disabled={submitting} className={`${button("primary")} mt-2`}>
            {submitting ? tText("Enregistrement...") : tText("Mettre à jour le mot de passe")}
          </button>
        </div>
      </form>
    </section>
  );
}

function DeuxEtapesSection() {
  const { tText } = useI18n();
  const notify = useToast();
  const { account, setAccount } = useSession();
  const actif = account.type === "SuperAdmin" && account.deuxEtapesActif === true;
  const [ouvert, setOuvert] = useState(false);
  const [cle, setCle] = useState<{ secret: string; adresse: string } | null>(null);
  const [codesSecours, setCodesSecours] = useState<string[] | null>(null);

  function fermer() {
    if (codesSecours && account.type === "SuperAdmin") setAccount({ ...account, deuxEtapesActif: true });
    setOuvert(false);
    setCle(null);
    setCodesSecours(null);
  }

  async function envoyer(form: FormData) {
    const password = String(form.get("password") ?? "");
    const code = formText(form, "code");
    if (actif) {
      await desactiverDeuxEtapes(password, code);
      if (account.type === "SuperAdmin") setAccount({ ...account, deuxEtapesActif: false });
      notify(tText("Connexion en deux étapes désactivée."));
      setOuvert(false);
    } else if (cle) setCodesSecours(await activerDeuxEtapes(code));
    else setCle(await preparerDeuxEtapes(password));
  }

  return (
    <section className={`${card} flex flex-wrap items-center justify-between gap-4 p-6 sm:p-8`}>
      <div className="max-w-xl">
        <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
          <ShieldCheck className="h-4 w-4 text-accent" aria-hidden />
          {tText("Connexion en deux étapes")}
          {actif && <Pill tone="success">{tText("Activée")}</Pill>}
        </h2>
        <p className="mt-1 text-sm text-stone-600">
          {tText("En plus du mot de passe, un code de votre téléphone est demandé à chaque connexion. Même si quelqu'un trouve votre mot de passe, il ne peut pas entrer.")}
        </p>
      </div>
      <button type="button" onClick={() => setOuvert(true)} className={button(actif ? "secondary" : "primary")}>
        {tText(actif ? "Désactiver" : "Activer")}
      </button>

      {ouvert && codesSecours && (
        <Modal title="Notez ces codes de secours" description="Si vous perdez votre téléphone, chacun permet de vous connecter une fois. Ils ne seront plus affichés." onClose={fermer}>
          <ul dir="ltr" className="grid grid-cols-2 gap-2 rounded-xl bg-stone-50 p-4 font-mono text-base text-ink">
            {codesSecours.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
          <button type="button" onClick={fermer} className={`${button("primary")} mt-5 w-full`}>
            {tText("Je les ai notés")}
          </button>
        </Modal>
      )}

      {ouvert && !codesSecours && (
        <Modal title="Connexion en deux étapes" onClose={fermer}>
          <EtapeForm key={cle ? "code" : "motDePasse"} label={actif ? "Désactiver" : cle ? "Activer" : "Continuer"} envoyer={envoyer} onCancel={fermer}>
            {cle ? (
              <>
                <p className="text-sm text-ink">{tText("1. Installez Google Authenticator ou Microsoft Authenticator sur votre téléphone.")}</p>
                <p className="text-sm text-ink">{tText("2. Dans cette application, scannez ce code.")}</p>
                <QRCodeSVG value={cle.adresse} size={176} marginSize={2} title={tText("2. Dans cette application, scannez ce code.")} className="mx-auto" />
                <p className="text-xs text-stone-600">
                  {tText("Impossible de scanner ? Tapez cette clé :")}
                  <span dir="ltr" className="mt-1 block break-all font-mono text-sm text-ink">{cle.secret.match(/.{1,4}/g)!.join(" ")}</span>
                </p>
                <p className="text-sm text-ink">{tText("3. Tapez le code à 6 chiffres affiché.")}</p>
                <InputField key="code" label="Code à 6 chiffres" name="code" required inputMode="numeric" autoComplete="one-time-code" minLength={6} maxLength={7} autoFocus />
              </>
            ) : (
              <>
                <InputField key="password" label="Mot de passe actuel" name="password" type="password" required autoComplete="current-password" autoFocus />
                {actif && <InputField label="Code ou code de secours" name="code" required autoComplete="one-time-code" minLength={6} maxLength={20} />}
              </>
            )}
          </EtapeForm>
        </Modal>
      )}
    </section>
  );
}

function EtapeForm({ label, envoyer, onCancel, children }: { label: string; envoyer: (form: FormData) => Promise<void>; onCancel: () => void; children: ReactNode }) {
  const { submitting, error, run } = useSubmit();
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void run(() => envoyer(form));
  }
  return (
    <form onSubmit={onSubmit} className="space-y-4">
      {children}
      <FormError error={error} />
      <ModalActions submitting={submitting} label={label} onCancel={onCancel} />
    </form>
  );
}

function SuperAdminsSection({ currentId }: { currentId: string }) {
  const notify = useToast();
  const { tText } = useI18n();
  const [superAdmins, setSuperAdmins] = useState<SuperAdminAccount[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [creating, setCreating] = useState(false);
  const [editingSuperAdmin, setEditingSuperAdmin] = useState<SuperAdminAccount | null>(null);
  const [deletingSuperAdmin, setDeletingSuperAdmin] = useState<SuperAdminAccount | null>(null);
  const closeModal = useCallback(() => setCreating(false), []);

  useEffect(() => {
    let active = true;
    listSuperAdmins()
      .then((list) => {
        if (!active) return;
        setSuperAdmins(list);
        setError(null);
      })
      .catch((err) => {
        if (active) setError(describeError(err).message);
      });
    return () => {
      active = false;
    };
  }, [version]);

  const columns: Column<SuperAdminAccount>[] = [
    {
      header: "Nom complet",
      cell: (s) => (
        <span className="flex items-center gap-2 font-semibold text-ink">
          {s.nomComplet}
          {s.id === currentId && <Pill tone="brand">{tText("Vous")}</Pill>}
        </span>
      ),
    },
    { header: "Email", cell: (s) => s.email },
    { header: "Créé le", cell: (s) => <span className="text-stone-500">{new Date(s.createdAt).toLocaleDateString("fr-FR")}</span> },
    {
      header: "Actions",
      align: "right",
      cell: (s) => (
        <ActionGroup
          onEdit={() => setEditingSuperAdmin(s)}
          onDelete={s.id !== currentId ? () => setDeletingSuperAdmin(s) : undefined}
        />
      ),
    },
  ];

  return (
    <section id="super-admins" className="scroll-mt-24 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-bold text-ink">
            <ShieldPlus className="h-4 w-4 text-accent" aria-hidden />
            {tText("Super Admins")}{tText(superAdmins ? ` (${superAdmins.length})` : "")}
          </h2>
          <p className="mt-0.5 text-xs text-stone-500">{tText("Les Super Admins ont un accès complet à la plateforme.")}</p>
        </div>
        <button type="button" onClick={() => setCreating(true)} className={button("primary", "sm")}>
          <ShieldPlus className="h-3.5 w-3.5" aria-hidden />
          {tText("Nouveau Super Admin")}
        </button>
      </div>

      {error ? (
        <FormError error={{ message: error, details: [] }} />
      ) : superAdmins ? (
        <DataTable columns={columns} rows={superAdmins} rowKey={(s) => s.id} />
      ) : (
        <div className={`${card} flex items-center justify-center p-10`}>
          <span aria-label="Chargement" className="h-6 w-6 animate-spin rounded-full border-2 border-stone-300 border-t-accent" />
        </div>
      )}

      {creating && (
        <SuperAdminModal
          onClose={closeModal}
          onCreated={(email) => {
            setCreating(false);
            setVersion((v) => v + 1);
            notify(`Compte Super Admin créé pour ${email}.`);
          }}
        />
      )}

      {editingSuperAdmin && (
        <EditSuperAdminModal
          account={editingSuperAdmin}
          onClose={() => setEditingSuperAdmin(null)}
          onUpdated={() => {
            setEditingSuperAdmin(null);
            setVersion((v) => v + 1);
            notify("Compte Super Admin mis à jour avec succès.");
          }}
        />
      )}

      <ConfirmModal
        open={Boolean(deletingSuperAdmin)}
        title="Supprimer le Super Admin"
        message={`Êtes-vous sûr de vouloir supprimer le compte Super Admin de ${deletingSuperAdmin?.nomComplet} (${deletingSuperAdmin?.email}) ?`}
        confirmLabel="Supprimer"
        onConfirm={async () => {
          if (!deletingSuperAdmin) return;
          try {
            await deleteSuperAdmin(deletingSuperAdmin.id);
            setDeletingSuperAdmin(null);
            setVersion((v) => v + 1);
            notify("Super Admin supprimé avec succès.");
          } catch (err) {
            notify(describeError(err).message);
          }
        }}
        onCancel={() => setDeletingSuperAdmin(null)}
      />
    </section>
  );
}

function SuperAdminModal({ onClose, onCreated }: { onClose: () => void; onCreated: (email: string) => void }) {
  const { submitting, error, run } = useSubmit();
  const [password, setPassword] = useState("");

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = formText(form, "email").toLowerCase();
    void run(async () => {
      await createSuperAdmin({ nomComplet: formText(form, "nomComplet"), email, password });
      onCreated(email);
    });
  }

  return (
    <Modal title="Nouveau Super Admin" description="Ce compte aura exactement les mêmes droits que vous. Il pourra se connecter avec cet email et ce mot de passe." onClose={onClose}>
      <form onSubmit={onSubmit} className="space-y-4">
        <InputField label="Nom complet" name="nomComplet" required minLength={2} maxLength={120} autoComplete="off" autoFocus />
        <InputField label="Email" name="email" type="email" required maxLength={254} autoComplete="off" />
        <PasswordField value={password} onChange={setPassword} />
        <FormError error={error} />
        <ModalActions submitting={submitting} label="Créer le Super Admin" onCancel={onClose} />
      </form>
    </Modal>
  );
}

function EditSuperAdminModal({
  account,
  onClose,
  onUpdated,
}: {
  account: SuperAdminAccount;
  onClose: () => void;
  onUpdated: () => void;
}) {
  const { submitting, error, run } = useSubmit();
  const [password, setPassword] = useState("");

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = formText(form, "email").toLowerCase();
    void run(async () => {
      await updateSuperAdmin(account.id, {
        nomComplet: formText(form, "nomComplet"),
        email,
        password: password.trim() ? password : undefined,
      });
      onUpdated();
    });
  }

  return (
    <Modal title="Modifier le Super Admin" description={`Modification du compte de ${account.nomComplet}`} onClose={onClose}>
      <form onSubmit={onSubmit} className="space-y-4">
        <InputField label="Nom complet" name="nomComplet" defaultValue={account.nomComplet} required minLength={2} maxLength={120} autoFocus />
        <InputField label="Adresse email" name="email" type="email" defaultValue={account.email} required maxLength={254} />
        <PasswordField
          value={password}
          onChange={setPassword}
          label="Nouveau mot de passe"
          required={false}
          hint="Laissez vide pour conserver le mot de passe actuel."
        />

        <FormError error={error} />
        <ModalActions submitting={submitting} label="Enregistrer les modifications" onCancel={onClose} />
      </form>
    </Modal>
  );
}

