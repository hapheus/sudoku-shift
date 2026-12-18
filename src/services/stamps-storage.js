import { getDefaultStorage, loadJson, removeStorageItem, saveJson } from '../utils/storage.js';
import { createDefaultStampsState, parseStampsState } from '../domain/stamps.js';

export const STAMPS_STORAGE_KEY = 'sudoku_stamps_v1';
export const STAMP_METRICS_PREFIX = 'sudoku_stamp_metrics:';
export const MAX_SAVED_STAMP_METRICS = 128;

export function loadStampsState(storage = getDefaultStorage('local')) {
    const raw = loadJson(STAMPS_STORAGE_KEY, null, storage);
    if (!raw) return createDefaultStampsState();
    return parseStampsState(raw);
}

export function saveStampsState(state, storage = getDefaultStorage('local')) {
    const normalized = parseStampsState(state);
    saveJson(STAMPS_STORAGE_KEY, normalized, storage);
    return normalized;
}

export function pruneStampMetrics(protectedScope, storage = getDefaultStorage('local')) {
    if (!storage) return;
    try {
        const keys = Array.from({ length: storage.length }, (_, index) => storage.key(index))
            .filter((key) => key?.startsWith(STAMP_METRICS_PREFIX));
        const excess = keys.length - MAX_SAVED_STAMP_METRICS;
        if (excess <= 0) return;
        const protectedKey = `${STAMP_METRICS_PREFIX}${protectedScope}`;
        const candidates = keys.filter((key) => key !== protectedKey).map((key) => {
            const metrics = loadJson(key, null, storage);
            return { key, lastUpdatedAt: metrics?.lastUpdatedAt || metrics?.lastPlayedAt || 0 };
        });
        candidates.sort((a, b) => a.lastUpdatedAt - b.lastUpdatedAt);
        for (const { key } of candidates.slice(0, excess)) removeStorageItem(key, storage);
    } catch {
        // Storage can be restricted or unavailable; keep the in-memory metrics usable.
    }
}
