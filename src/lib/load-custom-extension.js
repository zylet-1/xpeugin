import ArgumentType from 'scratch-vm/src/extension-support/argument-type';
import BlockType from 'scratch-vm/src/extension-support/block-type';
// eslint-disable-next-line import/no-unresolved
import Thread from 'scratch-vm/src/engine/thread';
// eslint-disable-next-line import/no-unresolved
import vmExecute from 'scratch-vm/src/engine/execute';
// eslint-disable-next-line import/no-unresolved
import RenderedTarget from 'scratch-vm/src/sprites/rendered-target';
// eslint-disable-next-line import/no-unresolved
import Sprite from 'scratch-vm/src/sprites/sprite';
// eslint-disable-next-line import/no-unresolved
import Variable from 'scratch-vm/src/engine/variable';
// eslint-disable-next-line import/no-unresolved
import Scratch3ControlBlocks from 'scratch-vm/src/blocks/scratch3_control';
// eslint-disable-next-line import/no-unresolved
import Scratch3DataBlocks from 'scratch-vm/src/blocks/scratch3_data';
// eslint-disable-next-line import/no-unresolved
import Scratch3EventBlocks from 'scratch-vm/src/blocks/scratch3_event';
// eslint-disable-next-line import/no-unresolved
import Scratch3LooksBlocks from 'scratch-vm/src/blocks/scratch3_looks';
// eslint-disable-next-line import/no-unresolved
import Scratch3MotionBlocks from 'scratch-vm/src/blocks/scratch3_motion';
// eslint-disable-next-line import/no-unresolved
import Scratch3OperatorsBlocks from 'scratch-vm/src/blocks/scratch3_operators';
// eslint-disable-next-line import/no-unresolved
import Scratch3ProceduresBlocks from 'scratch-vm/src/blocks/scratch3_procedures';
// eslint-disable-next-line import/no-unresolved
import Scratch3SensingBlocks from 'scratch-vm/src/blocks/scratch3_sensing';
// eslint-disable-next-line import/no-unresolved
import Scratch3SoundBlocks from 'scratch-vm/src/blocks/scratch3_sound';
// eslint-disable-next-line import/no-unresolved
import Timer from 'scratch-vm/src/util/timer';
import extensionLibraryContent from './libraries/extensions/index.jsx';
import Cast from './turbowarp-cast';
import normalizeExtensionURL from './normalize-extension-url';

const loadedExtensionsByURL = new Map();
const localModuleUrls = [];
let turboWarpExtensionLoadQueue = Promise.resolve();

const ensureExtensionLibrary = vm => {
    if (!vm.extensionManager.extensionLibraryContent) {
        vm.extensionManager.extensionLibraryContent = extensionLibraryContent;
    }
};


// TurboWarp extensions may read vm.exports.i_will_not_ask_for_help_when_these_break()
// (compiler internals) at load time. XPenguin 2.0 uses the TurboWarp VM, which
// provides the real compiler exports; this fallback only fills them in if a
// VM without them is ever used.
const ensureVmExports = vm => {
    if (vm.exports && vm.exports.i_will_not_ask_for_help_when_these_break) return;
    class TypedInput {
        constructor (source, type) {
            this.source = source; this.type = type;
        }
        asSafe () {
            return `(${this.source})`;
        }
        asNumber () {
            return `(+(${this.source}) || 0)`;
        }
        asString () {
            return `(("" + (${this.source})))`;
        }
        asBoolean () {
            return `(!!(${this.source}))`;
        }
        asUnknown () {
            return `(${this.source})`;
        }
    }
    class Frame {
        constructor (isLoop, blockType) {
            this.isLoop = !!isLoop; this.blockType = blockType; this.isLastBlock = false;
        }
    }
    class ScriptTreeGenerator {
        descendStackedBlock () {
            return {kind: 'noop'};
        }
        descendInput () {
            return {kind: 'constant', value: 0};
        }
        descendInputOfBlock () {
            return {kind: 'constant', value: 0};
        }
        walkStack () {
            return [];
        }
    }
    class JSGenerator {
        descendStackedBlock () {}
        descendInput () {
            return new TypedInput('0', 0);
        }
        descendStack () {}
        yieldNotWarp () {}
        resetVariableInputs () {}
    }
    JSGenerator.exports = {Frame, TypedInput, TYPE_NUMBER: 1, TYPE_STRING: 2, TYPE_BOOLEAN: 3, TYPE_UNKNOWN: 0};
    JSGenerator.unstable_exports = JSGenerator.exports;
    const compilerExports = {
        Thread,
        execute: vmExecute,
        RenderedTarget,
        Sprite,
        Variable,
        JSGenerator,
        ScriptTreeGenerator,
        IRGenerator: {exports: {ScriptTreeGenerator}}
    };
    vm.exports = Object.assign({}, vm.exports, compilerExports, {
        i_will_not_ask_for_help_when_these_break: () => compilerExports,
        these_broke_before_and_will_break_again: () => compilerExports
    });
};

