import express, { type Express } from "express";
import cors from "cors";
import pinoHttp from "pino-http";
import router from "./routes";
import { logger } from "./lib/logger";
import { initWhatsApp } from "./lib/whatsapp";
import path from "path";

const app: Express = express();

// Raw request logger for debugging
app.use((req, res, next) => {
  console.log(`[RAW REQ] ${req.method} ${req.url}`);
  next();
});

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0],
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use("/api", router);

// In production (Electron), FRONTEND_PATH is set by electron-main.js pointing to app.asar.unpacked.
// In development, we need to find the workspace root's dist folder.
let frontendPath = process.env.FRONTEND_PATH;

if (!frontendPath) {
  const cwd = process.cwd();
  if (cwd.includes("api-server")) {
    // We are inside artifacts/api-server, go up to workspace root
    frontendPath = path.join(cwd, "..", "whatsapp-extractor", "dist", "public");
  } else {
    // We are at workspace root
    frontendPath = path.join(cwd, "artifacts", "whatsapp-extractor", "dist", "public");
  }
}

logger.info({ frontendPath }, "Serving frontend from");
app.use(express.static(frontendPath));

// Serve the frontend index.html for all other routes (SPA fallback)
app.use((req, res) => {
  if (req.url.startsWith("/api")) {
    return res.status(404).json({ error: "not_found", message: "API endpoint not found" });
  }
  
  const indexPath = path.join(frontendPath, "index.html");
  res.sendFile(indexPath, (err) => {
    if (err) {
      logger.error({ err, indexPath }, "Error sending index.html");
      res.status(500).send("Frontend assets not found. Please run 'npm run build' first.");
    }
  });
});

// Initialize WhatsApp in the background after server starts
initWhatsApp().catch((err) => {
  logger.error({ err }, "WhatsApp initialization error");
});

export default app;
