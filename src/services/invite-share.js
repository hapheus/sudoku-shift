export const DEFAULT_CANONICAL_ORIGIN = 'https://sudoku.fraha.dev';

function trimTrailingSlashes(raw) {
    let end = raw.length;
    while (end > 0 && raw.charCodeAt(end - 1) === 47) {
        end -= 1;
    }
    return raw.slice(0, end);
}

function isLocalhostOrigin(raw) {
    try {
        const host = new URL(raw).hostname.toLowerCase();
        return host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]';
    } catch {
        return false;
    }
}

function resolveShareOrigin(explicitOrigin) {
    if (typeof explicitOrigin === 'string' && explicitOrigin.trim()) {
        const trimmed = trimTrailingSlashes(explicitOrigin.trim());
        if (!isLocalhostOrigin(trimmed)) {
            return trimmed;
        }
    }
    if (typeof window !== 'undefined') {
        const envOrigin = window.__APP_CONFIG__?.publicAppUrl || window.__SUDOKU_ENV__?.PUBLIC_APP_URL;
        if (typeof envOrigin === 'string' && envOrigin.trim()) {
            const trimmed = trimTrailingSlashes(envOrigin.trim());
            if (!isLocalhostOrigin(trimmed)) {
                return trimmed;
            }
        }
    }
    return DEFAULT_CANONICAL_ORIGIN;
}

export function buildInviteUrl(gameId, { origin = null } = {}) {
    if (!gameId) return '';
    const base = resolveShareOrigin(origin);
    return `${base}/games/${encodeURIComponent(gameId)}`;
}

export function buildInviteSharePayload(gameId, { playerName = null, origin = null, messages = {} } = {}) {
    const url = buildInviteUrl(gameId, { origin });
    const title = messages.inviteShareTitle || 'Sudoku Shift';
    const textTemplate = playerName
        ? (messages.inviteShareTextWithName || 'Join {name} for a live co-op Sudoku Shift puzzle!')
        : (messages.inviteShareText || 'Join me for a live co-op Sudoku Shift puzzle!');
    const text = playerName ? textTemplate.replace('{name}', playerName) : textTemplate;
    return { title, text, url };
}

export function canUseNativeShare() {
    return typeof navigator !== 'undefined' && typeof navigator.share === 'function';
}

export async function copyInviteLink(url) {
    if (!url) return false;
    try {
        if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
            await navigator.clipboard.writeText(url);
            return true;
        }
    } catch {
        // Fall through to execCommand fallback
    }
    if (typeof document === 'undefined') return false;
    try {
        const textarea = document.createElement('textarea');
        textarea.value = url;
        textarea.setAttribute('readonly', '');
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        const ok = document.execCommand('copy');
        textarea.remove();
        return Boolean(ok);
    } catch {
        return false;
    }
}

export async function shareInviteLink({ title, text, url }) {
    if (canUseNativeShare()) {
        try {
            await navigator.share({ title, text, url });
            return { shared: true, method: 'native' };
        } catch (err) {
            if (err?.name === 'AbortError') {
                return { shared: false, cancelled: true, method: 'native' };
            }
        }
    }
    const copied = await copyInviteLink(url);
    return { shared: copied, method: 'clipboard' };
}
