import { sanitizeRichText } from './sanitize.js';

const MAX_CANVAS_AREA = 14_000_000; // Stay safely under iOS/Safari 16.7M px² canvas limit

/**
 * Waits for an image inside the export document to load or fail gracefully.
 */
function waitForImage(img) {
    const src = img.getAttribute('src');
    if (!src) {
        img.style.display = 'none';
        return Promise.resolve();
    }
    if (img.complete) {
        if (img.naturalWidth === 0) img.style.display = 'none';
        return Promise.resolve();
    }
    return new Promise((resolve) => {
        const timer = setTimeout(() => {
            if (!img.complete || img.naturalWidth === 0) {
                img.style.display = 'none';
            }
            resolve();
        }, 4000);
        img.onload = () => {
            clearTimeout(timer);
            resolve();
        };
        img.onerror = () => {
            clearTimeout(timer);
            img.style.display = 'none';
            resolve();
        };
    });
}

/**
 * Renders the current .app-container to a high-DPI HTMLCanvasElement.
 */
async function renderExportCanvas() {
    const element = document.querySelector('.app-container');
    if (!element) {
        throw new Error('Build container not found');
    }

    const { default: html2canvas } = await import('html2canvas');

    const isLight = document.body.classList.contains('light-theme');
    const bgColor = isLight ? '#f4f4f4' : '#000000';

    // Pick compact desktop width for short notes, or wider canvas for long guides
    const maxNoteLen = Math.max(
        0,
        ...Array.from(element.querySelectorAll('.rich-textarea')).map((el) => (el.innerText || '').trim().length)
    );
    const pad = 24;
    const innerWidth = maxNoteLen > 200 ? 1820 : 1520;
    const exportWidth = innerWidth + pad * 2;

    // 1. Create an offscreen iframe (NO visibility:hidden — html2canvas skips hidden subtrees!)
    const iframe = document.createElement('iframe');
    Object.assign(iframe.style, {
        position: 'fixed',
        top: '0',
        left: '-10000px',
        width: `${exportWidth}px`,
        height: '1200px',
        border: 'none',
        pointerEvents: 'none',
        zIndex: '-1'
    });
    document.body.appendChild(iframe);

    try {
        const doc = iframe.contentDocument || iframe.contentWindow?.document;
        if (!doc) {
            throw new Error('Could not initialize export frame');
        }

        // 2. Write document with <base href> so all relative paths resolve identically to main page
        doc.open();
        doc.write(
            `<!DOCTYPE html><html lang="${document.documentElement.lang || 'ru'}"><head><meta charset="utf-8" /><base href="${window.location.origin}/" /></head><body></body></html>`
        );
        doc.close();

        if (isLight) {
            doc.body.classList.add('light-theme');
        }

        // 3. Copy inline <style> tags and resolved <link rel="stylesheet"> tags, waiting for load
        const stylePromises = [];
        document.querySelectorAll('style').forEach((style) => {
            const copy = doc.createElement('style');
            copy.textContent = style.textContent;
            doc.head.appendChild(copy);
        });

        document.querySelectorAll('link[rel="stylesheet"]').forEach((link) => {
            if (!link.href) return;
            const copy = doc.createElement('link');
            copy.rel = 'stylesheet';
            copy.href = link.href; // Browser-resolved absolute URL
            stylePromises.push(
                new Promise((resolve) => {
                    const timer = setTimeout(resolve, 3000);
                    copy.onload = () => {
                        clearTimeout(timer);
                        resolve();
                    };
                    copy.onerror = () => {
                        clearTimeout(timer);
                        resolve();
                    };
                })
            );
            doc.head.appendChild(copy);
        });

        // 3.1 Desktop export layout overrides (fit tightly to content without empty black void)
        const overrideStyle = doc.createElement('style');
        overrideStyle.textContent = `
            html, body {
                background-color: ${bgColor} !important;
                margin: 0 !important;
                padding: 0 !important;
                width: ${exportWidth}px !important;
                min-height: 0 !important;
                height: auto !important;
                overflow: visible !important;
                display: block !important;
            }
            .app-container {
                transform: none !important;
                zoom: 1 !important;
                margin: ${pad}px !important;
                width: ${innerWidth}px !important;
                max-width: ${innerWidth}px !important;
                min-height: 0 !important;
                height: auto !important;
                overflow: visible !important;
            }
        `;
        doc.head.appendChild(overrideStyle);

        // 4. Import clone into iframe document
        const clone = doc.importNode(element, true);

        // Hide interactive-only controls
        clone
            .querySelectorAll(
                '.img-controls, .char-change-btn, .add-build-wide-btn, .mem-remove-btn, .btn-del, .rte-toolbar, .ac-dropdown, .combobox-dropdown'
            )
            .forEach((el) => {
                el.style.display = 'none';
            });

        // Sync every <img> src to its resolved absolute URL so nothing fails to resolve
        const origImgs = element.querySelectorAll('img');
        const cloneImgs = clone.querySelectorAll('img');
        if (origImgs.length === cloneImgs.length) {
            origImgs.forEach((origImg, idx) => {
                const clImg = cloneImgs[idx];
                const resolvedSrc = origImg.currentSrc || origImg.src || '';
                const computedDisplay = window.getComputedStyle(origImg).display;
                if (!resolvedSrc || computedDisplay === 'none' || origImg.naturalWidth === 0) {
                    clImg.style.display = 'none';
                    clImg.removeAttribute('src');
                } else {
                    clImg.removeAttribute('crossorigin');
                    clImg.loading = 'eager';
                    clImg.src = resolvedSrc;
                }
            });
        }

        // Preserve portrait aspect ratio (html2canvas does not support object-fit natively)
        const originalImg = element.querySelector('.portrait-img');
        const cloneImg = clone.querySelector('.portrait-img');
        const clonePortrait = clone.querySelector('.portrait-area');
        if (clonePortrait) {
            clonePortrait.style.height = '';
            clonePortrait.style.minHeight = '';
            clonePortrait.style.display = 'flex';
            clonePortrait.style.alignItems = 'flex-end';
            clonePortrait.style.justifyContent = 'center';
        }
        if (originalImg && cloneImg) {
            cloneImg.style.width = 'auto';
            cloneImg.style.height = 'auto';
            cloneImg.style.maxWidth = '100%';
            cloneImg.style.maxHeight = '100%';
            cloneImg.style.transform = originalImg.style.transform;
        }

        // Replace inputs / textareas / rich-textareas with static styled divs
        const originalInputs = element.querySelectorAll('input, textarea, .rich-textarea');
        const cloneInputs = clone.querySelectorAll('input, textarea, .rich-textarea');

        if (originalInputs.length === cloneInputs.length) {
            originalInputs.forEach((orig, i) => {
                const cl = cloneInputs[i];
                const div = doc.createElement('div');
                div.className = orig.className;

                const computed = window.getComputedStyle(orig);

                if (orig.tagName === 'DIV' && orig.classList.contains('rich-textarea')) {
                    div.innerHTML = sanitizeRichText(orig.innerHTML);
                    div.style.whiteSpace = 'pre-wrap';
                    div.style.display = 'block';
                    div.style.minHeight = '80px';
                } else {
                    const rawVal = orig.value || '';
                    const isEmptyFrame = orig.classList.contains('frame-name-input') && !rawVal;
                    div.textContent = isEmptyFrame ? '' : (rawVal || orig.getAttribute('placeholder') || '');
                    div.style.display = 'flex';
                    div.style.alignItems = 'center';
                    div.style.textAlign = computed.textAlign;
                    div.style.justifyContent = computed.textAlign === 'center' ? 'center' : 'flex-start';
                }

                div.style.background = 'transparent';
                div.style.border = 'none';
                div.style.color = computed.color;

                cl.style.display = 'none';
                cl.parentNode?.insertBefore(div, cl);
            });
        }

        doc.body.appendChild(clone);

        // 5. Wait for stylesheets, fonts, and all images to settle
        await Promise.all(stylePromises);
        if (doc.fonts?.ready) {
            await Promise.race([doc.fonts.ready, new Promise((r) => setTimeout(r, 2000))]);
        }
        await Promise.all(Array.from(clone.querySelectorAll('img')).map(waitForImage));

        // Allow 2 animation frames for final layout pass
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

        const container = doc.body.querySelector('.app-container');
        const rectHeight = container ? Math.ceil(container.getBoundingClientRect().height) : 0;
        const scrollHeight = container ? container.scrollHeight : doc.body.scrollHeight;
        const captureHeight = Math.max(rectHeight, scrollHeight) + pad * 2;

        iframe.style.height = `${captureHeight}px`;

        // Use crisp 2x Retina scale, automatically capped if build has many rows
        const maxSafeScale = Math.sqrt(MAX_CANVAS_AREA / (exportWidth * captureHeight));
        const scale = Math.min(2, Math.max(1, maxSafeScale));

        // 6. Capture canvas (all assets in .app-container are same-origin, so avoid CORS cache mismatch)
        const canvas = await html2canvas(doc.body, {
            backgroundColor: bgColor,
            scale,
            width: exportWidth,
            height: captureHeight,
            windowWidth: exportWidth,
            windowHeight: captureHeight,
            logging: false,
            useCORS: false,
            allowTaint: false
        });

        return canvas;
    } finally {
        if (iframe.parentNode) {
            iframe.parentNode.removeChild(iframe);
        }
    }
}

export async function handleExport(charName = 'UNIT') {
    try {
        const canvas = await renderExportCanvas();
        const safeName = (charName || 'UNIT').trim().replace(/[\\/:*?"<>|]/g, '_') || 'UNIT';
        const filename = `GR_DB_${safeName}.png`;

        const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
        const link = document.createElement('a');
        link.download = filename;
        link.style.display = 'none';

        if (blob) {
            const blobUrl = URL.createObjectURL(blob);
            link.href = blobUrl;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
        } else {
            link.href = canvas.toDataURL('image/png');
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
        }
    } catch (err) {
        console.error('Export Error:', err);
        alert('Export Error: ' + (err?.message || String(err)));
    }
}
