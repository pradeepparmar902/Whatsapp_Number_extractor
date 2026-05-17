import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import crypto from "crypto";
import path from "path";
import { fileURLToPath } from "url";
import { connectDB, License } from "./db.js";

// Load configuration
dotenv.config();

const app = express();
const PORT = process.env.PORT || 5000;
const ADMIN_SECRET = process.env.ADMIN_SECRET || "SUPER-ADMIN-SECRET-KEY-2026";

// Middlewares
app.use(cors());
app.use(express.json());

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
app.use(express.static(path.join(__dirname, "public")));

// Connect to MongoDB
connectDB();

// -------------------------------------------------------------
// 💻 CLIENT LICENSE API ENDPOINTS (Called by Desktop EXE App)
// -------------------------------------------------------------

/**
 * Endpoint to activate a Coupon Code key on a specific PC machine.
 * Marks it active, binds the HWID, and calculates the correct expiration date.
 */
app.post("/api/license/activate", async (req, res) => {
  const { licenseKey, machineId, email } = req.body;

  if (!licenseKey || !machineId || !email) {
    return res.status(400).json({ 
      active: false, 
      reason: "bad_request", 
      message: "License Key, Machine ID, and Registered Email are required." 
    });
  }

  const userEmail = email.trim().toLowerCase();

  try {
    const keyRecord = await License.findOne({ licenseKey: licenseKey.trim() });

    if (!keyRecord) {
      return res.status(400).json({ 
        active: false, 
        reason: "invalid", 
        message: "Invalid activation code. Please check for spelling mistakes." 
      });
    }

    if (keyRecord.status === "suspended") {
      return res.status(400).json({ 
        active: false, 
        reason: "revoked", 
        message: "This coupon code has been suspended by the administrator." 
      });
    }

    // If the key was pre-assigned to an email, ensure it matches the user activating it
    if (keyRecord.email && keyRecord.email !== userEmail) {
      return res.status(400).json({ 
        active: false, 
        reason: "email_mismatch", 
        message: "This coupon code has already been claimed by a different email account." 
      });
    }

    if (keyRecord.status === "active") {
      if (keyRecord.machineId && keyRecord.machineId !== machineId) {
        return res.status(400).json({ 
          active: false, 
          reason: "hwid_mismatch", 
          message: "Activation limit exceeded. This license is bound to a different computer." 
        });
      }

      // If already active, check if expired
      if (keyRecord.durationType !== "lifetime" && new Date() > new Date(keyRecord.expiresAt)) {
        return res.status(400).json({ 
          active: false, 
          reason: "expired", 
          message: "This coupon code license has expired." 
        });
      }

      return res.json({
        active: true,
        message: "License is already active and verified.",
        durationType: keyRecord.durationType,
        activatedAt: keyRecord.activatedAt,
        expiresAt: keyRecord.expiresAt
      });
    }

    // First time activation: Bind the Email, HWID and calculate expiration date
    const activatedAt = new Date();
    let expiresAt = null;

    if (keyRecord.durationType === "24h") {
      expiresAt = new Date(activatedAt.getTime() + 24 * 60 * 60 * 1000);
    } else if (keyRecord.durationType === "30d") {
      expiresAt = new Date(activatedAt.getTime() + 30 * 24 * 60 * 60 * 1000);
    } // "lifetime" leaves expiresAt as null

    keyRecord.email = userEmail;
    keyRecord.machineId = machineId;
    keyRecord.status = "active";
    keyRecord.activatedAt = activatedAt;
    keyRecord.expiresAt = expiresAt;

    await keyRecord.save();

    console.log(`[LICENSING] Key activated: ${licenseKey} bound to Email: ${userEmail} & HWID: ${machineId} (${keyRecord.durationType})`);

    res.json({
      active: true,
      message: "License successfully activated on your machine!",
      durationType: keyRecord.durationType,
      activatedAt: activatedAt,
      expiresAt: expiresAt
    });

  } catch (err) {
    console.error("Activation failed:", err);
    res.status(500).json({ active: false, reason: "server_error", message: "Server error during activation." });
  }
});

/**
 * Real-time verification endpoint to check if license remains valid.
 */
