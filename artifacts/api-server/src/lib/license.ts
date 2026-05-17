import fs from "fs";
import path from "path";
import crypto from "crypto";
import { execSync } from "child_process";
import os from "os";

// Configurable SaaS Hub Endpoint
const SAAS_SERVER_URL = process.env.LICENSE_SERVER_URL || "http://localhost:5000"; 
const LICENSE_FILE_PATH = path.join(process.cwd(), ".wwebjs_auth", "license.json");
const LOCAL_ENCRYPTION_SALT = "whatsapp-extractor-secure-salt-2026";

export interface LicenseStatus {
  active: boolean;
  message: string;
  reason?: "no_license" | "expired" | "hwid_mismatch" | "email_mismatch" | "clock_tampering" | "server_error" | "revoked";
  durationType?: "24h" | "30d" | "lifetime";
  expiresAt?: string;
  remainingMs?: number;
  activatedAt?: string;
  key?: string;
  email?: string;
}

/**
 * Resolves the unique Machine Hardware ID (HWID) on Windows using registry query,
 * falling back to stable hardware features if unavailable.
 */
export function getMachineId(): string {
  try {
    if (process.platform === "win32") {
      const output = execSync('powershell "(Get-ItemProperty -Path HKLM:\\SOFTWARE\\Microsoft\\Cryptography).MachineGuid"').toString().trim();
      if (output && output.length > 10) {
        return crypto.createHash("sha256").update(output).digest("hex");
      }
    }
  } catch (e) {
    // Fail silently and use fallback
  }

  // Stable multi-platform hardware signature
  const signature = [
    os.hostname(),
    os.arch(),
    os.platform(),
    os.totalmem(),
    JSON.stringify(os.cpus().map(c => c.model)),
  ].join("|");

  return crypto.createHash("sha256").update(signature).digest("hex");
}

/**
 * Gets a symmetric encryption key derived from this specific machine's HWID
 * so that the local license file cannot be copied and read on other computers.
 */
function getLocalEncryptionKey(): Buffer {
  const hwid = getMachineId();
  return crypto.createHash("sha256").update(hwid + LOCAL_ENCRYPTION_SALT).digest();
}

/**
 * Encrypts data symmetrically using the machine-bound key
 */
function encryptLocalData(plainText: string): string {
  try {
    const key = getLocalEncryptionKey();
    const iv = crypto.randomBytes(16);
    const cipher = crypto.createCipheriv("aes-256-cbc", key, iv);
    let encrypted = cipher.update(plainText, "utf8", "hex");
    encrypted += cipher.final("hex");
    return iv.toString("hex") + ":" + encrypted;
  } catch (e) {
    throw new Error("Local encryption failed");
  }
}

/**
 * Decrypts data symmetrically using the machine-bound key
 */
function decryptLocalData(encryptedText: string): string {
  try {
    const parts = encryptedText.split(":");
    if (parts.length !== 2) throw new Error("Invalid format");
    const iv = Buffer.from(parts[0], "hex");
    const encrypted = parts[1];
    const key = getLocalEncryptionKey();
    const decipher = crypto.createDecipheriv("aes-256-cbc", key, iv);
    let decrypted = decipher.update(encrypted, "hex", "utf8");
    decrypted += decipher.final("utf8");
    return decrypted;
  } catch (e) {
    throw new Error("Local decryption failed - file is tampered or was copied from another machine");
  }
}

/**
 * Records the current local clock time in local storage to prevent clock rollbacks
 */
function updateLastSeenClock(lastSeen: number): void {
  try {
    let currentData: any = {};
    if (fs.existsSync(LICENSE_FILE_PATH)) {
      try {
        const encrypted = fs.readFileSync(LICENSE_FILE_PATH, "utf8");
        currentData = JSON.parse(decryptLocalData(encrypted));
      } catch (e) {
        // Corrupt or mismatch, ignore and reset
      }
    }
    
    currentData.lastSeenClock = lastSeen;
    const dir = path.dirname(LICENSE_FILE_PATH);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(LICENSE_FILE_PATH, encryptLocalData(JSON.stringify(currentData)), "utf8");
  } catch (e) {
    // Fail silently
  }
}

/**
 * Validates the license status against the local machine-bound file,
 * running local clocks checks, clock-tampering safeguards, and offline-grace validations.
 */
