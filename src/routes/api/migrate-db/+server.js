import { getTurso } from '$lib/server/db.js';
import { isAdminRequest } from '$lib/server/auth.js';
import { json } from '@sveltejs/kit';

export async function POST({ request }) {
    if (!isAdminRequest(request)) {
        return json({ error: 'Forbidden' }, { status: 403 });
    }

    try {
        const turso = getTurso();

        let message1 = '';
        try {
            await turso.execute('ALTER TABLE builds ADD COLUMN ownerId TEXT');
            message1 = 'Successfully added ownerId column.';
        } catch (e) {
            if (e.message && e.message.includes('duplicate column')) {
                message1 = 'Column ownerId already exists.';
            } else if (e.message && e.message.includes('no such table')) {
                console.log('builds table missing');
            } else {
                throw e;
            }
        }

        await turso.execute(`
            CREATE TABLE IF NOT EXISTS users (
                id TEXT PRIMARY KEY,
                email TEXT,
                name TEXT,
                picture TEXT,
                refreshToken TEXT
            )
        `);

        await turso.execute(`
            CREATE TABLE IF NOT EXISTS sessions (
                id TEXT PRIMARY KEY,
                userId TEXT,
                expiresAt INTEGER
            )
        `);

        await turso.execute(`
            CREATE INDEX IF NOT EXISTS idx_builds_owner ON builds (ownerId, lastUpdated DESC)
        `);

        return json({
            message: 'Migration completed.',
            details: {
                builds: message1,
                users: 'Created/verified users table',
                sessions: 'Created/verified sessions table',
                indexes: 'Created/verified idx_builds_owner'
            }
        });
    } catch (error) {
        console.error('Migration error:', error);
        return json({ error: 'Migration failed' }, { status: 500 });
    }
}
