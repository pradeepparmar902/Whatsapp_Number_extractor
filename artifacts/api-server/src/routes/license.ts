import { Router, type IRouter, type Request, type Response } from "express";
import { getLicenseStatus, activateLicense, getMachineId } from "../lib/license";

const router: IRouter = Router();

// Get the current license status and unique Machine HWID
// Accepts optional ?email= query param from the frontend so we can
// cross-validate the logged-in Firebase user against the stored license.
router.get("/status", async (req: Request, res: Response) => {
  try {
    const hwid = getMachineId();
    const userEmail = (req.query.email as string | undefined) || "";
    const status = await getLicenseStatus(userEmail);
    res.json({
      ...status,
      machineId: hwid
    });
  } catch (err: any) {
    req.log.error({ err }, "Failed to get license status");
    res.status(500).json({ active: false, error: "server_error", message: "Failed to read license status." });
  }
});

// Activate the application using a Coupon Code.
// Now also accepts `email` in the body so the cloud server can bind
// the license key to the registered user's email address.
router.post("/activate", async (req: Request, res: Response) => {
  const { licenseKey, email } = req.body;

  if (!licenseKey || typeof licenseKey !== "string") {
    res.status(400).json({ active: false, error: "bad_request", message: "Coupon Code is required." });
    return;
  }

  const userEmail = typeof email === "string" ? email.trim() : "";

  try {
    const status = await activateLicense(licenseKey.trim(), userEmail);
    if (status.active) {
      res.json(status);
    } else {
      res.status(400).json(status);
    }
  } catch (err: any) {
    req.log.error({ err, licenseKey }, "License activation failed");
    res.status(500).json({ active: false, error: "server_error", message: "Activation failed due to server error." });
  }
});

export default router;
