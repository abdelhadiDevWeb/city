import express, { Router, type Request } from "express";
import Joi from "joi";

import { requireAuth, requireRole } from "../middleware/auth";
import { csrfProtection } from "../middleware/csrf";
import { validate } from "../middleware/validate";
import { audit } from "../services/audit.service";
import { MAX_IMAGE_BYTES, openImage, storeImage } from "../services/postImages.service";
import * as posts from "../services/posts.service";
import { staffScope } from "../services/scope.service";
import { AppError, asyncHandler } from "../utils/AppError";
import { objectId, paramsOnly } from "./schemas";

// Residents post, like and comment; the residence's staff can read and remove anything (moderation).
async function viewerOf(req: Request): Promise<posts.Viewer> {
  if (req.user!.roles.includes("resident")) return posts.residentViewer(req.user!.sub);
  const scope = await staffScope(req);
  return { userId: req.user!.sub, idResidence: scope.idResidence, isStaff: true };
}

// Staff removing somebody else's words leaves a trace; residents deleting their own don't.
async function auditModeration(req: Request, viewer: posts.Viewer, kind: "post" | "comment", removed: Awaited<ReturnType<typeof posts.deletePost>>) {
  if (!viewer.isStaff) return;
  const label = kind === "post" ? "Publication supprimée" : "Commentaire supprimé";
  await audit(req, {
    action: `${kind}.delete`,
    targetType: "Post",
    targetId: req.params.id as string,
    idResidence: viewer.idResidence,
    summary: `${label} : « ${removed.text.slice(0, 120)} » (${await posts.authorName(removed.idAuthor)})`,
  });
}

// A photo uploaded through PUT /posts/images (server path), or an external https link.
const imageRef = Joi.alternatives()
  .try(Joi.string().pattern(/^\/api\/posts\/images\/[a-f0-9]{24}\/[A-Za-z0-9_-]{32}$/), Joi.string().trim().uri({ scheme: ["https"] }).max(2048))
  .allow("");

const createSchema = Joi.object({
  body: Joi.object({
    text: Joi.string().trim().min(1).max(3000).required(),
    imageUrl: imageRef,
    event: Joi.object({
      titre: Joi.string().trim().min(1).max(120).required(),
      date: Joi.string().trim().min(1).max(60).required(),
      lieu: Joi.string().trim().min(1).max(120).required(),
      imageUrl: imageRef,
    }).optional(),
  }).required(),
});

const commentSchema = Joi.object({
  params: Joi.object({ id: objectId.required() }).required(),
  body: Joi.object({ text: Joi.string().trim().min(1).max(1000).required() }).required(),
});

const imageParams = Joi.object({
  params: Joi.object({ id: objectId.required(), key: Joi.string().pattern(/^[A-Za-z0-9_-]{32}$/).required() }).required(),
});

export const postsRouter = Router();

// Public by design: the link itself carries a 32-character secret, so <img> tags and the
// mobile image component can load it without a token.
postsRouter.get(
  "/images/:id/:key",
  validate(imageParams),
  asyncHandler(async (req, res) => {
    const image = await openImage(req.params.id as string, req.params.key as string);
    res.setHeader("Content-Type", image.type);
    res.setHeader("Content-Length", String(image.length));
    res.setHeader("Cache-Control", "private, max-age=86400, immutable");
    res.setHeader("X-Content-Type-Options", "nosniff");
    // The mobile web build runs on another origin than the API.
    res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
    image.stream.on("error", () => res.end());
    image.stream.pipe(res);
  }),
);

postsRouter.use(requireAuth, csrfProtection);

// Residents upload a photo first (raw JPEG / PNG / WEBP body), then reference it in the post.
// The type is checked from the file's bytes, not from what the client claims.
postsRouter.put(
  "/images",
  requireRole("resident"),
  express.raw({ type: ["image/jpeg", "image/png", "image/webp", "application/octet-stream"], limit: MAX_IMAGE_BYTES }),
  asyncHandler(async (req, res) => {
    if (!Buffer.isBuffer(req.body)) throw new AppError(400, "Envoyez l'image en JPEG, PNG ou WEBP");
    const viewer = await viewerOf(req);
    const imageUrl = await storeImage(viewer, req.body);
    res.status(201).json({ ok: true, imageUrl });
  }),
);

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
    const viewer = await viewerOf(req);
    await auditModeration(req, viewer, "post", await posts.deletePost(viewer, req.params.id as string));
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
    const viewer = await viewerOf(req);
    await auditModeration(req, viewer, "comment", await posts.deleteComment(viewer, req.params.id as string, req.params.commentId as string));
    res.status(200).json({ ok: true });
  }),
);
