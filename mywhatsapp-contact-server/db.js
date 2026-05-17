import mongoose from "mongoose";
import fs from "fs";
import path from "path";

// Setup connection URL from Environment variables, falling back to local database
const MONGO_URI = process.env.MONGO_URI || "mongodb://localhost:27017/mywhatsapp-contact-licensing";
const JSON_DB_PATH = path.resolve("./licenses.json");

export async function connectDB() {
  try {
    // Set a short timeout (2.5 seconds) so the app falls back instantly if MongoDB is not running locally
    await mongoose.connect(MONGO_URI, {
      serverSelectionTimeoutMS: 2500
    });
    console.log("🟢 Connected to MongoDB Database successfully!");
  } catch (err) {
    console.log("\n==========================================================================");
    console.log("⚠️  MongoDB is not running locally on this machine.");
    console.log("💾 Falling back to secure local file-based database: licenses.json");
    console.log("⚡ Zero configuration or installations needed! You are ready to test!");
    console.log("==========================================================================\n");
  }
}

// -------------------------------------------------------------
// 🍃 1. MONGOOSE SCHEMA & MODEL (For Cloud Production Deployment)
// -------------------------------------------------------------
const LicenseSchema = new mongoose.Schema({
  licenseKey: { type: String, required: true, unique: true, trim: true, index: true },
  email: { type: String, default: null, trim: true, lowercase: true, index: true },
  machineId: { type: String, default: null, trim: true },
  durationType: { type: String, enum: ["24h", "30d", "lifetime"], required: true },
  status: { type: String, enum: ["unused", "active", "suspended"], default: "unused" },
  activatedAt: { type: Date, default: null },
  expiresAt: { type: Date, default: null },
  createdAt: { type: Date, default: Date.now }
});

const MongooseLicenseModel = mongoose.model("License", LicenseSchema);

// -------------------------------------------------------------
// 📁 2. LOCAL FILE STORAGE SYSTEM (Zero-Install Local Developer Testing)
// -------------------------------------------------------------
function readJSON() {
  if (!fs.existsSync(JSON_DB_PATH)) {
    fs.writeFileSync(JSON_DB_PATH, JSON.stringify([], null, 2));
  }
  try {
    return JSON.parse(fs.readFileSync(JSON_DB_PATH, "utf8"));
  } catch (e) {
    return [];
  }
}

function writeJSON(data) {
  fs.writeFileSync(JSON_DB_PATH, JSON.stringify(data, null, 2));
}

class MockLicense {
  constructor(data) {
    this._id = data._id || Math.random().toString(36).substring(2, 9);
    this.licenseKey = data.licenseKey;
    this.email = data.email || null;
    this.machineId = data.machineId || null;
    this.durationType = data.durationType;
    this.status = data.status || "unused";
    this.activatedAt = data.activatedAt ? new Date(data.activatedAt) : null;
    this.expiresAt = data.expiresAt ? new Date(data.expiresAt) : null;
    this.createdAt = data.createdAt ? new Date(data.createdAt) : new Date();
  }

  async save() {
    const list = readJSON();
    const idx = list.findIndex(x => x.licenseKey === this.licenseKey);
    const docData = {
      _id: this._id,
      licenseKey: this.licenseKey,
      email: this.email,
      machineId: this.machineId,
      durationType: this.durationType,
      status: this.status,
      activatedAt: this.activatedAt,
      expiresAt: this.expiresAt,
      createdAt: this.createdAt
    };
    if (idx !== -1) {
      list[idx] = docData;
    } else {
      list.push(docData);
    }
    writeJSON(list);
    return this;
  }

  static async findOne(query) {
    const list = readJSON();
    const found = list.find(x => {
      return Object.keys(query).every(key => x[key] === query[key]);
    });
    return found ? new MockLicense(found) : null;
  }

  static find() {
    const list = readJSON();
    const docs = list.map(x => new MockLicense(x));
    return {
      sort(sortQuery) {
        // Sort descending by creation date
        return docs.sort((a, b) => b.createdAt - a.createdAt);
      }
    };
  }
}

// -------------------------------------------------------------
// 🧠 3. DYNAMIC DATABASE PROXY (Seamlessly Routes Calls)
// -------------------------------------------------------------
export const License = new Proxy(class {}, {
  // Catch "new License({...})" calls
  construct(target, args) {
    if (mongoose.connection.readyState === 1) {
      return new MongooseLicenseModel(...args);
    } else {
      return new MockLicense(...args);
    }
  },
  // Catch static helper calls e.g., License.findOne, License.find
  get(target, prop) {
    if (mongoose.connection.readyState === 1) {
      return MongooseLicenseModel[prop];
    } else {
      return MockLicense[prop];
    }
  }
});
