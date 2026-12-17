import { getTurso } from '$lib/server/db.js';
import { authenticateUser } from '$lib/server/auth.js';
import { json } from '@sveltejs/kit';
import { MEMORY_NAMES } from '$lib/data.js';

export async function POST({ request }) {
    try {
        const { googleToken, sessionToken } = await request.json();

        if (!googleToken && !sessionToken) {
            return json({ error: 'Unauthorized: No token provided' }, { status: 401 });
        }

        const ownerId = await authenticateUser({ sessionToken, googleToken });
        if (!ownerId) {
            return json({ error: 'Invalid token data or expired session' }, { status: 401 });
        }

        const turso = getTurso();
        const result = await turso.execute({
            sql: 'SELECT shortId, data, lastUpdated FROM builds WHERE ownerId = ? ORDER BY lastUpdated DESC',
            args: [ownerId]
        });

        const builds = result.rows.map(row => {
            let title = 'Untitled Build';
            let memorySummary = '';

            try {
                const parsed = JSON.parse(row.data);
                let buildData = null;

                if (parsed.b && parsed.b[0]) {
                    buildData = parsed.b[0];
                    if (parsed.b[0].t) title = parsed.b[0].t;
                } else if (parsed.builds && parsed.builds[0]) {
                    buildData = parsed.builds[0];
                    if (parsed.builds[0].title) title = parsed.builds[0].title;
                }

                if (parsed.gt) {
                    title = parsed.gt;
                }

                if (buildData) {
                    const mems = buildData.m || buildData.mems || [];
                    const counts = {};

                    mems.forEach(m => {
                        let name = '';
                        if (typeof m === 'number') {
                            name = MEMORY_NAMES[m];
                        } else {
                            name = m;
                        }

                        if (name && name !== '') {
                            counts[name] = (counts[name] || 0) + 1;
                        }
                    });

                    const parts = [];
                    for (const [name, count] of Object.entries(counts)) {
                        if (count >= 2) {
                            parts.push(`${name} x${count}`);
                        }
                    }
                    parts.sort((a, b) => {
                        const countA = parseInt(a.split('x')[1]);
                        const countB = parseInt(b.split('x')[1]);
                        return countB - countA;
                    });

                    if (parts.length > 0) {
                        memorySummary = parts.join(' / ');
                    } else {
                        memorySummary = 'No Sets';
                    }
                }
            } catch {
                // ignore parse error
            }

            return {
                shortId: row.shortId,
                title,
                memorySummary,
                lastUpdated: row.lastUpdated
            };
        });

        return json({ builds });
    } catch (error) {
        console.error('My Builds error:', error);
        return json({ error: 'Failed to load builds' }, { status: 500 });
    }
}
