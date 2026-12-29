const { app, BrowserWindow, session, shell } = require('electron');
const path = require('path');

const DEFAULT_APP_URL =
  'https://ais-dev-bicwppwnvp56rs7leukdh4-190003467244.us-west1.run.app';
const SESSION_PARTITION = 'persist:hilo';

const OAUTH_ALLOWED_HOSTS = [
  'ais-dev-bicwppwnvp56rs7leukdh4-190003467244.us-west1.run.app',
  'ais-pre-bicwppwnvp56rs7leukdh4-190003467244.us-west1.run.app',
  'friendly-wording-fj1d7.firebaseapp.com',
  'accounts.google.com',
  'github.com',
  'discord.com',
];

function isOAuthOrAppUrl(rawUrl, appOrigin) {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    if (appOrigin && parsed.origin === appOrigin) return true;
    return OAUTH_ALLOWED_HOSTS.some(
      (host) => parsed.hostname === host || parsed.hostname.endsWith(`.${host}`),
    );
  } catch {
    return false;
  }
}

function buildOfflineHtml(targetUrl) {
  const safeUrl = targetUrl.replace(/"/g, '&quot;').replace(/</g, '&lt;');
  const html = `<!doctype html>
<html lang="es">
  <head>
    <meta charset="utf-8" />
    <title>Hilo — Sin conexión</title>
    <style>
      body {
        margin: 0;
        min-height: 100vh;
        display: flex;
        align-items: center;
        justify-content: center;
        background: #1e1f22;
        color: #f2f3f5;
        font-family: system-ui, -apple-system, sans-serif;
        padding: 24px;
        text-align: center;
      }
      .card {
        max-width: 420px;
        background: #2b2d31;
        border: 1px solid #3f4147;
        border-radius: 16px;
        padding: 28px;
      }
      h1 { font-size: 20px; margin: 0 0 8px; }
      p { font-size: 14px; color: #b5bac1; line-height: 1.5; margin: 0 0 18px; }
      a {
        display: inline-block;
        background: #0f766e;
        color: #fff;
        text-decoration: none;
        padding: 10px 18px;
        border-radius: 10px;
        font-size: 14px;
        font-weight: 600;
      }
    </style>
  </head>
  <body>
    <div class="card">
      <h1>No se pudo conectar con Hilo</h1>
      <p>Verifica tu conexión a internet o que el servidor de Hilo esté encendido, y vuelve a intentarlo.</p>
      <a href="${safeUrl}">Reintentar</a>
    </div>
  </body>
</html>`;
  return `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
}

function createWindow() {
  const targetUrl = (process.env.HILO_APP_URL || DEFAULT_APP_URL).replace(/\/+$/, '');
  let appOrigin = '';
  try {
    appOrigin = new URL(targetUrl).origin;
  } catch {
    appOrigin = '';
  }

  // Strip Electron token so Google OAuth popups work inside desktop builds
  const hiloSession = session.fromPartition(SESSION_PARTITION);
  const cleanUa = hiloSession.getUserAgent().replace(/\sElectron\/[^\s]+/i, '');
  hiloSession.setUserAgent(cleanUa);

  const win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 900,
    minHeight: 600,
    title: 'Hilo',
    backgroundColor: '#1E1F22',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      partition: SESSION_PARTITION,
    },
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (isOAuthOrAppUrl(url, appOrigin)) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 520,
          height: 680,
          autoHideMenuBar: true,
          backgroundColor: '#1E1F22',
          webPreferences: {
            contextIsolation: true,
            nodeIntegration: false,
            partition: SESSION_PARTITION,
          },
        },
      };
    }
    void shell.openExternal(url);
    return { action: 'deny' };
  });

  win.webContents.on('did-fail-load', (_event, errorCode, _desc, validatedURL, isMainFrame) => {
    if (!isMainFrame || errorCode === -3) return;
    if (validatedURL.startsWith('data:')) return;
    void win.loadURL(buildOfflineHtml(targetUrl));
  });

  void win.loadURL(targetUrl);
}

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
