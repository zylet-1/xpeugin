import {
    buildElectronTemplateZip,
    buildStandaloneHtml,
    buildZip,
    crc32,
    sanitizeFilename
} from '../../../src/lib/export-project';

const readBlob = blob => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(new Uint8Array(reader.result));
    reader.onerror = reject;
    reader.readAsArrayBuffer(blob);
});

describe('export-project', () => {
    test('sanitizeFilename strips path characters and falls back', () => {
        expect(sanitizeFilename('My <Game>: 2/3?')).toBe('My Game 2 3');
        expect(sanitizeFilename('   ')).toBe('xpeugin-project');
        expect(sanitizeFilename(null)).toBe('xpeugin-project');
    });

    test('crc32 matches the standard check value', () => {
        const bytes = new Uint8Array([0x31, 0x32, 0x33, 0x34, 0x35, 0x36, 0x37, 0x38, 0x39]);
        expect(crc32(bytes)).toBe(0xCBF43926);
    });

    test('buildStandaloneHtml embeds the project and escapes the title', () => {
        const html = buildStandaloneHtml('<b>Game</b>', 'QUJD');
        expect(html).toContain('QUJD');
        expect(html).toContain('<title>b Game b</title>');
        expect(html).toContain('scratch-vm');
    });

    test('buildZip produces a zip with local and central headers', async () => {
        const blob = buildZip([{name: 'a.txt', data: 'hello'}]);
        const buffer = await readBlob(blob);
        // Local file header signature PK\x03\x04
        expect(Array.from(buffer.slice(0, 4))).toEqual([0x50, 0x4B, 0x03, 0x04]);
        const text = String.fromCharCode.apply(null, Array.from(buffer));
        expect(text).toContain('a.txt');
        expect(text).toContain('hello');
    });

    test('buildElectronTemplateZip contains the Electron project files', async () => {
        const blob = buildElectronTemplateZip('My Game', 'QUJD');
        const buffer = await readBlob(blob);
        const text = String.fromCharCode.apply(null, Array.from(buffer));
        expect(text).toContain('my-game/package.json');
        expect(text).toContain('my-game/main.js');
        expect(text).toContain('my-game/index.html');
        expect(text).toContain('electron-builder');
        expect(text).toContain('QUJD');
    });
});
