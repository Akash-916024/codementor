const { app, BrowserWindow } = require("electron");
const path = require("node:path");
const fs = require("node:fs");
const http = require("node:http");
const { fork } = require("node:child_process");

let mainWindow = null;
let serverProcess = null;
const PORT = Number.parseInt(process.env.PORT || "3456", 10);

function waitForServer(url, retries = 40) {
  return new Promise((resolve, reject) => {
    let attempts = 0;
    const check = () => {
      attempts++;
      const req = http.get(url, (res) => {
        res.resume();
        resolve();
      });
      req.on("error", () => {
        if (attempts >= retries) {
          reject(new Error("Next.js server did not start in time"));
        } else {
          setTimeout(check, 250);
        }
      });
    };
    check();
  });
}

function ensureWritableDatabase() {
  const userDataDir = app.getPath("userData");
  const targetDb = path.join(userDataDir, "dev.db");
  if (!fs.existsSync(targetDb)) {
    const bundledDb = app.isPackaged
      ? path.join(process.resourcesPath, "prisma", "dev.db")
      : path.join(__dirname, "..", "prisma", "dev.db");
    if (fs.existsSync(bundledDb)) {
      fs.mkdirSync(userDataDir, { recursive: true });
      fs.copyFileSync(bundledDb, targetDb);
    }
  }
  return `file:${targetDb}`;
}

async function startEmbeddedServer() {
  const isDev = !app.isPackaged && process.env.ELECTRON_DEV === "1";
  if (isDev) {
    return "http://localhost:3000";
  }

  const standaloneDir = path.join(__dirname, "..", ".next", "standalone");
  const serverScript = path.join(standaloneDir, "server.js");
  const dbUrl = ensureWritableDatabase();

  serverProcess = fork(serverScript, [], {
    cwd: standaloneDir,
    env: {
      ...process.env,
      PORT: String(PORT),
      HOSTNAME: "127.0.0.1",
      DATABASE_URL: dbUrl,
    },
    silent: true,
  });

  const url = `http://127.0.0.1:${PORT}`;
  await waitForServer(url);
  return url;
}

function createWindow(url) {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1024,
    minHeight: 700,
    backgroundColor: "#0b0e14",
    title: "CodeMentor AI",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.loadURL(url);
  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

app.whenReady().then(async () => {
  try {
    const url = await startEmbeddedServer();
    createWindow(url);
  } catch (err) {
    console.error("Failed to launch CodeMentor AI:", err);
    app.quit();
  }
});

app.on("window-all-closed", () => {
  if (serverProcess) {
    serverProcess.kill();
    serverProcess = null;
  }
  if (process.platform !== "darwin") {
    app.quit();
  }
});
