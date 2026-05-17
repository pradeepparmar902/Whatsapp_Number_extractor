import app from "./app";
import { logger } from "./lib/logger";

const port = Number(process.env.PORT || 3001);

const host = "127.0.0.1";
app.listen(port, host, () => {
  logger.info({ port, host }, "Server listening");
}).on("error", (err) => {
  logger.error({ err }, "Error listening on port");
  process.exit(1);
});

// Prevent server crashes from unhandled promise rejections in whatsapp-web.js / Puppeteer
process.on('unhandledRejection', (reason, promise) => {
  logger.error({ reason }, 'Unhandled Rejection at Promise');
});

process.on('uncaughtException', (err) => {
  logger.error({ err }, 'Uncaught Exception thrown');
});
