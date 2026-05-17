import pkg from "whatsapp-web.js";
const { Client, LocalAuth } = pkg;
import { logger } from "./logger";
import path from "path";
import os from "os";
import puppeteer from "puppeteer";

export type WhatsAppState = "initializing" | "qr" | "authenticated" | "ready" | "disconnected";

interface WhatsAppServiceState {
  state: WhatsAppState;
  qrCode: string | null;
  phone: string | null;
  client: Client | null;
}

const state: WhatsAppServiceState = {
  state: "initializing",
  client: null,
  qrCode: null,
  phone: null,
};

const sseClients: Set<(data: string) => void> = new Set();

function broadcast(event: string, data: unknown) {
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const send of sseClients) {
    try {
      send(payload);
    } catch {
      sseClients.delete(send);
    }
  }
}

export function addSseClient(send: (data: string) => void) {
  sseClients.add(send);
  // Send current state immediately
  send(`event: status\ndata: ${JSON.stringify(getStatus())}\n\n`);
  return () => sseClients.delete(send);
}

export function getStatus() {
  return {
    state: state.state,
    qrCode: state.qrCode,
    phone: state.phone,
  };
}

export function getClient(): Client | null {
  return state.client;
}

/**
 * Finds the Chrome/Chromium executable on Windows systems as a fallback.
 */
function getExecutablePath() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;

  // Only for Windows as specified in user info
  if (process.platform === 'win32') {
    const fs = require('fs');
    const path = require('path');
    
    const possiblePaths = [
      'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
      'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
      path.join(process.env.LOCALAPPDATA || '', 'Google\\Chrome\\Application\\chrome.exe'),
      // Also try Microsoft Edge (Chromium based) as a last resort fallback
      'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
      'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    ];

    for (const p of possiblePaths) {
      if (fs.existsSync(p)) {
        return p;
      }
    }
  }

  // Fallback to Puppeteer's default
  try {
    return puppeteer.executablePath();
  } catch {
    return undefined;
  }
}

export async function initWhatsApp() {
  if (state.client) {
    logger.info("WhatsApp client already initialized");
    return;
  }

  logger.info("Initializing WhatsApp client...");

  const sessionPath = process.env.SESSION_PATH || path.join(process.cwd(), ".wwebjs_auth");
  logger.info({ sessionPath }, "Using session path");

  const client = new Client({
    authStrategy: new LocalAuth({ 
      dataPath: sessionPath
    }),
    puppeteer: {
      headless: true,
      executablePath: getExecutablePath(),
      handleSIGINT: false,
      handleSIGTERM: false,
      handleSIGHUP: false,
      args: [
        "--no-sandbox",
        "--disable-setuid-sandbox",
        "--disable-dev-shm-usage",
        "--disable-accelerated-2d-canvas",
        "--no-first-run",
        "--no-zygote",
        "--disable-gpu",
        "--disable-software-rasterizer",
        "--disable-extensions",
        "--disable-blink-features=AutomationControlled",
        "--disable-background-timer-throttling",
        "--disable-backgrounding-occluded-windows",
        "--disable-renderer-backgrounding",
      ],
    },
  });

  logger.info({ 
    executablePath: client.options.puppeteer?.executablePath,
    headless: client.options.puppeteer?.headless 
  }, "Launching Puppeteer...");

  state.client = client;

  client.on("qr", (qr) => {
    logger.info("QR code received");
    state.state = "qr";
    state.qrCode = qr;
    broadcast("status", getStatus());
  });

  client.on("authenticated", () => {
    logger.info("WhatsApp authenticated. Waiting for ready state...");
    state.state = "authenticated";
    state.qrCode = null;
    broadcast("status", getStatus());
  });

  client.on("auth_failure", (msg) => {
    logger.error({ msg }, "WhatsApp auth failure");
    state.state = "disconnected";
    state.qrCode = null;
    state.phone = null;
    broadcast("status", getStatus());
  });

  client.on("ready", async () => {
    logger.info("WhatsApp client is ready");
    state.state = "ready";
    state.qrCode = null;
    try {
      const info = client.info;
      state.phone = info?.wid?.user ?? null;
    } catch {
      state.phone = null;
    }
    broadcast("status", getStatus());
  });

  client.on("disconnected", (reason) => {
    logger.info({ reason }, "WhatsApp disconnected");
    state.state = "disconnected";
    state.qrCode = null;
    state.phone = null;
    state.client = null;
    broadcast("status", getStatus());
  });

  try {
    await client.initialize();
  } catch (err) {
    logger.error({ err }, "Failed to initialize WhatsApp client");
    state.state = "disconnected";
    state.client = null;
    broadcast("status", getStatus());
  }
}

export async function logoutWhatsApp() {
  if (!state.client) return;
  try {
    // Add a 5-second timeout to logout to prevent hanging
    await Promise.race([
      state.client.logout(),
      new Promise(resolve => setTimeout(resolve, 5000))
    ]);
  } catch {
    logger.warn("Logout network request timed out or failed, forcing destroy.");
  }
  
  try {
    await state.client.destroy();
  } catch {
    // Ignore destroy errors
  }

  // Force clean the local auth directory to ensure a fresh session
  try {
    const fs = await import("fs");
    const sessionPath = process.env.SESSION_PATH || path.join(process.cwd(), ".wwebjs_auth");
    if (fs.existsSync(sessionPath)) {
      fs.rmSync(sessionPath, { recursive: true, force: true });
    }
  } catch (err) {
    logger.error({ err }, "Failed to delete session directory");
  }

  state.state = "initializing";
  state.qrCode = null;
  state.phone = null;
  state.client = null;
  broadcast("status", getStatus());
  
  // Re-initialize immediately
  initWhatsApp().catch(err => logger.error({ err }, "Re-init error after logout"));
}
