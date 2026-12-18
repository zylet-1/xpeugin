const normalizeExtensionURL = (url, base = window.location.href) => {
    const trimmed = String(url || '').trim();
    if (/^localhost(:\d+)?([/?#]|$)/i.test(trimmed)) {
        return new URL(`http://${trimmed}`, base).href;
    }
    if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed) || trimmed.startsWith('//')) {
        return new URL(trimmed, base).href;
    }
    // Gallery entries are paths relative to the editor, e.g.
    // "static/extensions/variables-expanded.js". They must resolve against
    // the page URL (including a GitHub Pages project path such as
    // /xpeugin/), not be mistaken for a bare domain like "static".
    // Only a first segment that looks like a host name (contains a dot and
    // is not itself a .js/.mjs file name) is treated as a bare domain typed
    // into the Extension Loader prompt.
    const firstSegment = trimmed.split(/[/?#]/)[0];
    const looksLikeDomain = /^[a-z0-9-]+(\.[a-z0-9-]+)+(:\d+)?$/i.test(firstSegment) &&
        !/\.(js|mjs)$/i.test(firstSegment);
    const withScheme = looksLikeDomain ? `https://${trimmed}` : trimmed;
    return new URL(withScheme, base).href;
};

export default normalizeExtensionURL;
