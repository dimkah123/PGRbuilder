import { getTurso } from '$lib/server/db.js';
import { isValidShortId } from '$lib/server/auth.js';
import { json } from '@sveltejs/kit';

export async function GET({ url }) {
    const id = url.searchParams.get('id');
    if (!isValidShortId(id)) {
        return json({ error: 'Invalid or missing id parameter' }, { status: 400 });
    }

    try {
        const turso = getTurso();
        const result = await turso.execute({
            sql: 'SELECT data, ownerId FROM builds WHERE shortId = ?',
            args: [id]
        });

        if (result.rows.length === 0) {
            return json({ error: 'Сборка не найдена' }, { status: 404 });
        }

        return json(
            {
                data: result.rows[0].data,
                ownerId: result.rows[0].ownerId
            },
            {
                headers: {
                    'Cache-Control': 'no-store'
                }
            }
        );
    } catch (error) {
        console.error('Load error:', error);
        return json({ error: 'Failed to load build' }, { status: 500 });
    }
}
