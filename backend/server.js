require("dotenv").config();
const http = require("http");
const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const authRoutes = require("./routes/auth");
const workspaceRoutes = require("./routes/workspace");
const { attachCollabServer } = require("./realtime/collabServer");

if (!process.env.JWT_SECRET) {
  console.error("Server Startup Error: JWT_SECRET is not set in environment.");
  process.exit(1);
}

const app = express();
const IS_PROD = process.env.NODE_ENV === "production";

app.set("trust proxy", 1);

app.use(
  helmet({
    crossOriginResourcePolicy: { policy: "cross-origin" },
  })
);

const allowedOrigins = (process.env.CORS_ORIGIN || "")
  .split(",")
  .map((o) => o.trim().replace(/\/+$/, ""))
  .filter(Boolean);

if (IS_PROD && allowedOrigins.length === 0) {
  console.warn("Warning: CORS_ORIGIN is empty in production; browser requests will be blocked.");
}

app.use(
  cors({
    origin(origin, callback) {
      if (!origin) return callback(null, true);
      const normalized = origin.replace(/\/+$/, "");
      if (allowedOrigins.includes(normalized)) return callback(null, true);
      if (!IS_PROD && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(normalized)) {
        return callback(null, true);
      }
      return callback(null, false);
    },
    methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  })
);

app.use(express.json({ limit: "500kb" }));

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 25,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { message: "Too many authentication attempts. Please try again in 15 minutes." },
});

const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 300,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { message: "Too many requests. Please slow down and try again." },
});

app.get("/api/health", (_req, res) => {
  const connected = mongoose.connection.readyState === 1;
  res.status(connected ? 200 : 503).json({
    status: connected ? "ok" : "degraded",
    db: connected ? "connected" : "disconnected",
    uptime: Math.round(process.uptime()),
  });
});

app.use("/api/auth", authLimiter, authRoutes);
app.use("/", authLimiter, authRoutes);
app.use("/api/workspace", apiLimiter, workspaceRoutes);

app.use((_req, res) => {
  res.status(404).json({ message: "API route not found" });
});

app.use((err, _req, res, next) => {
  if (err?.type === "entity.too.large") {
    return res.status(413).json({ message: "Payload exceeds 500KB limit" });
  }
  if (err instanceof SyntaxError && "body" in err) {
    return res.status(400).json({ message: "Invalid JSON payload" });
  }
  return next(err);
});

const PORT = process.env.PORT || 5000;
const MONGO_URI = process.env.MONGO_URI || "mongodb://localhost:27017/syncora";

mongoose
  .connect(MONGO_URI)
  .then(async () => {
    console.log("MongoDB Connected Successfully");
    const server = http.createServer(app);
    const collab = await attachCollabServer(server);

    server.listen(PORT, () => {
      console.log(`Syncora backend running on port ${PORT} (REST + Yjs WebSocket)`);
    });

    let shuttingDown = false;
    const shutdown = async (signal) => {
      if (shuttingDown) return;
      shuttingDown = true;
      console.log(`${signal} received: flushing rooms and shutting down...`);

      const forceExit = setTimeout(() => process.exit(1), 10000);
      forceExit.unref();

      server.close(() => {});
      await collab.flushAndClose();
      await mongoose.connection.close();
      process.exit(0);
    };

    process.on("SIGTERM", () => shutdown("SIGTERM"));
    process.on("SIGINT", () => shutdown("SIGINT"));
  })
  .catch((err) => {
    console.error("Server Startup Error:", err.message);
    process.exit(1);
  });