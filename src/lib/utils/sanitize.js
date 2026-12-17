/**
 * Strict HTML sanitizer for RichTextEditor content.
 * Allows only safe formatting tags, editor highlight classes, and safe inline CSS properties.
 * Uses DOMParser so untrusted markup is parsed inertly (scripts/event handlers never execute).
 */

const ALLOWED_TAGS = new Set([
    'div', 'p', 'span', 'br', 'b', 'strong', 'i', 'em', 'u', 's', 'strike',
    'font', 'hr', 'ul', 'ol', 'li'
]);

const DROP_WITH_CONTENT_TAGS = new Set([
    'script', 'style', 'iframe', 'object', 'embed', 'svg', 'math',
    'template', 'noscript', 'head', 'title', 'textarea', 'xmp'
]);

const ALLOWED_CLASSES = new Set([
    'rank-highlight',
    'affix-highlight',
    'char-highlight',
    'memory-highlight',
    'term-highlight',
    'separator-line'
]);

const ALLOWED_STYLE_PROPS = new Set([
    'color',
    'font-weight',
    'font-style',
    'font-size',
    'text-decoration',
    'text-align',
    'display',
    'width',
    'height',
    'background',
    'background-color',
    'margin'
]);

const DANGEROUS_CSS_PATTERN = /url\s*\(|expression\s*\(|javascript:|vbscript:|data:|@import|behavior\s*:|-moz-binding|\\/i;
const SAFE_COLOR_PATTERN = /^(#[0-9a-f]{3,8}|rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\)|rgba\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*(0|1|0?\.\d+)\s*\)|[a-z]{3,20})$/i;
const SAFE_ALIGN_VALUES = new Set(['left', 'center', 'right', 'justify']);

export function escapeHtml(str) {
    if (typeof str !== 'string') return '';
    return str
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

export function escapeHtmlText(str) {
    if (typeof str !== 'string') return '';
    return str
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
}

function sanitizeStyle(styleText) {
    if (!styleText || typeof styleText !== 'string') return '';
    const safeDecls = [];

    for (const part of styleText.split(';')) {
        const colonIdx = part.indexOf(':');
        if (colonIdx === -1) continue;
        const prop = part.slice(0, colonIdx).trim().toLowerCase();
        const val = part.slice(colonIdx + 1).trim();
        if (!prop || !val) continue;
        if (!ALLOWED_STYLE_PROPS.has(prop)) continue;
        if (DANGEROUS_CSS_PATTERN.test(val)) continue;
        if (/[<>]/.test(val)) continue;
        safeDecls.push(`${prop}: ${val}`);
    }

    return safeDecls.join('; ');
}

function sanitizeNode(node, outDoc) {
    if (node.nodeType === 3) {
        return outDoc.createTextNode(node.textContent || '');
    }

    if (node.nodeType !== 1) {
        return null;
    }

    const tag = node.tagName.toLowerCase();

    if (DROP_WITH_CONTENT_TAGS.has(tag)) {
        return null;
    }

    if (!ALLOWED_TAGS.has(tag)) {
        const frag = outDoc.createDocumentFragment();
        for (const child of node.childNodes) {
            const cleanChild = sanitizeNode(child, outDoc);
            if (cleanChild) frag.appendChild(cleanChild);
        }
        return frag;
    }

    const cleanEl = outDoc.createElement(tag);

    // Filter classes against strict allowlist
    const rawClass = node.getAttribute('class');
    if (rawClass) {
        const safeClasses = rawClass
            .split(/\s+/)
            .filter((c) => ALLOWED_CLASSES.has(c));
        if (safeClasses.length > 0) {
            cleanEl.setAttribute('class', safeClasses.join(' '));
        }
    }

    // Filter inline styles property-by-property
    const rawStyle = node.getAttribute('style');
    if (rawStyle) {
        const safeStyle = sanitizeStyle(rawStyle);
        if (safeStyle) {
            cleanEl.setAttribute('style', safeStyle);
        }
    }

    // Allow contenteditable="false" only on separator lines
    if (cleanEl.classList.contains('separator-line') && node.getAttribute('contenteditable') === 'false') {
        cleanEl.setAttribute('contenteditable', 'false');
    }

    // Legacy execCommand <font color/size> support
    if (tag === 'font') {
        const color = (node.getAttribute('color') || '').trim();
        if (color && SAFE_COLOR_PATTERN.test(color)) {
            cleanEl.setAttribute('color', color);
        }
        const size = (node.getAttribute('size') || '').trim();
        if (/^[1-7]$/.test(size)) {
            cleanEl.setAttribute('size', size);
        }
    }

    // Legacy execCommand align attribute on div/p
    if (tag === 'div' || tag === 'p') {
        const align = (node.getAttribute('align') || '').trim().toLowerCase();
        if (SAFE_ALIGN_VALUES.has(align)) {
            cleanEl.setAttribute('align', align);
        }
    }

    for (const child of node.childNodes) {
        const cleanChild = sanitizeNode(child, outDoc);
        if (cleanChild) cleanEl.appendChild(cleanChild);
    }

    return cleanEl;
}

/**
 * Sanitizes rich-text HTML string for safe insertion into contenteditable / DOM.
 * @param {string} html
 * @returns {string}
 */
export function sanitizeRichText(html) {
    if (!html || typeof html !== 'string') return '';
    if (typeof DOMParser === 'undefined' || typeof document === 'undefined') {
        // SSR fallback: strip tags conservatively
        return escapeHtml(html);
    }

    const parser = new DOMParser();
    const parsed = parser.parseFromString(html, 'text/html');
    const container = document.createElement('div');

    for (const child of parsed.body.childNodes) {
        const clean = sanitizeNode(child, document);
        if (clean) container.appendChild(clean);
    }

    return container.innerHTML;
}
