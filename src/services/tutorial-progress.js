import {
    getDefaultStorage,
    loadBooleanPref,
    loadJson,
    saveBooleanPref,
    saveJson,
} from '../utils/storage.js';

export const CORE_LESSON_IDS = ['s6', 's9', 'shift', 'multi'];
export const TUTORIAL_HINT_DISMISSED_KEY = 'sudoku_tutorial_hint_dismissed';
export const TUTORIAL_COMPLETED_KEY = 'sudoku_tutorial_completed';

const CORE_LESSON_SET = new Set(CORE_LESSON_IDS);

export function loadTutorialHintDismissed(storage = getDefaultStorage('local')) {
    return loadBooleanPref(TUTORIAL_HINT_DISMISSED_KEY, false, storage);
}

export function saveTutorialHintDismissed(dismissed, storage = getDefaultStorage('local')) {
    saveBooleanPref(TUTORIAL_HINT_DISMISSED_KEY, Boolean(dismissed), storage);
}

export function normalizeCompletedLessons(raw) {
    if (!Array.isArray(raw)) return [];
    const seen = new Set();
    const result = [];
    for (const id of raw) {
        if (typeof id === 'string' && CORE_LESSON_SET.has(id) && !seen.has(id)) {
            seen.add(id);
            result.push(id);
        }
    }
    return result;
}

export function loadCompletedTutorialLessons(storage = getDefaultStorage('local')) {
    return normalizeCompletedLessons(loadJson(TUTORIAL_COMPLETED_KEY, [], storage));
}

export function saveCompletedTutorialLessons(ids, storage = getDefaultStorage('local')) {
    const normalized = normalizeCompletedLessons(ids);
    saveJson(TUTORIAL_COMPLETED_KEY, normalized, storage);
    return normalized;
}
