"use client";

import { CalendarDays, MessageSquare, ThumbsUp, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { useI18n } from "@/lib/i18n";
import { POSTS_PAGE, deleteComment, deletePost, listPosts, type ResidentPost } from "@/lib/posts-api";
import { ConfirmModal, EmptyState, FormError, button, card, describeError, useToast } from "../ui";

type Target = { kind: "post" | "comment"; postId: string; id: string; auteur: string };

const fullName = (a: { prenom: string; nom: string }) => `${a.prenom} ${a.nom}`;

// What residents publish in the app, so staff can remove what has no place there.
export function Publications() {
  const { tText, locale } = useI18n();
  const notify = useToast();
  const [posts, setPosts] = useState<ResidentPost[] | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [target, setTarget] = useState<Target | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    let active = true;
    listPosts()
      .then((list) => {
        if (!active) return;
        setPosts(list);
        setHasMore(list.length === POSTS_PAGE);
        setError(null);
      })
      .catch((err) => active && setError(describeError(err).message));
    return () => {
      active = false;
    };
  }, [version]);

  async function loadMore() {
    const last = posts?.at(-1);
    if (!last) return;
    setLoadingMore(true);
    try {
      const list = await listPosts(last.createdAt);
      setPosts((prev) => [...(prev ?? []), ...list]);
      setHasMore(list.length === POSTS_PAGE);
    } catch (err) {
      notify(describeError(err).message);
    } finally {
      setLoadingMore(false);
    }
  }

  async function confirmDelete() {
    if (!target) return;
    setDeleting(true);
    try {
      if (target.kind === "post") {
        await deletePost(target.id);
        setPosts((prev) => (prev ?? []).filter((p) => p.id !== target.id));
        notify("Publication supprimée.");
      } else {
        await deleteComment(target.postId, target.id);
        setPosts((prev) => (prev ?? []).map((p) => (p.id === target.postId ? { ...p, comments: p.comments.filter((c) => c.id !== target.id) } : p)));
        notify("Commentaire supprimé.");
      }
      setTarget(null);
    } catch (err) {
      notify(describeError(err).message);
    } finally {
      setDeleting(false);
    }
  }

  const when = (iso: string) =>
    new Date(iso).toLocaleString(locale === "ar" ? "ar-DZ" : locale === "en" ? "en-GB" : "fr-FR", { dateStyle: "medium", timeStyle: "short" });

  if (error) {
    return (
      <div className="space-y-3">
        <FormError error={{ message: error, details: [] }} />
        <button type="button" onClick={() => setVersion((v) => v + 1)} className={button("secondary", "sm")}>
          {tText("Réessayer")}
        </button>
      </div>
    );
  }
  if (!posts) {
    return (
      <div className={`${card} flex items-center justify-center p-16`}>
        <span aria-label={tText("Chargement")} className="h-7 w-7 animate-spin rounded-full border-2 border-stone-300 border-t-brand" />
      </div>
    );
  }
  if (posts.length === 0) {
    return <EmptyState icon={MessageSquare} title={tText("Aucune publication")} description={tText("Ce que les résidents publient dans l'application apparaîtra ici.")} />;
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-stone-500">{tText("Ce que les résidents publient dans l'application. Une suppression est immédiate chez tout le monde.")}</p>
      <ul className="grid gap-4 lg:grid-cols-2">
        {posts.map((p) => {
          const image = p.imageUrl || p.event?.imageUrl;
          return (
            <li key={p.id} className={`${card} min-w-0 p-5`}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate font-semibold text-ink">{fullName(p.author)}</p>
                  <p className="text-xs text-stone-500">{when(p.createdAt)}</p>
                </div>
                <DeleteButton label={tText("Supprimer la publication")} onClick={() => setTarget({ kind: "post", postId: p.id, id: p.id, auteur: fullName(p.author) })} />
              </div>
              <p dir="auto" className="mt-3 whitespace-pre-wrap break-words text-sm text-stone-700">{p.text}</p>
              {p.event && (
                <p dir="auto" className="mt-3 flex items-start gap-2 rounded-xl bg-stone-50 px-3 py-2 text-xs text-stone-600">
                  <CalendarDays className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                  <span className="min-w-0 break-words">
                    <strong className="font-semibold text-ink">{p.event.titre}</strong>, {p.event.date}, {p.event.lieu}
                  </span>
                </p>
              )}
              {image && (
                // eslint-disable-next-line @next/next/no-img-element -- served by the API with its own secret link
                <img src={image} alt={tText("Photo de la publication")} loading="lazy" referrerPolicy="no-referrer" className="mt-3 max-h-64 w-full rounded-xl bg-stone-50 object-contain" />
              )}
              <p className="mt-3 flex items-center gap-4 text-xs text-stone-500">
                <span className="inline-flex items-center gap-1.5">
                  <ThumbsUp className="h-3.5 w-3.5" aria-hidden />
                  {p.likes} <span className="sr-only">{tText("J'aime")}</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <MessageSquare className="h-3.5 w-3.5" aria-hidden />
                  {p.comments.length} <span className="sr-only">{tText("commentaires")}</span>
                </span>
              </p>
              {p.comments.length > 0 && (
                <ul className="mt-3 max-h-72 space-y-3 overflow-y-auto border-t border-stone-100 pt-3">
                  {p.comments.map((c) => (
                    <li key={c.id} className="flex items-start justify-between gap-3">
                      <div className="min-w-0 text-sm">
                        <p className="text-xs text-stone-500">
                          <span className="font-semibold text-ink">{fullName(c.author)}</span> {when(c.createdAt)}
                        </p>
                        <p dir="auto" className="whitespace-pre-wrap break-words text-stone-700">{c.text}</p>
                      </div>
                      <DeleteButton label={tText("Supprimer le commentaire")} onClick={() => setTarget({ kind: "comment", postId: p.id, id: c.id, auteur: fullName(c.author) })} />
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
      {hasMore && (
        <div className="flex justify-center">
          <button type="button" onClick={() => void loadMore()} disabled={loadingMore} className={button("secondary")}>
            {tText(loadingMore ? "Chargement..." : "Voir plus")}
          </button>
        </div>
      )}

      {target && (
        <ConfirmModal
          title={target.kind === "post" ? "Supprimer la publication ?" : "Supprimer le commentaire ?"}
          message={
            target.kind === "post"
              ? `La publication de « ${target.auteur} », sa photo et ses commentaires disparaîtront pour tous les résidents. Cette action est irréversible.`
              : `Le commentaire de « ${target.auteur} » disparaîtra pour tous les résidents. Cette action est irréversible.`
          }
          confirmLabel="Supprimer définitivement"
          loading={deleting}
          onCancel={() => setTarget(null)}
          onConfirm={confirmDelete}
        />
      )}
    </div>
  );
}

function DeleteButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={label}
      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-red-200 bg-red-50/70 text-red-600 transition hover:border-red-300 hover:bg-red-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
    >
      <Trash2 className="h-3.5 w-3.5" aria-hidden />
    </button>
  );
}