app.post("/api/license/status", async (req, res) => {
  const { licenseKey, machineId, email } = req.body;

  if (!licenseKey || !machineId || !email) {
    return res.status(400).json({ active: false, reason: "bad_request", message: "License key, HWID, and Email are required." });
  }

  const userEmail = email.trim().toLowerCase();

  try {
    const keyRecord = await License.findOne({ licenseKey: licenseKey.trim() });

    if (!keyRecord) {
      return res.json({ active: false, reason: "invalid", message: "License not found." });
    }

    if (keyRecord.status === "suspended") {
      return res.json({ active: false, reason: "revoked", message: "License was suspended remotely." });
    }

    if (keyRecord.email !== userEmail) {
      return res.json({ active: false, reason: "email_mismatch", message: "Registered email address mismatch." });
    }

    if (keyRecord.machineId !== machineId) {
      return res.json({ active: false, reason: "hwid_mismatch", message: "Machine ID mismatch." });
    }

    if (keyRecord.durationType !== "lifetime" && new Date() > new Date(keyRecord.expiresAt)) {
      return res.json({ active: false, reason: "expired", message: "License has expired." });
    }

    res.json({
      active: true,
      durationType: keyRecord.durationType,
      activatedAt: keyRecord.activatedAt,
      expiresAt: keyRecord.expiresAt
    });

  } catch (err) {
    res.status(500).json({ active: false, reason: "server_error", message: "Verification error." });
  }
});

// -------------------------------------------------------------
// 👤 USER SELF-SERVICE PORTAL (Called by web portal after Firebase login)
// -------------------------------------------------------------

/**
 * Looks up the license status for a given email address.
 * Called by the web portal after a user logs in with Firebase,
 * so they can see their current plan without needing a coupon code.
 */
app.get("/api/user/license", async (req, res) => {
  const email = (req.query.email || "").trim().toLowerCase();
  if (!email) {
    return res.status(400).json({ found: false, message: "Email is required." });
  }

  try {
    const keyRecord = await License.findOne({ email });

    if (!keyRecord) {
      return res.json({ found: false, message: "No license found for this email." });
    }

    if (keyRecord.status === "suspended") {
      return res.json({ found: true, active: false, reason: "revoked", message: "Your license has been suspended." });
    }

    if (keyRecord.durationType !== "lifetime" && keyRecord.expiresAt && new Date() > new Date(keyRecord.expiresAt)) {
      return res.json({
        found: true, active: false, reason: "expired",
        durationType: keyRecord.durationType,
        expiresAt: keyRecord.expiresAt,
        licenseKey: keyRecord.licenseKey,
        message: "Your license has expired. Please purchase a new plan."
      });
    }

    return res.json({
      found: true,
      active: keyRecord.status === "active",
      status: keyRecord.status,
      durationType: keyRecord.durationType,
      activatedAt: keyRecord.activatedAt,
      expiresAt: keyRecord.expiresAt,
      licenseKey: keyRecord.licenseKey,
      machineId: keyRecord.machineId,
      message: keyRecord.status === "unused" ? "Your plan is ready. Open the desktop app to activate!" : "Your license is active."
    });

  } catch (err) {
    res.status(500).json({ found: false, message: "Server error while querying license." });
  }
});

// -------------------------------------------------------------
// 👑 ADMINISTRATOR SYSTEM PORTAL (Called by Branded Dashboard)
// -------------------------------------------------------------

// Admin Secret verification middleware
const adminAuth = (req, res, next) => {
  const token = req.headers["x-admin-secret"] || req.query.secret;
  if (!token || token !== ADMIN_SECRET) {
    return res.status(401).json({ error: "unauthorized", message: "Invalid Admin Secret Key." });
  }
  next();
};

/**
 * Returns all generated coupon codes for the Admin visual dashboard table.
 */
app.get("/api/admin/keys", adminAuth, async (req, res) => {
  try {
    const keys = await License.find().sort({ createdAt: -1 });
    res.json(keys);
  } catch (err) {
    res.status(500).json({ error: "server_error", message: "Failed to read database." });
  }
});

/**
 * Endpoint to generate a batch of brand new unique coupon codes.
 */
