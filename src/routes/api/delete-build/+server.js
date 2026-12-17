import { getTurso } from '$lib/server/db.js';
import { authenticateUser, isValidShortId } from '$lib/server/auth.js';
import { json } from '@sveltejs/kit';

export async function POST({ request }) {
    try {
        const { shortId, googleToken, sessionToken } = await request.json();

        if (!isValidShortId(shortId) || (!googleToken && !sessionToken)) {
            return json({ error: 'Missing required fields' }, { status: 400 });
        }

        const ownerId = await authenticateUser({ sessionToken, googleToken });
        if (!ownerId) {
            return json({ error: 'Invalid token data or expired session' }, { status: 401 });
        }

        const turso = getTurso();
        const result = await turso.execute({
            sql: 'DELETE FROM builds WHERE shortId = ? AND ownerId = ?',
            args: [shortId, ownerId]
        });

        if (result.rowsAffected === 0) {
            return json({ error: 'Build not found or you do not have permission to delete it.' }, { status: 404 });
        }

        return json({ success: true, message: 'Build deleted successfully' });
    } catch (error) {
        console.error('Delete error:', error);
        return json({ error: 'Failed to delete build' }, { status: 500 });
    }
}