// TurboWarp's VM exposes every block package and loaded extension on the
// runtime as runtime.ext_<id> (e.g. runtime.ext_scratch3_looks), and
// unsandboxed extensions read and patch those objects at load time; Events+
// crashed with "Cannot read properties of undefined (reading 'constructor')"
// because the Xcratch VM never sets them. Expose the core packages under the
// same names. The objects sit on the real classes' prototypes so
// `ext.constructor.prototype` patching reaches the code the primitives run,
// but their constructors are not run again: a second real instance would
// register duplicate runtime listeners (e.g. double "when key pressed"
// hats). Primitive execution keeps using the VM's own instances.
const coreBlockPackages = {
    scratch3_control: Scratch3ControlBlocks,
    scratch3_data: Scratch3DataBlocks,
    scratch3_event: Scratch3EventBlocks,
    scratch3_looks: Scratch3LooksBlocks,
    scratch3_motion: Scratch3MotionBlocks,
    scratch3_operators: Scratch3OperatorsBlocks,
    scratch3_procedures: Scratch3ProceduresBlocks,
    scratch3_sensing: Scratch3SensingBlocks,
    scratch3_sound: Scratch3SoundBlocks
};

const ensureRuntimeExtensionObjects = vm => {
    const runtime = vm.runtime;
    for (const packageName of Object.keys(coreBlockPackages)) {
        const key = `ext_${packageName}`;
        if (runtime[key]) continue;
        const packageObject = Object.create(coreBlockPackages[packageName].prototype);
        packageObject.runtime = runtime;
        // Plain state fields the constructors would have set, so methods
        // called through runtime.ext_* do not trip over undefined.
        packageObject._counter = 0;
        packageObject._answer = '';
        packageObject._timer = new Timer();
        packageObject._cachedLoudness = -1;
        packageObject._cachedLoudnessTimestamp = 0;
        packageObject._questionList = [];
        packageObject.waitingSounds = {};
        runtime[key] = packageObject;
    }

    // Loaded extensions get the same treatment: capture the instance the
    // extension manager creates and expose it as runtime.ext_<id>.
    const extensionManager = vm.extensionManager;
    if (extensionManager && typeof extensionManager.registerExtensionBlock === 'function' &&
        !extensionManager.__extObjectCaptureInstalled) {
        const originalRegister = extensionManager.registerExtensionBlock.bind(extensionManager);
        extensionManager.registerExtensionBlock = (entry, blockClass, preload) => {
            const instance = originalRegister(entry, blockClass, preload);
            if (instance && entry && entry.extensionId) {
                runtime[`ext_${entry.extensionId}`] = instance;
            }
            return instance;
        };
        extensionManager.__extObjectCaptureInstalled = true;
    }

    // Other TurboWarp runtime surface extensions reach for at load or run
    // time. threadMap lookups that miss fall back to pushing a new thread,
    // which is what these extensions already do when no thread is found.
    if (!runtime.threadMap) runtime.threadMap = new Map();
    if (typeof runtime.stageWidth === 'undefined') {
        Object.defineProperty(runtime, 'stageWidth', {
            get: () => runtime.constructor.STAGE_WIDTH
        });
    }
    if (typeof runtime.stageHeight === 'undefined') {
        Object.defineProperty(runtime, 'stageHeight', {
            get: () => runtime.constructor.STAGE_HEIGHT
        });
    }
    if (typeof runtime.allScriptsDo !== 'function') {
        runtime.allScriptsDo = callback => {
            for (const target of runtime.targets) {
                for (const scriptId of target.blocks.getScripts()) {
                    callback(scriptId, target);
                }
            }
        };
    }
};

