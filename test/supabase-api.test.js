'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const adapterSource = fs.readFileSync(path.join(__dirname, '..', 'supabase-api.js'), 'utf8');

function createApi(config, client) {
    const window = {
        AALCGT_SUPABASE_CONFIG: config || { url: 'https://project.supabase.co', anonKey: 'public-key' },
        location: { href: 'file:///E:/local/index.html' },
        supabase: { createClient: () => client || ({}) }
    };
    vm.runInNewContext(adapterSource, { window, URLSearchParams });
    return window.SupabaseApi;
}

test('browser API honors permissions on public profiles and denies missing rights', async () => {
    const api = createApi();

    const financeAdmin = await api.request('/admin/access?permission=manage_finance', {}, {
        role: 'admin',
        permissions: { manage_finance: true }
    });
    assert.equal(financeAdmin.authorized, true);

    const treasurer = await api.request('/admin/access?permission=manage_finance', {}, {
        role: 'membre',
        bureauRole: 'tresorier'
    });
    assert.equal(treasurer.authorized, true);

    const assistantTreasurer = await api.request('/admin/access?permission=manage_finance', {}, {
        role: 'membre',
        bureauRole: 'tresorier-adjoint'
    });
    assert.equal(assistantTreasurer.authorized, true);

    await assert.rejects(
        api.request('/admin/access?permission=manage_members', {}, {
            role: 'admin',
            permissions: {}
        }),
        (error) => error.status === 403
    );
});

test('treasurer deputies can manage existing transactions', async () => {
    const existing = [{ id: 1, type: 'recette', status: 'validated', amount: 100 }];
    const updated = [{ id: 1, type: 'recette', status: 'validated', amount: 150 }];
    const savedRows = [];
    const client = {
        from: () => ({
            select() {
                return {
                    eq() { return this; },
                    maybeSingle: async () => ({ data: { data_json: existing }, error: null })
                };
            },
            upsert: async (row) => {
                savedRows.push(row);
                return { data: row, error: null };
            }
        })
    };
    const api = createApi(undefined, client);

    await api.request('/data/transactions', {
        method: 'PUT',
        body: JSON.stringify({ transactions: updated })
    }, { id: 1, role: 'membre', bureauRole: 'tresorier-adjoint' });

    assert.deepEqual(JSON.parse(JSON.stringify(savedRows[0].data_json)), updated);
});

test('auth emails always use the configured GitHub Pages redirect', async () => {
    const calls = [];
    const client = {
        auth: {
            signUp: async (options) => { calls.push(options.options.emailRedirectTo); return { data: { session: null }, error: null }; },
            resend: async (options) => { calls.push(options.options.emailRedirectTo); return { error: null }; },
            resetPasswordForEmail: async (email, options) => { calls.push(options.redirectTo); return { error: null }; }
        }
    };
    const redirectUrl = 'https://dickoadama10.github.io/aude-app/';
    const api = createApi({ url: 'https://project.supabase.co', anonKey: 'public-key', redirectUrl }, client);

    await api.request('/auth/register', {
        method: 'POST',
        body: JSON.stringify({ username: 'member', name: 'Member', phone: '+2250102030405', email: 'member@example.com', password: 'secure-password' })
    }, null);
    await api.request('/auth/resend-confirmation', {
        method: 'POST',
        body: JSON.stringify({ email: 'member@example.com' })
    }, null);
    await api.request('/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email: 'member@example.com' })
    }, null);

    assert.deepEqual(calls, [redirectUrl, redirectUrl, redirectUrl]);
});

test('registration validates username, email and password before calling Supabase Auth', async () => {
    const calls = [];
    const client = {
        auth: {
            signUp: async (options) => {
                calls.push(options);
                return { data: { session: null }, error: null };
            }
        }
    };
    const api = createApi(undefined, client);

    await assert.rejects(
        api.request('/auth/register', {
            method: 'POST',
            body: JSON.stringify({ username: 'x', email: 'bad', password: 'short', name: 'Member' })
        }, null),
        /nom d’utilisateur/
    );
    await assert.rejects(
        api.request('/auth/register', {
            method: 'POST',
            body: JSON.stringify({ username: 'valid.user', email: 'bad', password: 'secure-password-123', name: 'Member' })
        }, null),
        /e-mail/
    );
    await assert.rejects(
        api.request('/auth/register', {
            method: 'POST',
            body: JSON.stringify({ username: 'valid.user', email: 'member@example.com', password: 'short', name: 'Member' })
        }, null),
        /mot de passe/
    );
    assert.equal(calls.length, 0);
});

