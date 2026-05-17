# 👑 mywhatsapp-contact-server | SaaS Central Licensing Hub

This is the secure, cloud-hosted validation server for your **WhatsApp Extractor** software. It acts as the central brain that manages commercial payment activation, generates unique coupon codes, binds hardware IDs (HWID), and exposes a premium **Web Administration Dashboard** for managing keys remotely.

---

## 🚀 How to Run Locally for Testing

1. **Install dependencies:**
   Navigate into the server folder and install dependencies:
   ```bash
   cd mywhatsapp-contact-server
   npm install
   ```

2. **Setup Local Database:**
   * Make sure you have **MongoDB** installed and running on your local machine.
   * If you don't have MongoDB installed, you can start a free cloud database on **MongoDB Atlas** (see cloud deployment steps below) and paste the connection string in a `.env` file:
     ```env
     MONGO_URI=mongodb+srv://your-user:your-password@cluster.mongodb.net/licensing
     ADMIN_SECRET=YOUR-CUSTOM-SECRET-KEY
     ```

3. **Start the server:**
   ```bash
   # Run in development watch mode
   npm run dev
   ```
   *Your central server will start at:* **`http://localhost:5000`**
   *Open `http://localhost:5000` in any browser to access the gorgeous administrative panel! It will prompt you for your `ADMIN_SECRET`.*

---

## 🌐 1-Click Free Cloud Deployment (Render.com)

You can host this licensing server **100% for free** on Render:

1. **Create a Free MongoDB Database:**
   * Sign up at [MongoDB Atlas](https://www.mongodb.com/cloud/atlas).
   * Create a free M10 database cluster.
   * Go to "Database Access", create a database user, and select "Allow access from anywhere" (IP address `0.0.0.0/0`).
   * Copy your **MongoDB Connection URI String**.

2. **Deploy to Render.com:**
   * Create a free account on [Render](https://render.com).
   * Click **New +** > **Web Service**.
   * Link this repository or upload the `mywhatsapp-contact-server` folder to a new GitHub repo and link it.
   * Configure the service settings:
     * **Environment:** `Node`
     * **Build Command:** `npm install`
     * **Start Command:** `npm start`
   * Click **Advanced** and add these two environment variables:
     * `MONGO_URI` = *(Your MongoDB Atlas connection string)*
     * `ADMIN_SECRET` = *(Your custom administrative console password)*
   * Click **Create Web Service**! Render will build and deploy your live URL (e.g. `https://mywhatsapp-licensing.onrender.com`).

---

## ⚡ How to Connect Your Desktop EXE App to the Cloud

Once your server is live on Render (or while testing locally), connecting your desktop software is extremely simple:

1. Open your desktop project workspace.
2. Edit your **`artifacts/api-server/.env`** file (or set the environment variable on build):
   ```env
   # Replace with your live Render/Heroku URL!
   LICENSE_SERVER_URL=https://mywhatsapp-licensing.onrender.com
   ```
3. Re-compile and package your EXE setup:
   ```bash
   npm run package
   ```
4. **Done!** Your newly built `.exe` program will now securely make network requests directly to your cloud host to validate coupon codes in real-time, locking out unauthorized computers instantly!
