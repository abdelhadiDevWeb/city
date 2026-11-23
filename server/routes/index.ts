import { Router } from "express";

import { abonnementRouter } from "./abonnement.routes";
import { adminRouter } from "./admin.routes";
import { annoncesRouter } from "./annonces.routes";
import { assembleesRouter } from "./assemblees.routes";
import { auditRouter } from "./audit.routes";
import { authRouter } from "./auth.routes";
import { chatRouter } from "./chat.routes";
import { configRouter } from "./config.routes";
import { documentsRouter } from "./documents.routes";
import { espaceRouter } from "./espace.routes";
import { financesRouter } from "./finances.routes";
import { maintenanceRouter } from "./maintenance.routes";
import { meRouter } from "./me.routes";
import { notificationsRouter } from "./notifications.routes";
import { personnelRouter } from "./personnel.routes";
import { postsRouter } from "./posts.routes";
import { rapportsRouter } from "./rapports.routes";
import { residenceRouter } from "./residence.routes";
import { residentRouter } from "./resident.routes";
import { statsRouter } from "./stats.routes";
import { superAdminRouter } from "./superAdmin.routes";

export const apiRouter = Router();

apiRouter.get("/health", (req, res) => {
  res.status(200).json({ ok: true });
});

apiRouter.use("/auth", authRouter);
apiRouter.use("/residences", residenceRouter);
apiRouter.use("/admins", adminRouter);
apiRouter.use("/super-admins", superAdminRouter);
apiRouter.use("/abonnements", abonnementRouter);
apiRouter.use("/stats", statsRouter);
apiRouter.use("/mon-espace", espaceRouter);
apiRouter.use("/residents", residentRouter);
apiRouter.use("/finances", financesRouter);
apiRouter.use("/maintenance", maintenanceRouter);
apiRouter.use("/personnel", personnelRouter);
apiRouter.use("/annonces", annoncesRouter);
apiRouter.use("/notifications", notificationsRouter);
apiRouter.use("/notification", notificationsRouter);
apiRouter.use("/documents", documentsRouter);
apiRouter.use("/configuration", configRouter);
apiRouter.use("/chat", chatRouter);
apiRouter.use("/posts", postsRouter);
apiRouter.use("/assemblees", assembleesRouter);
apiRouter.use("/rapports", rapportsRouter);
apiRouter.use("/audit", auditRouter);
apiRouter.use("/me", meRouter);
