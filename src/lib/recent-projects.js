// Recent projects, like in the Scratch desktop app: every project that is
// saved or opened is remembered locally (IndexedDB) so it can be reopened
// from File > Recent projects. This works the same in the web editor, the
// desktop apps and the Android app, because they all bundle this editor.
// Nothing leaves the device.

const DB_NAME = 'xpenguin-recent-projects';
const STORE_NAME = 'projects';
const MAX_RECENT_PROJECTS = 10;

const openDatabase = () => new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
        reject(new Error('IndexedDB is not available'));
        return;
    }
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
        request.result.createObjectStore(STORE_NAME, {keyPath: 'id'});
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
});

const runTransaction = (mode, work) => openDatabase().then(db => new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, mode);
    const store = transaction.objectStore(STORE_NAME);
    let result;
    try {
        result = work(store);
    } catch (error) {
        reject(error);
        return;
    }
    transaction.oncomplete = () => {
        db.close();
        resolve(result && result.result);
    };
    transaction.onerror = () => {
        db.close();
        reject(transaction.error);
    };
}));

const projectIdForTitle = title => `project:${(title || 'Scratch Project').trim().toLowerCase()}`;

// Remember a saved/opened project. Saving the same title again replaces the
// older copy, so the list behaves like a real "recent files" list.
const captureStageThumbnail = vm => {
    try {
        const source = vm && vm.renderer && vm.renderer.canvas;
        if (!source || !source.width) return null;
        if (vm.renderer.draw) vm.renderer.draw();
        const canvas = document.createElement('canvas');
        canvas.width = 320;
        canvas.height = 240;
        canvas.getContext('2d').drawImage(source, 0, 0, canvas.width, canvas.height);
        return canvas.toDataURL('image/jpeg', 0.72);
    } catch (error) {
        return null;
    }
};

const rememberRecentProject = (title, blob, thumbnail) => {
    if (!blob) return Promise.resolve();
    const cleanTitle = (title || 'Scratch Project').substring(0, 100);
    return runTransaction('readwrite', store => {
        store.put({
            id: projectIdForTitle(cleanTitle),
            title: cleanTitle,
            updatedAt: Date.now(),
            blob: blob,
            thumbnail: thumbnail || null
        });
        const allRequest = store.getAll();
        allRequest.onsuccess = () => {
            const sorted = allRequest.result
                .sort((a, b) => b.updatedAt - a.updatedAt);
            sorted.slice(MAX_RECENT_PROJECTS).forEach(project => store.delete(project.id));
        };
    }).catch(() => {}); // Recents are a convenience; never break saving.
};

const listRecentProjects = () => runTransaction('readonly', store => store.getAll())
    .then(projects => (projects || [])
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .map(project => ({id: project.id, title: project.title, updatedAt: project.updatedAt, thumbnail: project.thumbnail || null}))) // eslint-disable-line max-len
    .catch(() => []);

const getRecentProject = id => runTransaction('readonly', store => store.get(id))
    .catch(() => null);

const clearRecentProjects = () => runTransaction('readwrite', store => store.clear())
    .catch(() => {});

export {
    captureStageThumbnail,
    clearRecentProjects,
    getRecentProject,
    listRecentProjects,
    rememberRecentProject
};
