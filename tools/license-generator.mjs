import crypto from "crypto";

console.log(`
===================================================
👑 WHATSAPP EXTRACTOR - COMMERCIAL KEY GENERATOR 👑
===================================================
`);

const args = process.argv.slice(2);
let duration = "24h";

if (args.includes("--duration")) {
  const index = args.indexOf("--duration");
  duration = args[index + 1]?.toLowerCase();
} else if (args.includes("-d")) {
  const index = args.indexOf("-d");
  duration = args[index + 1]?.toLowerCase();
}

if (!["24h", "30d", "lifetime"].includes(duration)) {
  console.log("⚠️  Invalid duration specified. Defaulting to 24h.");
  console.log("Usage: node tools/license-generator.mjs --duration [24h | 30d | lifetime]");
  duration = "24h";
}

function generateRandomHex(length) {
  return crypto.randomBytes(length).toString("hex").toUpperCase();
}

function generateCouponCode(type) {
  const salt = generateRandomHex(4);
  const hash = generateRandomHex(4);
  if (type === "24h") {
    return `WA-DEV-24H-${salt}-${hash}`;
  } else if (type === "30d") {
    return `WA-DEV-30D-${salt}-${hash}`;
  } else {
    return `WA-DEV-LIFETIME-${salt}-${hash}`;
  }
}

const key = generateCouponCode(duration);
const label = duration === "24h" ? "24 Hours (Demo/Day Pass)" : duration === "30d" ? "30 Days (Standard Month Pass)" : "Lifetime (Premium Permanent Access)";

console.log(`Generated Coupon Details:`);
console.log(`-----------------------------------`);
console.log(`📊 Duration  : ${label}`);
console.log(`🔑 Key       : \x1b[32m\x1b[1m${key}\x1b[0m`);
console.log(`-----------------------------------`);
console.log(`💡 How to use:`);
console.log(`1. Copy the key above.`);
console.log(`2. Paste it directly into the WhatsApp Extractor Activation Screen.`);
console.log(`3. Enjoy full commercial access!`);
console.log(`===================================\n`);
