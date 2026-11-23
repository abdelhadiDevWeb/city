import type { Request, Response } from "express";
import { User } from "../models/User";
import { isExpoPushToken } from "../services/push.service";
import { httpLogger } from "../middleware/logger";
import { AppError, asyncHandler } from "../utils/AppError";

const log = httpLogger.logger;
const MAX_DEVICES_PER_USER = 5;

/**
 * Register an Expo push token for the authenticated user/resident.
 */
export const registerPushToken = asyncHandler(async (req: Request, res: Response) => {
  const userId = req.user?.sub;
  if (!userId) {
    throw new AppError(401, "Authentification requise");
  }

  const { token } = req.body as { token?: string };
  if (!token || typeof token !== "string" || !isExpoPushToken(token)) {
    throw new AppError(400, "Push token Expo invalide");
  }

  const trimmedToken = token.trim();

  // Move the token to the end of the list (most recent device) and keep only the last few
  // devices, so the list can't grow forever with reinstalls.
  await User.updateOne({ _id: userId }, { $pull: { pushTokens: trimmedToken } });
  const updatedUser = await User.findByIdAndUpdate(
    userId,
    { $push: { pushTokens: { $each: [trimmedToken], $slice: -MAX_DEVICES_PER_USER } } },
    { returnDocument: "after" },
  );

  if (!updatedUser) {
    throw new AppError(404, "Utilisateur introuvable");
  }

  log.info({ userId }, "push token registered");
  res.status(200).json({ ok: true, message: "Token push enregistré avec succès" });
});

/**
 * Unregister an Expo push token upon logout or toggle.
 */
export const unregisterPushToken = asyncHandler(async (req: Request, res: Response) => {
  const userId = req.user?.sub;
  if (!userId) {
    throw new AppError(401, "Authentification requise");
  }

  const { token } = req.body as { token?: string };
  if (!token || typeof token !== "string") {
    throw new AppError(400, "Push token requis");
  }

  const trimmedToken = token.trim();

  await User.findByIdAndUpdate(userId, { $pull: { pushTokens: trimmedToken } });

  log.info({ userId }, "push token unregistered");
  res.status(200).json({ ok: true, message: "Token push supprimé avec succès" });
});
