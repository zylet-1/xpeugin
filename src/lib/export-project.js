// Export helpers for the File menu: "Save as HTML" and
// "Save as Electron (.exe)".
//
// A browser tab cannot compile a Windows .exe by itself, so the Electron
// export downloads a ready-to-build Electron project (a .zip) that contains
// the packaged project and builds a portable .exe with electron-builder.
// The HTML export is a single .html file with the project embedded in it.

const escapeHtml = text => String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

export const sanitizeFilename = (title, fallback = 'xpenguin-project') => {
    const cleaned = String(title || '')
        .replace(/[\\/:*?"<>|]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .substring(0, 100)
        .trim();
    return cleaned || fallback;
};

export const blobToBase64 = blob => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
        const dataUrl = reader.result;
        if (typeof dataUrl !== 'string') {
            reject(new Error('Could not read the project data.'));
            return;
        }
        resolve(dataUrl.substring(dataUrl.indexOf(',') + 1));
    };
    reader.onerror = () => reject(reader.error || new Error('Could not read the project data.'));
    reader.readAsDataURL(blob);
});

// Player page used by both exports. The Scratch runtime libraries are loaded
// from a CDN, so the exported HTML needs internet access the first time it is
// opened. Projects that use unsandboxed TurboWarp custom extensions may not
// run in this player; use the TurboWarp Packager for those.
export const buildStandaloneHtml = (title, projectBase64) => {
    const safeTitle = escapeHtml(sanitizeFilename(title, 'XPenguin project'));
    // Split the base64 payload so no single line becomes enormous.
    const chunks = String(projectBase64).match(/.{1,100000}/g) || [''];
    const projectData = chunks.map(chunk => `'${chunk}'`).join(' +\n        ');
    return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${safeTitle}</title>
<style>
    html, body { margin: 0; padding: 0; background: #111; color: #eee;
        font-family: system-ui, -apple-system, "Segoe UI", sans-serif; }
    #wrap { display: flex; flex-direction: column; align-items: center;
        justify-content: center; min-height: 100vh; gap: 12px; padding: 12px;
        box-sizing: border-box; }
    #stage { background: #fff; max-width: 96vw; height: auto; touch-action: none; }
    #controls { display: flex; gap: 8px; }
    button { font-size: 16px; padding: 8px 18px; border: 0; border-radius: 8px;
        cursor: pointer; background: #855cd6; color: #fff; }
    button:hover { background: #7149c4; }
    #status { min-height: 1.2em; opacity: .8; }
</style>
</head>
<body>
<div id="wrap">
    <canvas id="stage" width="480" height="360"></canvas>
    <div id="controls">
        <button id="flag" type="button">&#9873; Start</button>
        <button id="stop" type="button">&#9632; Stop</button>
        <button id="fullscreen" type="button">Fullscreen</button>
    </div>
    <div id="status">Loading project&hellip;</div>
</div>
<script src="https://cdn.jsdelivr.net/npm/scratch-storage@4.1.27/dist/web/scratch-storage.js"></script>
<script src="https://cdn.jsdelivr.net/npm/scratch-svg-renderer@3.1.19/dist/web/scratch-svg-renderer.js"></script>
<script src="https://cdn.jsdelivr.net/npm/scratch-render@2.2.84/dist/web/scratch-render.js"></script>
<script src="https://cdn.jsdelivr.net/npm/scratch-vm@5.0.300/dist/web/scratch-vm.js"></script>
<script>
(function () {
    'use strict';
    var status = document.getElementById('status');
    var canvas = document.getElementById('stage');
    var projectBase64 =
        ${projectData};
    function base64ToArrayBuffer (base64) {
        var binary = atob(base64);
        var bytes = new Uint8Array(binary.length);
        for (var i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
        return bytes.buffer;
    }
    try {
        var vm = new window.VirtualMachine();
        var storage = new window.ScratchStorage();
        vm.attachStorage(storage);
        var renderer = new window.ScratchRender(canvas);
        vm.attachRenderer(renderer);
        if (window.ScratchSVGRenderer) {
            vm.attachV2BitmapAdapter(new window.ScratchSVGRenderer.BitmapAdapter());
        }
        vm.setCompatibilityMode(true);
        vm.loadProject(base64ToArrayBuffer(projectBase64)).then(function () {
            status.textContent = '';
            vm.start();
        }).catch(function (error) {
            status.textContent = 'Could not load the project: ' + error;
        });
        document.getElementById('flag').addEventListener('click', function () {
            vm.greenFlag();
        });
        document.getElementById('stop').addEventListener('click', function () {
            vm.stopAll();
        });
        document.getElementById('fullscreen').addEventListener('click', function () {
            if (canvas.requestFullscreen) canvas.requestFullscreen();
        });
        function postMouse (event) {
            var rect = canvas.getBoundingClientRect();
            var touch = event.touches && event.touches[0];
            var clientX = touch ? touch.clientX : event.clientX;
            var clientY = touch ? touch.clientY : event.clientY;
            vm.postIOData('mouse', {
                x: (clientX - rect.left) / rect.width * 480,
                y: (clientY - rect.top) / rect.height * 360,
                canvasWidth: 480,
                canvasHeight: 360,
                isDown: event.type === 'mousedown' || event.type === 'touchstart' ||
                    (event.buttons && event.buttons > 0)
            });
        }
        ['mousedown', 'mousemove', 'mouseup', 'touchstart', 'touchmove', 'touchend']
            .forEach(function (type) {
                canvas.addEventListener(type, function (event) {
                    event.preventDefault();
                    postMouse(event);
                });
            });
        document.addEventListener('keydown', function (event) {
            vm.postIOData('keyboard', {key: event.key, isDown: true});
        });
        document.addEventListener('keyup', function (event) {
            vm.postIOData('keyboard', {key: event.key, isDown: false});
        });
    } catch (error) {
        status.textContent = 'Could not start the player: ' + error;
    }
})();
</script>
</body>
</html>
`;
};

// --- Minimal store-only ZIP writer (no compression) -----------------------
// Enough for the small Electron template; avoids adding a dependency.

const crcTable = (() => {
    const table = new Int32Array(256);
    for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++) {
            c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
        }
        table[n] = c;
    }
    return table;
})();

export const crc32 = bytes => {
    let crc = -1;
    for (let i = 0; i < bytes.length; i++) {
        crc = (crc >>> 8) ^ crcTable[(crc ^ bytes[i]) & 0xFF];
    }
    return (crc ^ -1) >>> 0;
};

const textEncoder = typeof TextEncoder === 'undefined' ? null : new TextEncoder();
const encodeText = text => {
    if (textEncoder) return textEncoder.encode(text);
    const unescaped = unescape(encodeURIComponent(text));
    const bytes = new Uint8Array(unescaped.length);
    for (let i = 0; i < unescaped.length; i++) bytes[i] = unescaped.charCodeAt(i);
    return bytes;
};

// files: [{name, data: string | Uint8Array}]
export const buildZip = files => {
    const chunks = [];
    const centralDirectory = [];
    let offset = 0;
    const push = bytes => {
        chunks.push(bytes);
        offset += bytes.length;
    };
    files.forEach(file => {
        const nameBytes = encodeText(file.name);
        const data = typeof file.data === 'string' ? encodeText(file.data) : file.data;
        const crc = crc32(data);
        const localHeader = new DataView(new ArrayBuffer(30));
        localHeader.setUint32(0, 0x04034b50, true);
        localHeader.setUint16(4, 20, true);
        localHeader.setUint16(6, 0x0800, true); // UTF-8 file names
        localHeader.setUint16(8, 0, true); // store
        localHeader.setUint32(14, crc, true);
        localHeader.setUint32(18, data.length, true);
        localHeader.setUint32(22, data.length, true);
        localHeader.setUint16(26, nameBytes.length, true);
        const localOffset = offset;
        push(new Uint8Array(localHeader.buffer));
        push(nameBytes);
        push(data);

        const centralHeader = new DataView(new ArrayBuffer(46));
        centralHeader.setUint32(0, 0x02014b50, true);
        centralHeader.setUint16(4, 20, true);
        centralHeader.setUint16(6, 20, true);
        centralHeader.setUint16(8, 0x0800, true);
        centralHeader.setUint16(10, 0, true);
        centralHeader.setUint32(16, crc, true);
        centralHeader.setUint32(20, data.length, true);
        centralHeader.setUint32(24, data.length, true);
        centralHeader.setUint16(28, nameBytes.length, true);
        centralHeader.setUint32(42, localOffset, true);
        centralDirectory.push(new Uint8Array(centralHeader.buffer), nameBytes);
    });
    const centralStart = offset;
    centralDirectory.forEach(push);
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, files.length, true);
    end.setUint16(10, files.length, true);
    end.setUint32(12, offset - centralStart, true);
    end.setUint32(16, centralStart, true);
    push(new Uint8Array(end.buffer));
    return new Blob(chunks, {type: 'application/zip'});
};

export const buildElectronTemplateZip = (title, projectBase64) => {
    const name = sanitizeFilename(title);
    const packageName = name.toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '') ||
        'xpenguin-project';
    const html = buildStandaloneHtml(title, projectBase64);
    const packageJson = JSON.stringify({
        name: packageName,
        version: '1.0.0',
        description: `${name} - exported from XPenguin`,
        main: 'main.js',
        author: 'XPenguin',
        license: 'MIT',
        scripts: {
            start: 'electron .',
            dist: 'electron-builder --win portable'
        },
        devDependencies: {
            'electron': '^33.0.0',
            'electron-builder': '^25.0.0'
        },
        build: {
            appId: `com.xpeugin.${packageName}`,
            productName: name,
            files: ['main.js', 'index.html', 'package.json'],
            win: {target: 'portable'}
        }
    }, null, 2);
    const mainJs = `const {app, BrowserWindow} = require('electron');
const path = require('path');

function createWindow () {
    const window = new BrowserWindow({
        width: 960,
        height: 720,
        autoHideMenuBar: true,
        webPreferences: {contextIsolation: true}
    });
    window.loadFile(path.join(__dirname, 'index.html'));
}

app.whenReady().then(createWindow);
app.on('window-all-closed', () => app.quit());
`;
    const readme = `# ${name} (Electron)

Exported from XPenguin. A browser cannot compile a Windows .exe by itself,
so this folder is a ready-to-build Electron app containing your project.

## Build the .exe

1. Install Node.js from https://nodejs.org/
2. In this folder run:

       npm install
       npm run dist

3. The portable Windows app appears in the \`dist\` folder as a single .exe.

Run it without building with \`npm start\` after \`npm install\`.

Note: the player loads the Scratch runtime from a CDN, so the app needs
internet access the first time it runs. Projects that use unsandboxed
TurboWarp custom extensions may not run in this player; use the
TurboWarp Packager (https://packager.turbowarp.org/) for those.
`;
    return buildZip([
        {name: `${packageName}/package.json`, data: packageJson},
        {name: `${packageName}/main.js`, data: mainJs},
        {name: `${packageName}/index.html`, data: html},
        {name: `${packageName}/README.md`, data: readme}
    ]);
};
