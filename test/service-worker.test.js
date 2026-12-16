'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const serviceWorkerSource = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8');

function createServiceWorker(fetchImplementation, initialCache) {
    const listeners = {};
    const cached = new Map(initialCache || []);
    const location = new URL('https://example.test/aude-app/sw.js');
    const cache = {
        async match(request) {
            const key = typeof request === 'string' ? new URL(request, location).href : request.url;
            return cached.get(key);
        },
        async put(request, response) {
            cached.set(typeof request === 'string' ? new URL(request, location).href : request.url, response);
        },
        async addAll() {}
    };
    const self = {
        location,
        clients: { claim: async () => {} },
        addEventListener(name, callback) { listeners[name] = callback; },
        skipWaiting: async () => {}
    };
    const caches = {
        open: async () => cache,
        match: (request) => cache.match(request),
        keys: async () => ['aalcgt-shell-v2'],
        delete: async () => true
    };
    vm.runInNewContext(serviceWorkerSource, {
        self, caches, URL, fetch: fetchImplementation
    });
    return { listeners, location };
}

async function dispatchFetch(serviceWorker, request) {
    let responsePromise;
    serviceWorker.listeners.fetch({
        request,
        respondWith(promise) { responsePromise = Promise.resolve(promise); }
    });
    return responsePromise;
}

test('service worker serves the cached application shell when navigation is offline', async () => {
    const cachedPage = { source: 'cached app shell' };
    const worker = createServiceWorker(async () => { throw new TypeError('offline'); }, [
        ['https://example.test/aude-app/index.html', cachedPage]
    ]);

    const response = await dispatchFetch(worker, {
        method: 'GET',
        mode: 'navigate',
        url: 'https://example.test/aude-app/'
    });

    assert.equal(response, cachedPage);
});

test('service worker never substitutes the app shell for Supabase responses', async () => {
    let networkRequested = false;
    const worker = createServiceWorker(async () => { networkRequested = true; });

    const response = await dispatchFetch(worker, {
        method: 'GET',
        mode: 'cors',
        url: 'https://project.supabase.co/rest/v1/profiles'
    });

    assert.equal(response, undefined);
    assert.equal(networkRequested, false);
});

test('service worker caches opaque CDN scripts for later offline use', async () => {
    let networkRequests = 0;
    const opaqueScript = { ok: false, type: 'opaque', clone() { return this; } };
    const worker = createServiceWorker(async () => {
        networkRequests += 1;
        if (networkRequests === 1) return opaqueScript;
        throw new TypeError('offline');
    });
    const request = {
        method: 'GET',
        mode: 'no-cors',
        url: 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2'
    };

    assert.equal(await dispatchFetch(worker, request), opaqueScript);
    assert.equal(await dispatchFetch(worker, request), opaqueScript);
    assert.equal(networkRequests, 2);
});
