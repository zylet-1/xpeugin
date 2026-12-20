// XPenguin: Xcratch (.mjs) extension support on top of the TurboWarp VM.
//
// Xcratch extensions are ES modules, typically:
//   export {ExtensionBlocks as blockClass, entry};
// or a default-exported class whose constructor takes the runtime.
// The TurboWarp VM only loads classic scripts (Scratch.extensions.register),
// so a .mjs file fails there with a syntax error. This module intercepts
// loadExtensionURL for .mjs URLs, imports the module, instantiates the
// block class with the real runtime and registers it the same way the VM
// registers unsandboxed extensions, so blocks, the compiler and saving the
// extension URL into .sb3 projects all keep working.
//
// Xcratch extensions run unsandboxed (they need the runtime), so loading is
// only allowed when the security manager already trusts the URL: the user
// picked it from the built-in gallery, pasted it into Custom Extension, chose
// the file with "Run without sandbox" checked, or approved it while opening
// a project. Those call sites call manuallyTrustExtension() first.
import dispatch from 'scratch-vm/src/dispatch/central-dispatch';
import formatMessageImport from 'format-message';

// CJS/ESM interop: the callable may sit on .default depending on bundling.
const formatMessage = formatMessageImport.default || formatMessageImport;

/**
 * @param {string} url Extension URL
 * @returns {boolean} True if this looks like an Xcratch ES module
 */
const isXcratchModuleURL = url => {
    if (typeof url !== 'string') return false;
    try {
        const parsed = new URL(url, window.location.href);
        // Blob URLs for local .mjs files carry the file name in the hash.
        return /\.mjs$/i.test(parsed.pathname) || /\.mjs$/i.test(decodeURIComponent(parsed.hash));
    } catch (e) {
        return /\.mjs($|\?)/i.test(url);
    }
};

const pickBlockClass = moduleNamespace => {
    const candidates = [
        moduleNamespace.blockClass,
        moduleNamespace.default,
        moduleNamespace.ExtensionBlocks,
        moduleNamespace.Extension
    ];
    for (const candidate of candidates) {
        if (typeof candidate === 'function') return candidate;
        // Some modules export a ready-made instance instead of a class.
        if (candidate && typeof candidate.getInfo === 'function') return candidate;
    }
    return null;
};

const loadXcratchExtension = async (vm, extensionURL) => {
    const extensionManager = vm.extensionManager;
    if (extensionManager.isExtensionURLLoaded(extensionURL)) return;

    const sandboxMode = await extensionManager.securityManager.getSandboxMode(extensionURL);
    if (sandboxMode !== 'unsandboxed') {
        throw new Error(
            'Xcratch (.mjs) extensions must run without the sandbox. ' +
            'Load the file with "Run without sandbox" checked, or add it from the extension gallery.'
        );
    }

    extensionManager.loadingAsyncExtensions++;
    try {
        const rewritten = await extensionManager.securityManager.rewriteExtensionURL(extensionURL);
        const moduleNamespace = await import(/* webpackIgnore: true */ rewritten);
        const blockClass = pickBlockClass(moduleNamespace);
        if (!blockClass) {
            throw new Error(`${extensionURL} is not an Xcratch extension (no blockClass export).`);
        }

        // Xcratch extensions read runtime.formatMessage in their constructor
        // and call formatMessage.setup() in getInfo(); the TurboWarp runtime
        // does not expose it, so provide the same format-message instance
        // the VM itself uses for locales.
        if (!vm.runtime.formatMessage) {
            vm.runtime.formatMessage = formatMessage;
        }
        const extensionObject = typeof blockClass === 'function' ?
            new blockClass(vm.runtime) : blockClass;
        if (!extensionObject || typeof extensionObject.getInfo !== 'function') {
            throw new Error(`${extensionURL} is not an Xcratch extension (no getInfo()).`);
        }
        if (typeof blockClass === 'function') {
            try {
                blockClass.formatMessage = formatMessage;
            } catch (e) {
                // Read-only static; the constructor already saw the runtime.
            }
        }

        const extensionInfo = extensionObject.getInfo();
        if (!extensionInfo || !extensionInfo.id) {
            throw new Error(`${extensionURL} is not an Xcratch extension (getInfo() has no id).`);
        }
        if (extensionManager.isExtensionLoaded(extensionInfo.id)) {
            extensionManager._finishedLoadingExtensionScript();
            return;
        }

        extensionManager._checkExternalCommunication(extensionInfo);
        const fakeWorkerId = extensionManager.nextExtensionWorker++;
        const serviceName = `unsandboxed.${fakeWorkerId}.${extensionInfo.id}`;
        dispatch.setServiceSync(serviceName, extensionObject);
        dispatch.callSync('extensions', 'registerExtensionServiceSync', serviceName);
        extensionManager._loadedExtensions.set(extensionInfo.id, serviceName);
        extensionManager.workerURLs[fakeWorkerId] = extensionURL;
        if (typeof vm.runtime.compilerRegisterExtension === 'function') {
            vm.runtime.compilerRegisterExtension(extensionInfo.id, extensionObject);
        }
        extensionManager._finishedLoadingExtensionScript();
    } catch (error) {
        extensionManager._failedLoadingExtensionScript(error);
        throw error;
    }
};

/**
 * Patch a VM so .mjs (Xcratch) extension URLs load as ES modules while
 * every other URL keeps the stock TurboWarp behaviour.
 * @param {object} vm Virtual machine
 */
const installXcratchSupport = vm => {
    const extensionManager = vm.extensionManager;
    if (!extensionManager || extensionManager.__xpenguinXcratchInstalled) return;
    const originalLoadExtensionURL = extensionManager.loadExtensionURL.bind(extensionManager);
    extensionManager.loadExtensionURL = extensionURL => {
        if (isXcratchModuleURL(extensionURL)) {
            return loadXcratchExtension(vm, extensionURL);
        }
        return originalLoadExtensionURL(extensionURL);
    };
    extensionManager.__xpenguinXcratchInstalled = true;
};

export {
    isXcratchModuleURL,
    loadXcratchExtension,
    installXcratchSupport
};