app.post("/api/admin/keys/generate", adminAuth, async (req, res) => {
  const { durationType, count, assignToEmail } = req.body;
  const num = Math.min(Math.max(parseInt(count) || 1, 1), 100);
  const targetEmail = assignToEmail ? assignToEmail.trim().toLowerCase() : null;

  if (!["24h", "30d", "lifetime"].includes(durationType)) {
    return res.status(400).json({ error: "bad_request", message: "Valid durationType (24h, 30d, lifetime) required." });
  }

  // If assigning to a specific email, ensure they don't already have an active license
  if (targetEmail) {
    const existing = await License.findOne({ email: targetEmail });
    if (existing && existing.status === "active") {
      const isExpired = existing.durationType !== "lifetime" && new Date() > new Date(existing.expiresAt);
      if (!isExpired) {
        return res.status(400).json({
          error: "already_licensed",
          message: `${targetEmail} already has an active license (${existing.durationType}). Revoke or reset it first.`
        });
      }
    }
    // Only generate 1 key when assigning to an email
    const salt = crypto.randomBytes(4).toString("hex").toUpperCase();
    const hash = crypto.randomBytes(4).toString("hex").toUpperCase();
    const code = `WA-${durationType.toUpperCase()}-${salt}-${hash}`;

    const newLicense = new License({
      licenseKey: code,
      email: targetEmail,
      durationType,
      status: "unused"
    });
    await newLicense.save();
    console.log(`[ADMIN] Key ${code} pre-assigned to email: ${targetEmail} (${durationType})`);
    return res.json({ success: true, message: `Key generated and assigned to ${targetEmail}!`, keys: [newLicense] });
  }

  // Standard batch generation (no email)
  try {
    const createdKeys = [];
    for (let i = 0; i < num; i++) {
      const salt = crypto.randomBytes(4).toString("hex").toUpperCase();
      const hash = crypto.randomBytes(4).toString("hex").toUpperCase();
      const code = `WA-${durationType.toUpperCase()}-${salt}-${hash}`;
      const newLicense = new License({ licenseKey: code, durationType, status: "unused" });
      await newLicense.save();
      createdKeys.push(newLicense);
    }
    res.json({ success: true, message: `Successfully generated ${num} licenses!`, keys: createdKeys });
  } catch (err) {
    res.status(500).json({ error: "server_error", message: "Key generation failed." });
  }
});

/**
 * Remotely suspends a coupon code, immediately locking the user's desktop application.
 */
app.post("/api/admin/keys/revoke", adminAuth, async (req, res) => {
  const { licenseKey } = req.body;

  try {
    const keyRecord = await License.findOne({ licenseKey: licenseKey });
    if (!keyRecord) {
      return res.status(404).json({ error: "not_found", message: "Key not found." });
    }

    keyRecord.status = "suspended";
    await keyRecord.save();

    console.log(`[ADMIN REVOCATION] Coupon code ${licenseKey} has been remotely suspended!`);
    res.json({ success: true, message: `Key ${licenseKey} suspended successfully!` });
  } catch (err) {
    res.status(500).json({ error: "server_error", message: "Revocation request failed." });
  }
});

/**
 * Remotely unlocks or resets a suspended or bound key.
 */
app.post("/api/admin/keys/reset", adminAuth, async (req, res) => {
  const { licenseKey } = req.body;

  try {
    const keyRecord = await License.findOne({ licenseKey: licenseKey });
    if (!keyRecord) {
      return res.status(404).json({ error: "not_found", message: "Key not found." });
    }

    // Reset machine state, dates, and set back to unused
    keyRecord.machineId = null;
    keyRecord.status = "unused";
    keyRecord.activatedAt = null;
    keyRecord.expiresAt = null;
    await keyRecord.save();

    res.json({ success: true, message: `Key ${licenseKey} reset successfully!` });
  } catch (err) {
    res.status(500).json({ error: "server_error", message: "Reset request failed." });
  }
});

app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

// Run server
app.listen(PORT, () => {
  console.log(`\n======================================================`);
  console.log(`⚡ Central SaaS Licensing server listening on port: ${PORT}`);
  console.log(`🔒 Secure Admin Secret Key set to: ${ADMIN_SECRET}`);
  console.log(`======================================================\n`);
});
