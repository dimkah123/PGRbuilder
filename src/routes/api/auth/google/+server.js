import { getTurso } from '$lib/server/db.js';
import { GOOGLE_CLIENT_ID, generateSecureToken, verifyGoogleIdToken } from '$lib/server/auth.js';
import { json } from '@sveltejs/kit';
import { env } from '$env/dynamic/private';

export async function POST({ request }) {
    try {
        const body = await request.json();
        const code = body?.code;
        if (typeof code !== 'string' || code.length === 0 || code.length > 2048) {
            return json({ error: 'Invalid authorization code' }, { status: 400 });
        }

        // Exchange code for tokens
        const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({
                code,
                client_id: GOOGLE_CLIENT_ID,
                client_secret: env.GOOGLE_CLIENT_SECRET,
                redirect_uri: 'postmessage', // Used for GIS initCodeClient
                grant_type: 'authorization_code'
            })
        });

        const tokenData = await tokenRes.json();
        if (!tokenRes.ok) {
            console.error('Token Exchange Error:', tokenData);
            return json({ error: 'Authentication failed' }, { status: 401 });
        }

        const { refresh_token, id_token } = tokenData;

        // Verify id_token including audience check
        const userInfo = await verifyGoogleIdToken(id_token);
        if (!userInfo) {
            return json({ error: 'Failed to verify ID token' }, { status: 401 });
        }

        const userId = userInfo.sub;
        const turso = getTurso();

        // Upsert user
        if (refresh_token) {
            await turso.execute({
                sql: `INSERT INTO users (id, email, name, picture, refreshToken)
                      VALUES (?, ?, ?, ?, ?)
                      ON CONFLICT (id) DO UPDATE SET email=excluded.email, name=excluded.name, picture=excluded.picture, refreshToken=excluded.refreshToken`,
                args: [userId, userInfo.email, userInfo.name, userInfo.picture, refresh_token]
            });
        } else {
            await turso.execute({
                sql: `INSERT INTO users (id, email, name, picture)
                      VALUES (?, ?, ?, ?)
                      ON CONFLICT (id) DO UPDATE SET email=excluded.email, name=excluded.name, picture=excluded.picture`,
                args: [userId, userInfo.email, userInfo.name, userInfo.picture]
            });
        }

        // Create a new cryptographically secure session
        const sessionId = generateSecureToken(32);
        const expiresAt = Date.now() + 30 * 24 * 60 * 60 * 1000; // 30 days

        await turso.execute({
            sql: 'INSERT INTO sessions (id, userId, expiresAt) VALUES (?, ?, ?)',
            args: [sessionId, userId, expiresAt]
        });

        return json({
            sessionToken: sessionId,
            userProfile: {
                id: userId,
                name: userInfo.name,
                email: userInfo.email,
                picture: userInfo.picture
            }
        });
    } catch (e) {
        console.error('Google Auth Error:', e);
        return json({ error: 'Internal server error' }, { status: 500 });
    }
}
