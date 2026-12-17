import { getTurso } from '$lib/server/db.js';
import { GOOGLE_CLIENT_ID } from '$lib/server/auth.js';
import { json } from '@sveltejs/kit';
import { env } from '$env/dynamic/private';

export async function POST({ request }) {
    try {
        const body = await request.json();
        const sessionToken = body?.sessionToken;
        if (typeof sessionToken !== 'string' || sessionToken.length === 0 || sessionToken.length > 256) {
            return json({ error: 'No session token provided' }, { status: 400 });
        }

        const turso = getTurso();

        // Find session and verify expiration
        const sessionResult = await turso.execute({
            sql: 'SELECT userId, expiresAt FROM sessions WHERE id = ?',
            args: [sessionToken]
        });

        if (sessionResult.rows.length === 0) {
            return json({ error: 'Invalid session' }, { status: 401 });
        }

        const { userId, expiresAt: currentExpiresAt } = sessionResult.rows[0];
        if (Date.now() > Number(currentExpiresAt)) {
            await turso.execute({
                sql: 'DELETE FROM sessions WHERE id = ?',
                args: [sessionToken]
            }).catch(() => {});
            return json({ error: 'Session expired' }, { status: 401 });
        }

        // Find refresh token for user
        const userResult = await turso.execute({
            sql: 'SELECT refreshToken, email, name, picture FROM users WHERE id = ?',
            args: [userId]
        });

        if (userResult.rows.length === 0 || !userResult.rows[0].refreshToken) {
            return json({ error: 'No refresh token available. User must re-login.' }, { status: 401 });
        }

        const refreshToken = userResult.rows[0].refreshToken;

        // Verify refresh token is still valid with Google
        const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({
                client_id: GOOGLE_CLIENT_ID,
                client_secret: env.GOOGLE_CLIENT_SECRET,
                refresh_token: refreshToken,
                grant_type: 'refresh_token'
            })
        });

        const tokenData = await tokenRes.json();
        if (!tokenRes.ok) {
            console.error('Token Refresh Error:', tokenData);
            return json({ error: 'Session refresh failed' }, { status: 401 });
        }

        // Extend session validity
        const newExpiresAt = Date.now() + 30 * 24 * 60 * 60 * 1000; // Extend by 30 days
        await turso.execute({
            sql: 'UPDATE sessions SET expiresAt = ? WHERE id = ?',
            args: [newExpiresAt, sessionToken]
        });

        return json({
            message: 'Session refreshed',
            sessionToken,
            userProfile: {
                id: userId,
                name: userResult.rows[0].name,
                email: userResult.rows[0].email,
                picture: userResult.rows[0].picture
            }
        });
    } catch (e) {
        console.error('Refresh Token Error:', e);
        return json({ error: 'Internal server error' }, { status: 500 });
    }
}
