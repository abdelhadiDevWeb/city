import { apiRequest } from "./api";

type PostAuthor = { id: string; prenom: string; nom: string };

export type PostComment = { id: string; author: PostAuthor; text: string; createdAt: string };

export type ResidentPost = {
  id: string;
  author: PostAuthor;
  text: string;
  imageUrl?: string;
  event?: { titre: string; date: string; lieu: string; imageUrl?: string };
  createdAt: string;
  likes: number;
  comments: PostComment[];
};

export const POSTS_PAGE = 20;

// Not cached: residents publish at any moment and moderation needs what is online now.
export async function listPosts(before?: string): Promise<ResidentPost[]> {
  return (await apiRequest<{ posts: ResidentPost[] }>(`/posts${before ? `?before=${encodeURIComponent(before)}` : ""}`)).posts;
}

export async function deletePost(id: string): Promise<void> {
  await apiRequest(`/posts/${encodeURIComponent(id)}`, { method: "DELETE" });
}

export async function deleteComment(postId: string, id: string): Promise<void> {
  await apiRequest(`/posts/${encodeURIComponent(postId)}/comments/${encodeURIComponent(id)}`, { method: "DELETE" });
}
