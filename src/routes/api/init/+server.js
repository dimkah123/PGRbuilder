import { getTurso } from '$lib/server/db.js';
import { isAdminRequest } from '$lib/server/auth.js';
import { json } from '@sveltejs/kit';

export async function POST({ request }) {
    if (!isAdminRequest(request)) {
        return json({ error: 'Forbidden' }, { status: 403 });
    }

    try {
        const turso = getTurso();
        await turso.execute(`
            CREATE TABLE IF NOT EXISTS builds (
                shortId TEXT PRIMARY KEY,
                editToken TEXT NOT NULL,
                data TEXT NOT NULL,
                createdAt TEXT DEFAULT (datetime('now')),
                lastUpdated TEXT,
                ownerId TEXT
            )
        `);

        return json({ success: true, message: 'Table "builds" created or already exists.' });
    } catch (error) {
        console.error('Init error:', error);
        return json({ error: 'Initialization failed' }, { status: 500 });
    }
}
