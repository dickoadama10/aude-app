'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const storeSource = fs.readFileSync(path.join(__dirname, '..', 'offline-store.js'), 'utf8');

function createStore() {
    const values = new Map();
    const window = {
        localStorage: {
            getItem(key) { return values.has(key) ? values.get(key) : null; },
            setItem(key, value) { values.set(key, String(value)); }
        }
    };
    vm.runInNewContext(storeSource, { window });
    return window.AALCGTOfflineStore;
}

test('offline queues are isolated by account and keep operations in order', () => {
    const store = createStore();
    const memberQueue = [{ path: '/data/transactions', request: { method: 'PUT' } }];

    store.writeQueue(10, memberQueue);

    assert.deepEqual(JSON.parse(JSON.stringify(store.readQueue(10))), memberQueue);
    assert.deepEqual(JSON.parse(JSON.stringify(store.readQueue(11))), []);
});

test('offline cache is isolated by account and rejects corrupted data', () => {
    const store = createStore();
    store.writeCache(10, { user: { id: 10 } });
    store.writeCache(11, { user: { id: 11 } });

    assert.equal(store.readCache(10).user.id, 10);
    assert.equal(store.readCache(11).user.id, 11);
    assert.throws(() => store.writeCache(10, []), /doit être un objet/);
});