const ensureTurboWarpGuiCompatibility = vm => {
    ensureVmExports(vm);
    ensureRuntimeExtensionObjects(vm);
    const runtime = vm.runtime;
    if (!runtime.extensionStorage) runtime.extensionStorage = {};
    if (!runtime.extensionStorage.SPmbpCST) runtime.extensionStorage.SPmbpCST = {};

    const ensureTargetStorage = target => {
        if (!target.extensionStorage) target.extensionStorage = {};
    };
    runtime.targets.forEach(ensureTargetStorage);
    if (!runtime.__customExtensionTargetStorageListener) {
        runtime.on('targetWasCreated', ensureTargetStorage);
        runtime.__customExtensionTargetStorageListener = true;
    }
};

const ensureRendererOverlaySupport = vm => {
    const renderer = vm.renderer;
    if (!renderer || (typeof renderer.addOverlay === 'function' && typeof renderer.removeOverlay === 'function')) {
        return;
    }

    const containersByElement = new Map();
    renderer.addOverlay = (element, mode) => { // eslint-disable-line no-param-reassign
        const canvas = renderer.canvas;
        const stage = canvas && canvas.closest('[data-scratch-stage]');
        const overlayLayer = stage && stage.parentElement.querySelector('[data-scratch-stage-overlays]');
        if (!overlayLayer) {
            throw new Error('The editor stage overlay layer is not available.');
        }

        const container = document.createElement('div');
        container.style.position = 'absolute';
        container.style.top = '0';
        container.style.left = '0';
        container.style.width = '100%';
        container.style.height = '100%';
        container.style.overflow = 'visible';
        container.style.pointerEvents = 'none';
        container.style.zIndex = '1';
        container.dataset.overlayMode = mode || 'scale';
        overlayLayer.appendChild(container);
        container.appendChild(element);
        containersByElement.set(element, container);
        return {container: container};
    };
    renderer.removeOverlay = element => { // eslint-disable-line no-param-reassign
        const container = containersByElement.get(element);
        if (container) container.remove();
        containersByElement.delete(element);
    };
};

const getExtensionPath = url => {
    try {
        return new URL(url, window.location.href).pathname.toLowerCase();
    } catch (error) {
        return String(url).toLowerCase();
    }
};

const translate = (message, substitutions = {}) => {
    const text = typeof message === 'string' ?
        message : (message && (message.default || message.defaultMessage)) || '';
    return text.replace(/\{([^}]+)\}/g, (placeholder, key) => (
        Object.prototype.hasOwnProperty.call(substitutions, key) ?
            Cast.toString(substitutions[key]) : placeholder
    ));
};

const download = (url, fileName) => new Promise(resolve => {
    const link = document.createElement('a');
    link.href = Cast.toString(url);
    link.download = Cast.toString(fileName);
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    link.remove();
    // Let the browser start reading a blob URL before its caller revokes it.
    window.setTimeout(resolve, 0);
});

const registerTurboWarpExtension = (extension, name, url, vm) => {
    if (!extension || typeof extension.getInfo !== 'function') {
        throw new Error(`${name} did not register a TurboWarp extension.`);
    }

    const info = extension.getInfo();
    const extensionId = info && info.id;
    if (!extensionId || !/^[a-z0-9]+$/i.test(extensionId)) {
        throw new Error('The extension ID must contain only letters and numbers.');
    }

    if (vm.extensionManager.isExtensionLoaded &&
        vm.extensionManager.isExtensionLoaded(extensionId)) {
        if (url) loadedExtensionsByURL.set(url, extensionId);
        return extensionId;
    }

    const entry = {
        extensionId: extensionId,
        name: info.name || extensionId,
        description: info.description || '',
        iconURL: info.menuIconURI || info.iconURI,
        insetIconURL: info.blockIconURI,
        extensionURL: url || `local:${name}`
    };
    const blockClass = class {
        constructor () {
            return extension;
        }
    };
    ensureExtensionLibrary(vm);
    if (typeof vm.extensionManager.registerExtensionBlock === 'function') {
        vm.extensionManager.registerExtensionBlock(entry, blockClass);
    } else if (typeof vm.extensionManager._registerInternalExtension === 'function') {
        // TurboWarp VM (XPenguin 2.0) registers extension objects directly.
        vm.extensionManager._registerInternalExtension(extension);
        vm.runtime[`ext_${extensionId}`] = extension;
    } else {
        throw new Error('This VM cannot register custom extensions.');
    }
    if (url) loadedExtensionsByURL.set(url, extensionId);
    return extensionId;
};

