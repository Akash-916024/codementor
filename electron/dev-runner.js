const { spawn } = require("node:child_process");
const http = require("node:http");

const nextDev = spawn("npm", ["run", "dev"], {
  stdio: "inherit",
  shell: true,
});

function waitForDevServer() {
  return new Promise((resolve) => {
    const check = () => {
      const req = http.get("http://localhost:3000", (res) => {
        res.resume();
        resolve();
      });
      req.on("error", () => setTimeout(check, 500));
    };
    check();
  });
}

waitForDevServer().then(() => {
  const electron = spawn("npx", ["electron", "."], {
    stdio: "inherit",
    shell: true,
    env: { ...process.env, ELECTRON_DEV: "1" },
  });
  electron.on("close", () => {
    nextDev.kill();
    process.exit(0);
  });
});
