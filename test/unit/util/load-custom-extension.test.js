import normalizeExtensionURL from '../../../src/lib/normalize-extension-url';

describe('normalizeExtensionURL', () => {
    const pagesBase = 'https://zylet-1.github.io/xpeugin/';

    test('gallery paths resolve against the GitHub Pages project path', () => {
        expect(normalizeExtensionURL('static/extensions/variables-expanded.js', pagesBase))
            .toBe('https://zylet-1.github.io/xpeugin/static/extensions/variables-expanded.js');
        expect(normalizeExtensionURL('static/extensions/files-expanded.js', pagesBase))
            .toBe('https://zylet-1.github.io/xpeugin/static/extensions/files-expanded.js');
        expect(normalizeExtensionURL('./static/extensions/pause.js', pagesBase))
            .toBe('https://zylet-1.github.io/xpeugin/static/extensions/pause.js');
    });

    test('absolute and protocol-relative URLs are kept', () => {
        expect(normalizeExtensionURL('https://extensions.example.com/foo.js', pagesBase))
            .toBe('https://extensions.example.com/foo.js');
        expect(normalizeExtensionURL('//extensions.example.com/foo.js', pagesBase))
            .toBe('https://extensions.example.com/foo.js');
    });

    test('bare domains typed into the loader still get https', () => {
        expect(normalizeExtensionURL('extensions.example.com/foo.js', pagesBase))
            .toBe('https://extensions.example.com/foo.js');
        expect(normalizeExtensionURL('example.com', pagesBase))
            .toBe('https://example.com/');
    });

    test('a plain file name is relative, not a domain', () => {
        expect(normalizeExtensionURL('variables-expanded.js', pagesBase))
            .toBe('https://zylet-1.github.io/xpeugin/variables-expanded.js');
    });
});