test('browser API reports missing Supabase configuration explicitly', async () => {
    const api = createApi({ url: '', anonKey: '' });

    await assert.rejects(
        api.request('/auth/me', {}, null),
        (error) => error.status === 503 && error.message.includes('supabase-config.js')
    );
});

test('audit retries with the same IDs do not duplicate offline actions', async () => {
    const calls = [];
    const client = {
        from: (table) => ({
            insert: async (row) => {
                calls.push({ table, row });
                const duplicate = calls.filter((call) => call.table === table).length > 1;
                return { error: duplicate ? { code: '23505', message: 'duplicate key' } : null };
            }
        })
    };
    const api = createApi(undefined, client);
    const request = {
        method: 'POST',
        body: JSON.stringify({ action: 'Mise à jour hors ligne', id: 1700000000000001, archiveId: 1700000000000002 })
    };
    const profile = { id: 7, username: 'member', role: 'membre' };

    await api.request('/audit', request, profile);
    await api.request('/audit', request, profile);

    assert.deepEqual(calls.map((call) => [call.table, call.row.id]), [
        ['audit_logs', 1700000000000001],
        ['archives', 1700000000000002],
        ['audit_logs', 1700000000000001],
        ['archives', 1700000000000002]
    ]);
});

test('superadmin role changes assign member-management access to admins and clear it on demotion', async () => {
    for (const [oldRole, newRole] of [['membre', 'admin'], ['admin', 'membre']]) {
        const storedProfile = {
            id: 2,
            username: 'member',
            name: 'Member',
            role: oldRole,
            permissions_json: { manage_finance: true },
            profile_json: {}
        };
        let updatedFields;
        const client = {
            from: () => {
                let operation = 'select';
                const query = {
                    select() { return this; },
                    eq() { return this; },
                    update(fields) { operation = 'update'; updatedFields = fields; return this; },
                    single() {
                        if (operation === 'update') Object.assign(storedProfile, updatedFields);
                        return Promise.resolve({ data: storedProfile, error: null });
                    }
                };
                return query;
            }
        };
        const api = createApi(undefined, client);
        const result = await api.request('/admin/users/2', {
            method: 'PATCH',
            body: JSON.stringify({ role: newRole })
        }, { id: 1, role: 'superadmin' });

        assert.equal(result.user.role, newRole);
        const expectedPermissions = newRole === 'admin' ? { manage_members: true } : {};
        assert.deepEqual(JSON.parse(JSON.stringify(updatedFields.permissions_json)), expectedPermissions);
    }
});

test('member managers can assign association roles without changing account roles', async () => {
    const storedProfile = {
        id: 2,
        username: 'member',
        name: 'Member',
        role: 'membre',
        bureau_role: '',
        permissions_json: {},
        profile_json: {}
    };
    const client = {
        from: () => {
            let updateFields;
            const query = {
                select() { return this; },
                eq() { return this; },
                update(fields) { updateFields = fields; return this; },
                single() {
                    if (updateFields) Object.assign(storedProfile, updateFields);
                    return Promise.resolve({ data: storedProfile, error: null });
                }
            };
            return query;
        }
    };
    const api = createApi(undefined, client);
    const result = await api.request('/admin/users/2', {
        method: 'PATCH',
        body: JSON.stringify({ bureauRole: 'vice-president' })
    }, { id: 1, role: 'admin', permissions: { manage_members: true } });

    assert.equal(result.user.bureauRole, 'vice-president');
    assert.equal(result.user.role, 'membre');
});

test('member managers cannot change system administrator roles or assign unknown association roles', async () => {
    const storedProfile = { id: 2, role: 'membre', username: 'member', name: 'Member', profile_json: {} };
    const client = {
        from: () => ({
            select() { return this; },
            eq() { return this; },
            single() { return Promise.resolve({ data: storedProfile, error: null }); }
        })
    };
    const api = createApi(undefined, client);

    await assert.rejects(
        api.request('/admin/users/2', {
            method: 'PATCH',
            body: JSON.stringify({ role: 'admin' })
        }, { id: 1, role: 'admin', permissions: { manage_members: true } }),
        /Seul le super-administrateur peut modifier le rôle administrateur/
    );
    await assert.rejects(
        api.request('/admin/users/2', {
            method: 'PATCH',
            body: JSON.stringify({ bureauRole: 'superadmin' })
        }, { id: 1, role: 'admin', permissions: { manage_members: true } }),
        /Fonction au bureau invalide/
    );
});