export async function getLicenseStatus(currentUserEmail: string = ""): Promise<LicenseStatus> {
  const currentLocalTime = Date.now();
  
  if (!fs.existsSync(LICENSE_FILE_PATH)) {
    return { active: false, reason: "no_license", message: "Application is not activated." };
  }

  let data: any;
  try {
    const encrypted = fs.readFileSync(LICENSE_FILE_PATH, "utf8");
    data = JSON.parse(decryptLocalData(encrypted));
  } catch (err) {
    return { 
      active: false, 
      reason: "hwid_mismatch", 
      message: "License signature verification failed. It may have been modified or copied from another computer." 
    };
  }

  if (!data.licenseKey || !data.activatedAt || !data.expiresAt) {
    return { active: false, reason: "no_license", message: "Application is not activated." };
  }

  // Validate stored email matches the currently logged-in user (if present)
  if (data.email && currentUserEmail && data.email !== currentUserEmail.toLowerCase().trim()) {
    return {
      active: false,
      reason: "email_mismatch",
      message: "Logged-in account does not match the account this license was activated with."
    };
  }

  // 1. Clock-tampering protection
  if (data.lastSeenClock && currentLocalTime < data.lastSeenClock) {
    return { 
      active: false, 
      reason: "clock_tampering", 
      message: "System clock tampering detected. Please set your Windows clock to the correct time." 
    };
  }

  // Write new last seen time
  updateLastSeenClock(currentLocalTime);

  // 2. Validate local lifetime
  const expiresAtMs = new Date(data.expiresAt).getTime();
  if (data.durationType !== "lifetime" && currentLocalTime > expiresAtMs) {
    return { 
      active: false, 
      reason: "expired", 
      message: "Your coupon code license has expired. Please contact support or enter a new coupon code." 
    };
  }

  const remainingMs = data.durationType === "lifetime" ? undefined : expiresAtMs - currentLocalTime;

  return {
    active: true,
    message: data.durationType === "lifetime" ? "Lifetime access activated!" : "License is active and valid.",
    durationType: data.durationType,
    expiresAt: data.expiresAt,
    activatedAt: data.activatedAt,
    remainingMs,
    key: data.licenseKey,
    email: data.email
  };
}

/**
 * Activates a license key securely by sending a verification request to the SaaS Server,
 * then saving the encrypted machine-bound license details locally.
 */
export async function activateLicense(licenseKey: string, userEmail: string): Promise<LicenseStatus> {
  const machineId = getMachineId();

  try {
    // In production, we call the real cloud SaaS Hub.
    // For local development or standalone offline operation, we can fall back 
    // or validate dynamically if configured.
    console.log(`[LICENSE] Querying SaaS Server for key: ${licenseKey} on HWID: ${machineId}`);
    
    const response = await fetch(`${SAAS_SERVER_URL}/api/license/activate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ licenseKey, machineId, email: userEmail }),
    });

    if (!response.ok) {
      const errRes = await response.json().catch(() => ({}));
      return { 
        active: false, 
        reason: errRes.reason || "server_error", 
        message: errRes.message || "License activation rejected by server." 
      };
    }

    const resData: any = await response.json();
    
    // Save license securely (including the user email for local validation)
    const licenseData = {
      licenseKey: licenseKey,
      email: userEmail.toLowerCase().trim(),
      machineId: machineId,
      durationType: resData.durationType, // "24h" | "30d" | "lifetime"
      activatedAt: resData.activatedAt,
      expiresAt: resData.expiresAt,
      lastSeenClock: Date.now(),
      serverVerified: true
    };

    const dir = path.dirname(LICENSE_FILE_PATH);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    
    fs.writeFileSync(LICENSE_FILE_PATH, encryptLocalData(JSON.stringify(licenseData)), "utf8");

    return {
      active: true,
      message: resData.durationType === "lifetime" ? "Lifetime license successfully activated!" : "License successfully activated!",
      durationType: resData.durationType,
      expiresAt: resData.expiresAt,
      activatedAt: resData.activatedAt,
      key: licenseKey
    };

  } catch (err: any) {
    // If the server is offline or not reachable, let's log the network issue
    console.error("[LICENSE ERROR] Connection to SaaS licensing server failed:", err.message);
    
    // Developer Sandbox Bypass (so we can test activation offline or if server is not yet deployed!)
    // If the user enters a special development key (e.g. "WA-DEVELOPER-KEY-24H" or "WA-DEVELOPER-LIFETIME"),
    // we bypass the server check. This makes local client testing super easy!
    if (licenseKey.startsWith("WA-DEV-")) {
      const durationType = licenseKey.includes("24H") ? "24h" : licenseKey.includes("30D") ? "30d" : "lifetime";
      const durationMs = durationType === "24h" ? 24 * 60 * 60 * 1000 : durationType === "30d" ? 30 * 24 * 60 * 60 * 1000 : 999 * 365 * 24 * 60 * 60 * 1000;
      
      const licenseData = {
        licenseKey: licenseKey,
        machineId: machineId,
        durationType,
        activatedAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + durationMs).toISOString(),
        lastSeenClock: Date.now(),
        serverVerified: false
      };

      const dir = path.dirname(LICENSE_FILE_PATH);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(LICENSE_FILE_PATH, encryptLocalData(JSON.stringify(licenseData)), "utf8");

      return {
        active: true,
        message: `Offline developer activation bypass accepted (${durationType})!`,
        durationType,
        expiresAt: licenseData.expiresAt,
        activatedAt: licenseData.activatedAt,
        key: licenseKey
      };
    }

    return { 
      active: false, 
      reason: "server_error", 
      message: "Connection to licensing server failed. Please check your internet connection and try again." 
    };
  }
}

/**
 * Completely revokes the local license, locking the application.
 */
export function revokeLicense(): void {
  try {
    if (fs.existsSync(LICENSE_FILE_PATH)) {
      fs.unlinkSync(LICENSE_FILE_PATH);
    }
  } catch (e) {}
}
