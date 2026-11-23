import { Router, type Request } from "express";
import Joi from "joi";

import { requireAuth, requireRole } from "../middleware/auth";
import { csrfProtection } from "../middleware/csrf";
import { validate } from "../middleware/validate";
import * as posts from "../services/posts.service";
import { staffScope } from "../services/scope.service";
import { asyncHandler } from "../utils/AppError";
import { objectId, paramsOnly } from "./schemas";

// Residents post, like and comment; the residence's staff can read and remove anything (moderation).
async function viewerOf(req: Request): Promise<posts.Viewer> {
  if (req.user!.roles.includes("resident")) return posts.residentViewer(req.user!.sub);
  const scope = await staffScope(req);
  return { userId: req.user!.sub, idResidence: scope.idResidence, isStaff: true };
}

const createSchema = Joi.object({
  body: Joi.object({
    text: Joi.string().trim().min(1).max(3000).required(),
    imageUrl: Joi.string().trim().uri({ scheme: ["http", "https"] }).max(2048).allow(""),
    event: Joi.object({
      titre: Joi.string().trim().min(1).max(120).required(),
      date: Joi.string().trim().min(1).max(60).required(),
      lieu: Joi.string().trim().min(1).max(120).required(),
    }).optional(),
  }).required(),
});

const commentSchema = Joi.object({
  params: Joi.object({ id: objectId.required() }).required(),
  body: Joi.object({ text: Joi.string().trim().min(1).max(1000).required() }).required(),
});

export const postsRouter = Router();

postsRouter.use(requireAuth, csrfProtection);

postsRouter.get(
  "/",
  requireRole("resident", "admin", "sub_admin"),
  validate(Joi.object({ query: Joi.object({ before: Joi.date().iso() }).unknown(true) })),
  asyncHandler(async (req, res) => {
    const before = (req.query as unknown as { before?: Date }).before;
    res.status(200).json({ ok: true, posts: await posts.listPosts(await viewerOf(req), before) });
  }),
);

postsRouter.post(
  "/",
  requireRole("resident"),
  validate(createSchema),
  asyncHandler(async (req, res) => {
    res.status(201).json({ ok: true, post: await posts.createPost(await viewerOf(req), req.body) });
  }),
);

postsRouter.delete(
  "/:id",
  requireRole("resident", "admin", "sub_admin"),
  validate(paramsOnly),
  asyncHandler(async (req, res) => {
    await posts.deletePost(await viewerOf(req), req.params.id as string);
    res.status(200).json({ ok: true });
  }),
);

postsRouter.post(
  "/:id/like",
  requireRole("resident"),
  validate(paramsOnly),
  asyncHandler(async (req, res) => {
    res.status(200).json({ ok: true, ...(await posts.toggleLike(await viewerOf(req), req.params.id as string)) });
  }),
);

postsRouter.post(
  "/:id/comments",
  requireRole("resident"),
  validate(commentSchema),
  asyncHandler(async (req, res) => {
    res.status(201).json({ ok: true, comment: await posts.addComment(await viewerOf(req), req.params.id as string, req.body.text) });
  }),
);

postsRouter.delete(
  "/:id/comments/:commentId",
  requireRole("resident", "admin", "sub_admin"),
  validate(Joi.object({ params: Joi.object({ id: objectId.required(), commentId: objectId.required() }).required() })),
  asyncHandler(async (req, res) => {
    await posts.deleteComment(await viewerOf(req), req.params.id as string, req.params.commentId as string);
    res.status(200).json({ ok: true });
  }),
);