test('member managers cannot edit or deactivate administrator accounts', async () => {
    const adminProfile = { id: 2, role: 'admin', username: 'admin', name: 'Admin', profile_json: {} };
    let updateAttempted = false;
    const client = {
        from: () => {
            const query = {
                select() { return this; },
                eq() { return this; },
                single() { return Promise.resolve({ data: adminProfile, error: null }); },
                update() { updateAttempted = true; return this; },
                then(resolve, reject) {
                    return Promise.resolve({ data: null, error: null }).then(resolve, reject);
                }
            };
            return query;
        }
    };
    const api = createApi(undefined, client);
    const memberManager = { id: 1, role: 'admin', permissions: { manage_members: true } };

    await assert.rejects(
        api.request('/admin/users/2', {
            method: 'PATCH',
            body: JSON.stringify({ name: 'Changed' })
        }, memberManager),
        /Seul le super-administrateur peut gérer les comptes administrateurs/
    );
    await assert.rejects(
        api.request('/admin/users/2', { method: 'DELETE' }, memberManager),
        /Seul le super-administrateur peut gérer les comptes administrateurs/
    );
    assert.equal(updateAttempted, false);
});

test('superadmin cannot remove the mandatory member-management access from an administrator', async () => {
    const api = createApi();
    const permissions = {
        manage_settings: false,
        manage_members: false,
        manage_finance: false,
        manage_opportunities: false,
        view_audit: false,
        manage_data: false
    };

    await assert.rejects(
        api.request('/admin/users/2/permissions', {
            method: 'PATCH',
            body: JSON.stringify({ permissions })
        }, { id: 1, role: 'superadmin' }),
        /La gestion des membres est obligatoire/
    );
});

test('superadmin cannot promote a member to a second superadmin or change own role', async () => {
    const api = createApi();

    await assert.rejects(
        api.request('/admin/users/2', {
            method: 'PATCH',
            body: JSON.stringify({ role: 'superadmin' })
        }, { id: 1, role: 'superadmin' }),
        /Le rôle doit être administrateur ou membre/
    );
    await assert.rejects(
        api.request('/admin/users/1', {
            method: 'PATCH',
            body: JSON.stringify({ role: 'membre' })
        }, { id: 1, role: 'superadmin' }),
        /Vous ne pouvez pas modifier votre propre rôle/
    );
});

test('dashboard events and announcements are validated and saved for authorized admins', async () => {
    let storedSetting;
    const client = {
        from: () => ({
            upsert: async (row) => {
                storedSetting = row;
                return { data: row, error: null };
            }
        })
    };
    const api = createApi(undefined, client);
    const content = {
        events: [{ id: 'event-1', title: 'Assemblée générale', date: '2027-02-20', description: 'À Tiebissou' }],
        announcements: [{ id: 'announcement-1', title: 'Bienvenue', message: 'Rendez-vous bientôt.', createdAt: '2026-12-14T00:00:00.000Z' }],
        goalAmount: 500000
    };
    const result = await api.request('/admin/dashboard-content', {
        method: 'PUT',
        body: JSON.stringify(content)
    }, { id: 1, role: 'admin', permissions: { manage_settings: true } });

    assert.deepEqual(JSON.parse(JSON.stringify(result.dashboardContent)), content);
    assert.equal(storedSetting.setting_key, 'dashboard_content');
    assert.deepEqual(JSON.parse(storedSetting.setting_value), content);
});

test('dashboard content rejects invalid calendar dates and admins without settings permission', async () => {
    const api = createApi();
    const validContent = { events: [], announcements: [], goalAmount: 0 };

    await assert.rejects(
        api.request('/admin/dashboard-content', {
            method: 'PUT',
            body: JSON.stringify({
                ...validContent,
                events: [{ title: 'Date invalide', date: '2027-02-31' }]
            })
        }, { id: 1, role: 'superadmin' }),
        /date valide/
    );
    await assert.rejects(
        api.request('/admin/dashboard-content', {
            method: 'PUT',
            body: JSON.stringify(validContent)
        }, { id: 2, role: 'admin', permissions: {} }),
        (error) => error.status === 403
    );
});
