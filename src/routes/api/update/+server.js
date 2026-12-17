import { getTurso } from '$lib/server/db.js';
import { authenticateUser, isValidShortId, validateBuildData } from '$lib/server/auth.js';
import { json } from '@sveltejs/kit';

export async function POST({ request }) {
    try {
        const { shortId, editToken, data, googleToken, sessionToken } = await request.json();

        if (!isValidShortId(shortId)) {
            return json({ error: 'Invalid build ID' }, { status: 400 });
        }

        const validation = validateBuildData(data);
        if (!validation.valid) {
            return json({ error: validation.error }, { status: validation.status });
        }

        const ownerId = await authenticateUser({ sessionToken, googleToken });
        const hasEditToken = typeof editToken === 'string' && editToken.length > 0 && editToken.length <= 256;

        if (!ownerId && !hasEditToken) {
            return json({ error: 'Доступ запрещен: вы не владелец этой сборки' }, { status: 403 });
        }

        const turso = getTurso();
        let result;

        if (ownerId && hasEditToken) {
            result = await turso.execute({
                sql: "UPDATE builds SET data = ?, lastUpdated = datetime('now') WHERE shortId = ? AND (editToken = ? OR ownerId = ?)",
                args: [data, shortId, editToken, ownerId]
            });
        } else if (ownerId) {
            result = await turso.execute({
                sql: "UPDATE builds SET data = ?, lastUpdated = datetime('now') WHERE shortId = ? AND ownerId = ?",
                args: [data, shortId, ownerId]
            });
        } else {
            result = await turso.execute({
                sql: "UPDATE builds SET data = ?, lastUpdated = datetime('now') WHERE shortId = ? AND editToken = ?",
                args: [data, shortId, editToken]
            });
        }

        if (result.rowsAffected === 0) {
            return json({ error: 'Доступ запрещен: вы не владелец этой сборки' }, { status: 403 });
        }

        return json({ success: true, message: 'Сборка обновлена' });
    } catch (error) {
        console.error('Update error:', error);
        return json({ error: 'Failed to update build' }, { status: 500 });
    }
}
