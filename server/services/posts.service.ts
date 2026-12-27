import mongoose, { type Types } from "mongoose";
import { Post, type PostDocument } from "../models/Post";
import { User } from "../models/User";
import { getIO } from "../socket";
import { AppError } from "../utils/AppError";
import { assertImageOwnedBy, deleteImage } from "./postImages.service";
import { authorsById, type ChatAuthor } from "./chat.service";
import { trustedFilter } from "../utils/mongo";

const PAGE_SIZE = 20;
const MAX_COMMENTS_PER_POST = 500;

// Who is asking: a resident (author rights on their own content) or staff (moderation).
export type Viewer = { userId: string; idResidence: string; isStaff: boolean };

export async function residentViewer(userId: string): Promise<Viewer> {
  const user = await User.findById(userId);
  if (!user || !user.idResidence) throw new AppError(403, "Aucune résidence attribuée");
  return { userId, idResidence: String(user.idResidence), isStaff: false };
}

function unknownAuthor(id: Types.ObjectId): ChatAuthor {
  return { id: String(id), prenom: "Ancien", nom: "résident", role: "resident" };
}

async function toDtos(posts: PostDocument[], viewer: Viewer) {
  const ids = new Set<string>();
  for (const p of posts) {
    ids.add(String(p.idAuthor));
    for (const c of p.comments) ids.add(String(c.idAuthor));
  }
  const authors = await authorsById([...ids].map((id) => new mongoose.Types.ObjectId(id)));
  return posts.map((p) => ({
    id: String(p._id),
    author: authors.get(String(p.idAuthor)) ?? unknownAuthor(p.idAuthor),
    kind: "post" as const,
    text: p.text,
    imageUrl: p.imageUrl || undefined,
    event: p.event ?? undefined,
    createdAt: p.createdAt.toISOString(),
    likes: p.likes.length,
    liked: p.likes.some((id) => String(id) === viewer.userId),
    canDelete: viewer.isStaff || String(p.idAuthor) === viewer.userId,
    comments: p.comments.map((c) => ({
      id: String(c._id),
      author: authors.get(String(c.idAuthor)) ?? unknownAuthor(c.idAuthor),
      text: c.text,
      createdAt: c.createdAt.toISOString(),
      canDelete: viewer.isStaff || String(c.idAuthor) === viewer.userId,
    })),
  }));
}

export async function listPosts(viewer: Viewer, before?: Date) {
  const filter: Record<string, unknown> = { idResidence: new mongoose.Types.ObjectId(viewer.idResidence) };
  if (before) filter.createdAt = { $lt: before };
  const posts = await Post.find(trustedFilter(filter)).sort({ createdAt: -1 }).limit(PAGE_SIZE);
  return toDtos(posts, viewer);
}

async function findInResidence(viewer: Viewer, postId: string): Promise<PostDocument> {
  const post = await Post.findOne({ _id: postId, idResidence: viewer.idResidence });
  if (!post) throw new AppError(404, "Publication introuvable");
  return post;
}

function emitUpdate(idResidence: string, event: "post_created" | "post_updated" | "post_deleted", payload: unknown) {
  getIO()?.to(`chat:residence:${idResidence}`).emit(event, payload);
}

export async function createPost(
  viewer: Viewer,
  input: { text: string; imageUrl?: string; event?: { titre: string; date: string; lieu: string; imageUrl?: string } },
) {
  // Uploaded photos are referenced by their server path; check they belong to this author.
  for (const path of [input.imageUrl, input.event?.imageUrl]) {
    if (path?.startsWith("/api/")) await assertImageOwnedBy(path, viewer);
  }
  const post = await Post.create({
    idResidence: viewer.idResidence,
    idAuthor: viewer.userId,
    text: input.text,
    imageUrl: input.imageUrl || undefined,
    event: input.event ?? null,
  });
  const [dto] = await toDtos([post], viewer);
  // Others receive it without author rights.
  const [publicDto] = await toDtos([post], { ...viewer, userId: "", isStaff: false });
  emitUpdate(viewer.idResidence, "post_created", publicDto);
  return dto!;
}

export async function deletePost(viewer: Viewer, postId: string) {
  const post = await findInResidence(viewer, postId);
  if (!viewer.isStaff && String(post.idAuthor) !== viewer.userId) {
    throw new AppError(403, "Vous ne pouvez supprimer que vos propres publications");
  }
  await post.deleteOne();
  await deleteImage(post.imageUrl);
  await deleteImage(post.event?.imageUrl);
  emitUpdate(viewer.idResidence, "post_deleted", { id: postId });
  return { idAuthor: post.idAuthor, text: post.text };
}

// For the activity log: "Prénom Nom" of a resident, even one who has left.
export async function authorName(id: Types.ObjectId): Promise<string> {
  const a = (await authorsById([id])).get(String(id)) ?? unknownAuthor(id);
  return `${a.prenom} ${a.nom}`;
}

export async function toggleLike(viewer: Viewer, postId: string) {
  const post = await findInResidence(viewer, postId);
  const me = new mongoose.Types.ObjectId(viewer.userId);
  const liked = post.likes.some((id) => id.equals(me));
  await Post.updateOne({ _id: post._id }, liked ? { $pull: { likes: me } } : { $addToSet: { likes: me } });
  const likes = post.likes.length + (liked ? -1 : 1);
  emitUpdate(viewer.idResidence, "post_updated", { id: postId, likes });
  return { liked: !liked, likes };
}

export async function addComment(viewer: Viewer, postId: string, text: string) {
  const post = await findInResidence(viewer, postId);
  if (post.comments.length >= MAX_COMMENTS_PER_POST) throw new AppError(409, "Trop de commentaires sur cette publication");
  post.comments.push({ idAuthor: new mongoose.Types.ObjectId(viewer.userId), text, createdAt: new Date() } as never);
  await post.save();
  const [dto] = await toDtos([post], viewer);
  emitUpdate(viewer.idResidence, "post_updated", { id: postId, comments: dto!.comments.length });
  return dto!.comments.at(-1)!;
}

export async function deleteComment(viewer: Viewer, postId: string, commentId: string) {
  const post = await findInResidence(viewer, postId);
  const comment = post.comments.find((c) => String(c._id) === commentId);
  if (!comment) throw new AppError(404, "Commentaire introuvable");
  if (!viewer.isStaff && String(comment.idAuthor) !== viewer.userId) {
    throw new AppError(403, "Vous ne pouvez supprimer que vos propres commentaires");
  }
  await Post.updateOne({ _id: post._id }, { $pull: { comments: { _id: comment._id } } });
  emitUpdate(viewer.idResidence, "post_updated", { id: postId, comments: post.comments.length - 1 });
  return { idAuthor: comment.idAuthor, text: comment.text };
}