const executeTurboWarpScript = (source, scriptURL, name, url, vm) => {
    const execute = () => new Promise((resolve, reject) => {
        let extension = null;
        let notifyRegistered = null;
        let settled = false;
        let blobURL = null;
        let scriptRuntimeError = null;
        const previousScratch = window.Scratch;
        ensureTurboWarpGuiCompatibility(vm);
        ensureRendererOverlaySupport(vm);
        if (vm.ScratchBlocks) window.ScratchBlocks = vm.ScratchBlocks;
        const scratchAPI = {
            vm: vm,
            runtime: vm.runtime,
            renderer: vm.renderer,
            gui: {
                getBlockly: () => {
                    const scratchBlocks = vm.ScratchBlocks || window.ScratchBlocks;
                    return scratchBlocks ?
                        Promise.resolve(scratchBlocks) :
                        Promise.reject(new Error('The Scratch Blocks workspace is not available yet.'));
                }
            },
            BlockType: BlockType,
            ArgumentType: ArgumentType,
            Cast: Cast,
            fetch: (...args) => window.fetch(...args),
            download: download,
            // TurboWarp permission helpers. Extensions here run unsandboxed
            // in the editor page, so the answer is always yes.
            canFetch: () => Promise.resolve(true),
            canGeolocate: () => Promise.resolve(true),
            canRecordAudio: () => Promise.resolve(true),
            canRecordVideo: () => Promise.resolve(true),
            canReadClipboard: () => Promise.resolve(true),
            canNotify: () => Promise.resolve(true),
            canOpenWindow: () => Promise.resolve(true),
            canRedirect: () => Promise.resolve(true),
            canEmbed: () => Promise.resolve(true),
            openWindow: target => window.open(Cast.toString(target), '_blank', 'noopener,noreferrer'),
            external: {
                importModule: target => import(/* webpackIgnore: true */ Cast.toString(target))
            },
            extensions: {
                unsandboxed: true,
                isTurboWarp: true,
                isPenguinMod: false,
                register: candidate => {
                    if (extension) throw new Error('A file can register only one extension.');
                    // Some extensions register a class instead of an instance.
                    extension = (typeof candidate === 'function') ? new candidate() : candidate;
                    if (notifyRegistered) notifyRegistered();
                }
            },
            translate: translate
        };
        scratchAPI.translate.setup = () => {};
        window.Scratch = scratchAPI;

        const script = document.createElement('script');
        script.async = true;
        const looksLikeModule = typeof source === 'string' &&
            /^\s*(import[\s({*'"]|export[\s{*])/m.test(source);
        if (looksLikeModule) script.type = 'module';
        if (scriptURL) {
            script.src = scriptURL;
        } else {
            blobURL = URL.createObjectURL(new Blob([source], {type: 'text/javascript'}));
            script.src = blobURL;
        }

        const captureScriptError = event => {
            if (!event.filename) return;
            let eventURL;
            try {
                eventURL = new URL(event.filename, window.location.href).href;
            } catch (error) {
                eventURL = event.filename;
            }
            if (eventURL !== script.src) return;
            scriptRuntimeError = event.error || new Error(event.message || `Error while running ${name}`);
        };
        window.addEventListener('error', captureScriptError, true);

        const cleanup = restoreScratch => {
            window.removeEventListener('error', captureScriptError, true);
            if (restoreScratch) {
                if (typeof previousScratch === 'undefined') {
                    delete window.Scratch;
                } else {
                    window.Scratch = previousScratch;
                }
            }
            script.remove();
            if (blobURL) URL.revokeObjectURL(blobURL);
        };
        const finish = () => {
            if (settled) return;
            settled = true;
            if (scriptRuntimeError && !extension) {
                cleanup(true);
                reject(scriptRuntimeError);
                return;
            }
            try {
                const extensionId = registerTurboWarpExtension(extension, name, url, vm);
                // TurboWarp extensions can refer to Scratch from block methods after loading.
                window.Scratch = scratchAPI;
                cleanup(false);
                resolve(extensionId);
            } catch (error) {
                cleanup(true);
                reject(error);
            }
        };
        script.onload = () => {
            if (extension || scriptRuntimeError) {
                finish();
                return;
            }
            // Some extensions register asynchronously (after a fetch or a
            // timer). Give them a few seconds before giving up.
            const timeout = window.setTimeout(finish, 5000);
            notifyRegistered = () => {
                window.clearTimeout(timeout);
                finish();
            };
        };
        script.onerror = () => {
            if (settled) return;
            settled = true;
            cleanup(true);
            reject(new Error(`Could not load extension script: ${name}`));
        };
        document.head.appendChild(script);
    });

    const loadPromise = turboWarpExtensionLoadQueue.then(execute);
    turboWarpExtensionLoadQueue = loadPromise.catch(() => null);
    return loadPromise;
};

const loadTurboWarpExtensionScript = (url, vm) => {
    let normalized;
    try {
        normalized = normalizeExtensionURL(url);
    } catch (error) {
        return Promise.reject(new Error(`Invalid extension URL: ${url}`));
    }
    const protocol = new URL(normalized).protocol;
    if (protocol !== 'http:' && protocol !== 'https:') {
        return Promise.reject(new Error('Extension URLs must use HTTP or HTTPS.'));
    }
    return executeTurboWarpScript(null, normalized, normalized, normalized, vm)
        .catch(firstError => {
            // The file may be an ES module served with a .js name. Retry by
            // fetching it (needs CORS) and running it as a module; relative
            // imports inside it will not resolve, but self-contained
            // modules will load.
            if (!window.fetch) throw firstError;
            return window.fetch(normalized)
                .then(response => {
                    if (!response.ok) throw firstError;
                    return response.text();
                })
                .then(source => {
                    if (!/^\s*(import[\s({*'"]|export[\s{*])/m.test(source)) throw firstError;
                    return executeTurboWarpScript(source, null, normalized, normalized, vm);
                })
                .catch(() => {
                    throw firstError;
                });
        });
};

const loadXcratchModule = (url, vm) => {
    ensureTurboWarpGuiCompatibility(vm);
    const isBlob = String(url).startsWith('blob:');
    const normalized = isBlob ? url : normalizeExtensionURL(url);
    return vm.extensionManager.fetchExtension(normalized)
        .then(({entry, blockClass}) => {
            ensureExtensionLibrary(vm);
            if (!(vm.extensionManager.isExtensionLoaded &&
                vm.extensionManager.isExtensionLoaded(entry.extensionId))) {
                vm.extensionManager.registerExtensionBlock(entry, blockClass);
            }
            loadedExtensionsByURL.set(normalized, entry.extensionId);
            return entry.extensionId;
        });
};

export const loadCustomExtensionURL = (url, vm) => {
    let normalized;
    try {
        normalized = normalizeExtensionURL(url);
    } catch (error) {
        return Promise.reject(new Error(`Invalid extension URL: ${url}`));
    }
    if (loadedExtensionsByURL.has(normalized)) {
        return Promise.resolve(loadedExtensionsByURL.get(normalized));
    }

    const path = getExtensionPath(normalized);
    if (/\.js$/.test(path)) return loadTurboWarpExtensionScript(normalized, vm);
    if (/\.mjs$/.test(path)) return loadXcratchModule(normalized, vm);

    // Unknown extension: TurboWarp scripts are far more common than Xcratch
    // modules, and a failed script load does not register anything, so try
    // the script first and fall back to the module loader.
    return loadTurboWarpExtensionScript(normalized, vm)
        .catch(() => loadXcratchModule(normalized, vm));
};

export const loadCustomExtensionFile = (file, vm) => {
    const name = file.name.toLowerCase();
    if (name.endsWith('.mjs')) {
        const url = URL.createObjectURL(file);
        localModuleUrls.push(url);
        return loadXcratchModule(url, vm);
    }
    if (!name.endsWith('.js')) {
        return Promise.reject(new Error('Choose a .js or .mjs extension file.'));
    }
    return file.text().then(source => executeTurboWarpScript(source, null, file.name, null, vm));
};
