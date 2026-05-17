const { app, BrowserWindow, utilityProcess } = require('electron');
const path = require('path');
const { spawn } = require('child_process');
const http = require('http');

let mainWindow;
let serverProcess;

/**
 * Native Node.js HTTP polling — replaces the 'wait-on' devDependency.
 * Polls the given URL every `intervalMs` until it responds with a 2xx/3xx
 * status or the `timeoutMs` deadline is exceeded.
 */
function waitForServer(url, timeoutMs = 30000, intervalMs = 500) {
  return new Promise((resolve, reject) => {
    const deadline = Date.now() + timeoutMs;

    function poll() {
      http.get(url, (res) => {
        if (res.statusCode < 400) {
          resolve();
        } else if (Date.now() < deadline) {
          setTimeout(poll, intervalMs);
        } else {
          reject(new Error(`Server at ${url} never became healthy (last status ${res.statusCode})`));
        }
      }).on('error', () => {
        // Connection refused — server not up yet
        if (Date.now() < deadline) {
          setTimeout(poll, intervalMs);
        } else {
          reject(new Error(`Timed out waiting for server at ${url}`));
        }
      });
    }

    poll();
  });
}

function createWindow(targetUrl) {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    title: "WhatsApp Extractor & Group Creator",
    icon: path.join(__dirname, 'artifacts/whatsapp-extractor/public/favicon.ico'),
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
    }
  });

  const isDev = !app.isPackaged;
  const defaultUrl = isDev ? 'http://localhost:5173' : 'http://localhost:3001';
  
  mainWindow.loadURL(targetUrl || defaultUrl);

  if (isDev || process.env.DEBUG_ELECTRON) {
    mainWindow.webContents.openDevTools();
  }

  mainWindow.on('closed', function () {
    mainWindow = null;
  });
}

function startServer() {
  const isDev = !app.isPackaged;

  if (isDev) {
    console.log("Development mode: Relying on 'npm run dev:server' for backend API...");
    // Polling the health check endpoint from the concurrently started server
    waitForServer('http://127.0.0.1:3001/api/whatsapp/status', 30000)
      .then(() => {
        console.log('Dev server is ready, waiting 1s for static mount, then creating window...');
        setTimeout(createWindow, 1000);
      })
      .catch((err) => {
        console.error('Dev server failed to start in time:', err);
        createWindow();
      });
    return;
  }

  const appPath = app.getAppPath();
  const unpackedPath = appPath.endsWith('.asar') ? appPath + '.unpacked' : appPath;

  // Use the ASAR path for the script, utilityProcess handles ASAR resolution.
  const serverPath = path.join(appPath, 'artifacts/api-server/dist/index.mjs');
  const frontendPath = path.join(unpackedPath, 'artifacts/whatsapp-extractor/dist/public');

  console.log('--- PRODUCTION SERVER START (UtilityProcess) ---');
  console.log('App Path:', appPath);
  console.log('Server Script:', serverPath);
  console.log('Frontend Assets:', frontendPath);

  // utilityProcess.fork is the correct way to run a background Node process with ASAR support.
  serverProcess = utilityProcess.fork(serverPath, [], {
    env: {
      ...process.env,
      NODE_ENV: 'production',
      FRONTEND_PATH: frontendPath,
      SESSION_PATH: path.join(app.getPath('userData'), 'whatsapp_session'),
      PORT: '3001',
      DEBUG: 'whatsapp-web.js*,puppeteer:*',
    },
    stdio: 'pipe'
  });

  let backendLogs = '';
  serverProcess.stdout.on('data', (data) => {
    const msg = data.toString();
    console.log(`[BACKEND]: ${msg}`);
    backendLogs += msg;
  });

  serverProcess.stderr.on('data', (data) => {
    const msg = data.toString();
    console.error(`[BACKEND-ERROR]: ${msg}`);
    backendLogs += `[ERROR]: ${msg}`;
  });

  serverProcess.on('error', (err) => {
    console.error('CRITICAL: Backend failed to spawn:', err);
    backendLogs += `[SPAWN ERROR]: ${err.message}`;
  });

  serverProcess.on('exit', (code) => {
    console.error(`CRITICAL: Backend exited prematurely with code ${code}`);
    backendLogs += `[EXIT]: Process exited with code ${code}`;
  });

  // Polling the health check endpoint
  waitForServer('http://127.0.0.1:3001/api/whatsapp/status', 45000)
    .then(() => {
      console.log('SUCCESS: Backend is healthy. Creating window...');
      createWindow();
    })
    .catch((err) => {
      console.error('FATAL: Backend failed to respond after 45s:', err);
      
      const errorHtml = `<html><body style="background:#0f172a;color:white;font-family:sans-serif;padding:40px">
        <h1 style="color:#ef4444">Backend Server Error</h1>
        <p>The internal WhatsApp server failed to start. This usually happens if dependencies are missing or a port is blocked.</p>
        <hr style="border:0;border-top:1px solid #334155;margin:20px 0">
        <h3 style="color:#94a3b8">Diagnostic Logs:</h3>
        <pre style="background:#020617;padding:20px;border-radius:8px;color:#cbd5e1;white-space:pre-wrap;font-size:11px;max-height:300px;overflow-y:auto">${backendLogs || 'No logs captured. The process may have failed to spawn entirely.'}</pre>
        <p style="margin-top:20px;font-size:14px;color:#94a3b8">Detailed Error: ${err.message}</p>
        <p style="margin-top:20px">Please try restarting the app or check your firewall settings.</p>
      </body></html>`;

      // Use an actual data URL with base64 to ensure it loads correctly in Electron
      const dataUrl = `data:text/html;base64,${Buffer.from(errorHtml).toString('base64')}`;
      createWindow(dataUrl);
    });
}

app.on('ready', startServer);

app.on('window-all-closed', function () {
  if (process.platform !== 'darwin') {
    if (serverProcess) serverProcess.kill();
    app.quit();
  }
});

app.on('activate', function () {
  if (mainWindow === null) {
    createWindow();
  }
});

process.on('exit', () => {
  if (serverProcess) serverProcess.kill();
});
