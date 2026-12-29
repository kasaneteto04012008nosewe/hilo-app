const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld('hiloDesktop', {
  isDesktop: true,
  platform: process.platform,
});
