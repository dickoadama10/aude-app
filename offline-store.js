'use strict';

(function (global) {
    const PREFIX = 'aalcgt.offline.v1.';

    function userKey(kind, userId) {
        if (userId === undefined || userId === null || String(userId) === '') {
            throw new Error('Impossible de stocker les données hors ligne sans identifiant de compte.');
        }
        return PREFIX + kind + '.' + String(userId);
    }

    function readJson(key, fallback, expectedType) {
        const value = global.localStorage.getItem(key);
        if (value === null) return fallback;
        let parsed;
        try {
            parsed = JSON.parse(value);
        } catch (error) {
            throw new Error('Les données hors ligne sont illisibles (' + key + ').');
        }
        if (expectedType && (expectedType === 'array' ? !Array.isArray(parsed) :
            !parsed || typeof parsed !== 'object' || Array.isArray(parsed))) {
            throw new Error('Le format des données hors ligne est invalide (' + key + ').');
        }
        return parsed;
    }

    global.AALCGTOfflineStore = {
        readCache(userId) {
            return readJson(userKey('cache', userId), {}, 'object');
        },
        writeCache(userId, value) {
            if (!value || typeof value !== 'object' || Array.isArray(value)) {
                throw new Error('Le cache hors ligne doit être un objet.');
            }
            global.localStorage.setItem(userKey('cache', userId), JSON.stringify(value));
        },
        readQueue(userId) {
            return readJson(userKey('queue', userId), [], 'array');
        },
        writeQueue(userId, value) {
            if (!Array.isArray(value)) throw new Error('La file hors ligne doit être une liste.');
            global.localStorage.setItem(userKey('queue', userId), JSON.stringify(value));
        }
    };
})(window);
