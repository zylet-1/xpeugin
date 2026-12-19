// XPenguin desktop app (Electron).
// Serves the bundled editor (www/) from a local HTTP server on 127.0.0.1
// with a random free port, so the editor works fully offline exactly like
// the web version (relative asset paths, extension loading, downloads).
const { app, BrowserWindow, Menu, dialog, shell } = require('electron');
const http = require('http');
const fs = require('fs');
const path = require('path');

const WWW_ROOT = path.join(__dirname, 'www');

const MIME_TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.mjs': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.webp': 'image/webp',
    '.ico': 'image/x-icon',
    '.mp3': 'audio/mpeg',
    '.wav': 'audio/wav',
    '.ogg': 'audio/ogg',
    '.mp4': 'video/mp4',
    '.webm': 'video/webm',
    '.woff': 'font/woff',
    '.woff2': 'font/woff2',
    '.ttf': 'font/ttf',
    '.txt': 'text/plain; charset=utf-8',
    '.xml': 'application/xml; charset=utf-8',
    '.wasm': 'application/wasm',
    '.sb3': 'application/octet-stream',
    '.zip': 'application/zip'
};

function startServer () {
    return new Promise((resolve, reject) => {
        const server = http.createServer((req, res) => {
            let urlPath;
            try {
                urlPath = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
            } catch (e) {
                res.writeHead(400);
                res.end('Bad request');
                return;
            }
            if (urlPath === '/' || urlPath === '') urlPath = '/index.html';

            const filePath = path.normalize(path.join(WWW_ROOT, urlPath));
            if (!filePath.startsWith(WWW_ROOT + path.sep) && filePath !== WWW_ROOT) {
                res.writeHead(403);
                res.end('Forbidden');
                return;
            }

            fs.stat(filePath, (err, stats) => {
                if (err || !stats.isFile()) {
                    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
                    res.end('Not found');
                    return;
                }
                const type = MIME_TYPES[path.extname(filePath).toLowerCase()] ||
                    'application/octet-stream';
                const headers = {
                    'Content-Type': type,
                    'Cache-Control': 'no-cache',
                    'Accept-Ranges': 'bytes'
                };

                // Basic Range support so audio/video assets can seek.
                const range = req.headers.range;
                const match = range && /^bytes=(\d*)-(\d*)$/.exec(range);
                if (match) {
                    let start = match[1] === '' ? null : parseInt(match[1], 10);
                    let end = match[2] === '' ? null : parseInt(match[2], 10);
                    if (start === null) {
                        start = Math.max(0, stats.size - (end || 0));
                        end = stats.size - 1;
                    } else if (end === null || end >= stats.size) {
                        end = stats.size - 1;
                    }
                    if (start > end || start >= stats.size) {
                        res.writeHead(416, { 'Content-Range': `bytes */${stats.size}` });
                        res.end();
                        return;
                    }
                    headers['Content-Range'] = `bytes ${start}-${end}/${stats.size}`;
                    headers['Content-Length'] = end - start + 1;
                    res.writeHead(206, headers);
                    fs.createReadStream(filePath, { start, end }).pipe(res);
                    return;
                }

                headers['Content-Length'] = stats.size;
                res.writeHead(200, headers);
                if (req.method === 'HEAD') {
                    res.end();
                    return;
                }
                fs.createReadStream(filePath).pipe(res);
            });
        });
        server.on('error', reject);
        // Port 0 = random free port, loopback only.
        server.listen(0, '127.0.0.1', () => resolve(server));
    });
}

let mainWindow = null;
let appUrl = null;

function isAppUrl (url) {
    return appUrl && url.startsWith(appUrl);
}

function createWindow () {
    mainWindow = new BrowserWindow({
        width: 1280,
        height: 800,
        minWidth: 800,
        minHeight: 500,
        show: false,
        autoHideMenuBar: true,
        backgroundColor: '#855cd6',
        title: 'XPenguin',
        icon: path.join(__dirname, 'icon.png'),
        webPreferences: {
            nodeIntegration: false,
            contextIsolation: true,
            sandbox: true
        }
    });

    mainWindow.maximize();
    mainWindow.once('ready-to-show', () => mainWindow.show());
    mainWindow.loadURL(appUrl);

    // External links open in the system browser, never inside the app.
    mainWindow.webContents.setWindowOpenHandler(({ url }) => {
        if (isAppUrl(url)) return { action: 'allow' };
        if (/^https?:\/\//.test(url)) shell.openExternal(url);
        return { action: 'deny' };
    });
    mainWindow.webContents.on('will-navigate', (event, url) => {
        if (!isAppUrl(url)) {
            event.preventDefault();
            if (/^https?:\/\//.test(url)) shell.openExternal(url);
        }
    });

    // Saving projects / exports: show a native save dialog.
    mainWindow.webContents.session.on('will-download', (event, item) => {
        const defaultPath = path.join(app.getPath('downloads'), item.getFilename());
        const chosen = dialog.showSaveDialogSync(mainWindow, {
            defaultPath,
            title: 'Save file'
        });
        if (chosen) {
            item.setSavePath(chosen);
        } else {
            item.cancel();
        }
    });

    // Camera/microphone for video sensing and sound recording blocks.
    mainWindow.webContents.session.setPermissionRequestHandler(
        (webContents, permission, callback) => {
            callback(['media', 'audioCapture', 'videoCapture'].includes(permission));
        }
    );

    mainWindow.on('closed', () => {
        mainWindow = null;
    });
}

function buildMenu () {
    const isMac = process.platform === 'darwin';
    const template = [
        ...(isMac ? [{ role: 'appMenu' }] : []),
        {
            label: 'File',
            submenu: [isMac ? { role: 'close' } : { role: 'quit' }]
        },
        {
            label: 'View',
            submenu: [
                { role: 'reload' },
                { role: 'forceReload' },
                { type: 'separator' },
                { role: 'resetZoom' },
                { role: 'zoomIn' },
                { role: 'zoomOut' },
                { type: 'separator' },
                { role: 'togglefullscreen' }
            ]
        },
        {
            label: 'Help',
            submenu: [
                {
                    label: 'About XPenguin',
                    click: () => {
                        dialog.showMessageBox(mainWindow, {
                            type: 'info',
                            title: 'About XPenguin',
                            message: `XPenguin ${app.getVersion()}`,
                            detail: 'A Scratch/TurboWarp-based block programming editor ' +
                                'that runs fully offline as a desktop app.\n\n' +
                                'Online version: https://zylet-1.github.io/xpeugin/'
                        });
                    }
                },
                {
                    label: 'Scratch',
                    click: () => shell.openExternal('https://scratch.mit.edu/')
                },
                {
                    label: 'XPenguin on GitHub',
                    click: () => shell.openExternal('https://github.com/zylet-1/xpeugin')
                }
            ]
        }
    ];
    Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
    app.quit();
} else {
    app.on('second-instance', () => {
        if (mainWindow) {
            if (mainWindow.isMinimized()) mainWindow.restore();
            mainWindow.focus();
        }
    });

    app.whenReady().then(async () => {
        const server = await startServer();
        appUrl = `http://127.0.0.1:${server.address().port}/`;
        buildMenu();
        createWindow();

        app.on('activate', () => {
            if (BrowserWindow.getAllWindows().length === 0) createWindow();
        });
    }).catch(err => {
        dialog.showErrorBox('XPenguin failed to start', String(err && err.stack || err));
        app.quit();
    });

    app.on('window-all-closed', () => {
        if (process.platform !== 'darwin') app.quit();
    });
}
