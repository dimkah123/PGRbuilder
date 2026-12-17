import crypto from 'node:crypto';
import { env } from '$env/dynamic/private';
import { validateSession } from '$lib/server/session.js';

export const GOOGLE_CLIENT_ID = '64823134414-44hmn7s4ro6bhdu9ub82a5gi092pq0nj.apps.googleusercontent.com';
export const MAX_BUILD_DATA_BYTES = 200 * 1024; // 200 KB

const SHORT_ID_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const SHORT_ID_PATTERN = /^[A-Za-z0-9_-]{1,32}$/;

/**
 * Generates a cryptographically secure random hex token.
 */
export function generateSecureToken(bytes = 32) {
    return crypto.randomBytes(bytes).toString('hex');
}

/**
 * Generates a cryptographically secure short ID.
 */
export function generateShortId(length = 8) {
    let result = '';
    for (let i = 0; i < length; i++) {
        result += SHORT_ID_CHARS.charAt(crypto.randomInt(SHORT_ID_CHARS.length));
    }
    return result;
}

/**
 * Validates build shortId format.
 */
export function isValidShortId(id) {
    return typeof id === 'string' && SHORT_ID_PATTERN.test(id);
}

/**
 * Validates serialized build payload (type, size limit, and JSON structure).
 */
export function validateBuildData(data) {
    if (typeof data !== 'string' || data.length === 0) {
        return { valid: false, status: 400, error: 'Missing or invalid build data' };
    }

    if (Buffer.byteLength(data, 'utf8') > MAX_BUILD_DATA_BYTES) {
        return { valid: false, status: 413, error: 'Build data exceeds maximum allowed size' };
    }

    try {
        const parsed = JSON.parse(data);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
            return { valid: false, status: 400, error: 'Invalid build JSON structure' };
        }
    } catch {
        return { valid: false, status: 400, error: 'Malformed build JSON' };
    }

    return { valid: true };
}

/**
 * Verifies a Google ID token via Google's tokeninfo endpoint and checks audience & expiry.
 * @param {string} idToken
 * @returns {Promise<object|null>}
 */
export async function verifyGoogleIdToken(idToken) {
    if (typeof idToken !== 'string' || idToken.length === 0 || idToken.length > 4096) {
        return null;
    }

    try {
        const res = await fetch(
            `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`
        );
        if (!res.ok) return null;

        const data = await res.json();
        if (data.aud !== GOOGLE_CLIENT_ID) {
            console.warn('Google ID token audience mismatch');
            return null;
        }
        if (!data.sub || typeof data.sub !== 'string') {
            return null;
        }
        if (data.exp && Number(data.exp) * 1000 <= Date.now()) {
            return null;
        }
        return data;
    } catch (e) {
        console.error('Google token verification failed:', e);
        return null;
    }
}

/**
 * Resolves the authenticated user's ID from either a session token or a Google ID token.
 * @param {{ sessionToken?: string, googleToken?: string }} tokens
 * @returns {Promise<string|null>}
 */
export async function authenticateUser({ sessionToken, googleToken } = {}) {
    if (typeof sessionToken === 'string' && sessionToken.length > 0) {
        return await validateSession(sessionToken);
    }
    if (typeof googleToken === 'string' && googleToken.length > 0) {
        const tokenData = await verifyGoogleIdToken(googleToken);
        return tokenData?.sub || null;
    }
    return null;
}

/**
 * Checks whether an incoming request carries the configured ADMIN_SECRET.
 * Fails closed whenever ADMIN_SECRET is not set.
 */
export function isAdminRequest(request) {
    const secret = env.ADMIN_SECRET;
    if (!secret || secret.length < 16) return false;

    const authHeader = request.headers.get('authorization') || '';
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
    const candidate = bearer || request.headers.get('x-admin-secret') || '';
    if (!candidate) return false;

    const a = Buffer.from(secret, 'utf8');
    const b = Buffer.from(candidate, 'utf8');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
}
