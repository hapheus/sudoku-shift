import { getDefaultStorage, loadJson, saveJson } from '../utils/storage.js';
import { createDefaultStampsState, parseStampsState } from '../domain/stamps.js';

export const STAMPS_STORAGE_KEY = 'sudoku_stamps_v1';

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
