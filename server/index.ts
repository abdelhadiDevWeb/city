import http from "node:http";

import compression from "compression";
import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import mongoSanitize from "express-mongo-sanitize";
import helmet from "helmet";
import hpp from "hpp";

import { env } from "./config/env";
import { connectMongo, disconnectMongo } from "./db/mongoose";
import { connectRedis, disconnectRedis } from "./db/redis";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler";
import { httpLogger } from "./middleware/logger";
import { connectionLimiter, globalLimiter } from "./middleware/rateLimiters";
import { Abonnement } from "./models/Abonnement";
import { AccesRevoque } from "./models/AccesRevoque";
import { AbonnementUser } from "./models/AbonnementUser";
import { Admin } from "./models/Admin";
import { Annonce } from "./models/Annonce";
import { AuditLog } from "./models/AuditLog";
import { Appartement } from "./models/Appartement";
import { Batiment } from "./models/Batiment";
import { Charge } from "./models/Charge";
import { ConfigResidence } from "./models/ConfigResidence";
import { Depense } from "./models/Depense";
import { DocumentSyndic } from "./models/DocumentSyndic";
import { Incident } from "./models/Incident";
import { Message } from "./models/Message";
import { Personnel } from "./models/Personnel";
import { Post } from "./models/Post";
import { RefreshToken } from "./models/RefreshToken";
import { Residence } from "./models/Residence";
import { SuperAdmin } from "./models/SuperAdmin";
import { Tache } from "./models/Tache";
import { User } from "./models/User";
import { apiRouter } from "./routes";
import { chargerRevocations } from "./services/revocation.service";
import { demarrerAutomatisations } from "./services/automatisation.service";
import { ensureDefaultAccounts } from "./scripts_for_superadmin_and_admin";
import { initSocket } from "./socket";
import { AppError } from "./utils/AppError";

const app = express();
app.set("trust proxy", env.trustProxy);

const corsOptions: cors.CorsOptions = {
  origin(origin, callback) {
    // allow same-origin / server-to-server / curl
    if (!origin) return callback(null, true);
    if (env.corsOrigins.includes(origin)) return callback(null, true);
    if (env.nodeEnv === "development") {
      if (/^http:\/\/(localhost|127\.0\.0\.1|10\.0\.2\.2|192\.168\.\d+\.\d+|172\.\d+\.\d+\.\d+)(:\d+)?$/.test(origin)) {
        return callback(null, true);
      }
    }
    return callback(new AppError(403, "Origin not allowed"));
  },
  credentials: true,
};

app.use(httpLogger);
// For an API-only server, Helmet's defaults are generally sufficient.
// If you later serve HTML, add a full CSP policy (with default-src) at that time.
app.use(helmet());
app.use(cors(corsOptions));
app.options("*", cors(corsOptions));
app.use(connectionLimiter);
app.use(globalLimiter);

// Responses under /api/auth carry secrets (tokens); compressing them exposes them to BREACH.
app.use(compression({ filter: (req, res) => !req.path.startsWith("/api/auth") && compression.filter(req, res) }));
app.use(express.json({ limit: "64kb" }));
app.use(express.urlencoded({ extended: false, limit: "64kb" }));
app.use(cookieParser(env.cookieSecret));
app.use(hpp());
app.use(mongoSanitize({ replaceWith: "_" }));

app.use("/api", apiRouter);

app.use(notFoundHandler);
app.use(errorHandler);

const server = http.createServer(app);
// Reasonable defaults for high-throughput proxies/load balancers.
server.keepAliveTimeout = 65_000;
server.headersTimeout = 70_000;
initSocket(server);

async function start(): Promise<void> {
  await connectRedis();
  await connectMongo();
  // `autoIndex` is off in production, but the unique indexes are security-relevant.
  await Promise.all([
    SuperAdmin.createIndexes(),
    Admin.createIndexes(),
    User.createIndexes(),
    Residence.createIndexes(),
    Batiment.createIndexes(),
    Appartement.createIndexes(),
    Abonnement.createIndexes(),
    AbonnementUser.createIndexes(),
    RefreshToken.createIndexes(),
    Charge.createIndexes(),
    Depense.createIndexes(),
    Incident.createIndexes(),
    Personnel.createIndexes(),
    Tache.createIndexes(),
    Annonce.createIndexes(),
    DocumentSyndic.createIndexes(),
    ConfigResidence.createIndexes(),
    Message.createIndexes(),
    Post.createIndexes(),
    AuditLog.createIndexes(),
    AccesRevoque.createIndexes(),
  ]);
  await chargerRevocations();
  await ensureDefaultAccounts();
  server.listen(env.port, () => {
    // eslint-disable-next-line no-console
    console.log(`server running on port ${env.port}`);
    demarrerAutomatisations();
  });
}

start().catch((err) => {
  // eslint-disable-next-line no-console
  console.error("Startup error", err);
  // An open Mongo/Redis connection would otherwise keep the process alive without a listening port.
  process.exit(1);
});

async function shutdown(signal: string) {
  // eslint-disable-next-line no-console
  console.log(`Received ${signal}, shutting down...`);
  server.close(async () => {
    await disconnectMongo().catch(() => {});
    await disconnectRedis().catch(() => {});
    process.exit(0);
  });
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
