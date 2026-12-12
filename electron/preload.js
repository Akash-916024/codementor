const { contextBridge } = require("electron");

contextBridge.exposeInMainWorld("codementorDesktop", {
  isDesktop: true,
  platform: process.platform,
});
