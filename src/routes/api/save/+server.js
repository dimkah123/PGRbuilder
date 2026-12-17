import { getTurso } from '$lib/server/db.js';
import {
    authenticateUser,
    generateSecureToken,
    generateShortId,
    validateBuildData
} from '$lib/server/auth.js';
import { json } from '@sveltejs/kit';

export async function POST({ request }) {
    try {
        const body = await request.json();
        const validation = validateBuildData(body?.data);
        if (!validation.valid) {
            return json({ error: validation.error }, { status: validation.status });
        }

        const turso = getTurso();
        const shortId = generateShortId(8);
        const editToken = generateSecureToken(32);
        const ownerId = await authenticateUser({
            sessionToken: body.sessionToken,
            googleToken: body.googleToken
        });

        await turso.execute({
            sql: 'INSERT INTO builds (shortId, editToken, data, ownerId) VALUES (?, ?, ?, ?)',
            args: [shortId, editToken, body.data, ownerId]
        });

        return json({ shortId, editToken });
    } catch (error) {
        console.error('Save error:', error);
        return json({ error: 'Failed to save build' }, { status: 500 });
    }
}
