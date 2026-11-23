import Link from "next/link";

export const metadata = { title: "Page introuvable · City" };

export default function NotFound() {
  return (
    <main className="flex min-h-screen flex-1 items-center justify-center bg-background px-4">
      <section className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-8 text-center shadow-sm">
        <p className="text-5xl font-bold tracking-tight text-brand">404</p>
        <h1 className="mt-3 text-lg font-bold text-ink">Page introuvable</h1>
        <p className="mt-1 text-sm text-stone-500">Le lien est peut-être erroné, ou la page a été déplacée.</p>
        <Link href="/dashboard" className="mt-6 inline-flex items-center justify-center rounded-xl bg-ink px-4 py-2.5 text-sm font-semibold text-white hover:bg-ink/90">
          Retour au tableau de bord
        </Link>
      </section>
    </main>
  );
}
