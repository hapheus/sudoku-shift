/**
 * Pure domain catalog, state normalization, and evaluation rules for Sudoku Shift Stamps ("Stempel").
 */

export const HERO_STAMP_ID = 'first_impression';

export const STAMP_CATEGORIES = [
    'milestones',
    'shifts',
    'precision',
    'coop',
    'watch',
    'streaks',
    'calendar',
    'secrets',
];

const CORE_DIFFICULTIES = ['easy', 'medium', 'hard', 'expert'];
const MEDIUM_OR_HIGHER = new Set(['medium', 'hard', 'expert']);
const HARD_OR_HIGHER = new Set(['hard', 'expert']);
const ALL_SHIFT_DIRECTIONS = ['up', 'down', 'left', 'right'];
const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const STREAK_MILESTONES = [
    [3, 'streak_3'],
    [7, 'streak_7'],
    [14, 'streak_14'],
    [30, 'streak_30'],
    [100, 'streak_100'],
];
const SEASON_BY_MONTH = {
    1: 'season_winter',
    2: 'season_winter',
    3: 'season_spring',
    4: 'season_spring',
    5: 'season_spring',
    6: 'season_summer',
    7: 'season_summer',
    8: 'season_summer',
    9: 'season_autumn',
    10: 'season_autumn',
    11: 'season_autumn',
    12: 'season_winter',
};

export const STAMP_CATALOG = [
    // Milestones (visible)
    { id: 'first_impression', category: 'milestones', visibility: 'visible', hasHint: false, hero: true, inkTone: 'cobalt', shape: 'round', icon: 'stamp' },
    { id: 'graduated', category: 'milestones', visibility: 'visible', hasHint: false, hero: false, inkTone: 'emerald', shape: 'square', icon: 'book' },
    { id: 'two_worlds', category: 'milestones', visibility: 'visible', hasHint: false, hero: false, inkTone: 'cobalt', shape: 'oval', icon: 'grid' },
    { id: 'full_spectrum', category: 'milestones', visibility: 'visible', hasHint: false, hero: false, inkTone: 'plum', shape: 'diamond', icon: 'layers' },
    { id: 'compact_master', category: 'milestones', visibility: 'visible', hasHint: false, hero: false, inkTone: 'amber', shape: 'square', icon: 'spark' },
    { id: 'masterpiece', category: 'milestones', visibility: 'visible', hasHint: false, hero: false, inkTone: 'crimson', shape: 'round', icon: 'crown' },
    { id: 'regular', category: 'milestones', visibility: 'visible', hasHint: false, hero: false, inkTone: 'emerald', shape: 'oval', icon: 'ten' },
    { id: 'collector', category: 'milestones', visibility: 'visible', hasHint: false, hero: false, inkTone: 'amber', shape: 'round', icon: 'star' },

    // Shift-Kunst (visible)
    { id: 'new_perspective', category: 'shifts', visibility: 'visible', hasHint: false, hero: false, inkTone: 'cobalt', shape: 'diamond', icon: 'arrows' },
    { id: 'full_motion', category: 'shifts', visibility: 'visible', hasHint: false, hero: false, inkTone: 'plum', shape: 'round', icon: 'compass' },
    { id: 'grand_rearrangement', category: 'shifts', visibility: 'visible', hasHint: false, hero: false, inkTone: 'amber', shape: 'square', icon: 'shuffle' },

    // Precision & Pace (visible)
    { id: 'all_on_your_own', category: 'precision', visibility: 'visible', hasHint: false, hero: false, inkTone: 'emerald', shape: 'round', icon: 'shield' },
    { id: 'clean_ink', category: 'precision', visibility: 'visible', hasHint: false, hero: false, inkTone: 'cobalt', shape: 'oval', icon: 'droplet' },
    { id: 'pure_memory', category: 'precision', visibility: 'visible', hasHint: false, hero: false, inkTone: 'plum', shape: 'diamond', icon: 'eye' },
    { id: 'quick_spark', category: 'precision', visibility: 'visible', hasHint: false, hero: false, inkTone: 'amber', shape: 'round', icon: 'bolt' },
    { id: 'in_the_flow', category: 'precision', visibility: 'visible', hasHint: false, hero: false, inkTone: 'crimson', shape: 'oval', icon: 'timer' },

    // Co-op (visible)
    { id: 'better_together', category: 'coop', visibility: 'visible', hasHint: false, hero: false, inkTone: 'cobalt', shape: 'round', icon: 'duo' },
    { id: 'in_sync', category: 'coop', visibility: 'visible', hasHint: false, hero: false, inkTone: 'emerald', shape: 'diamond', icon: 'balance' },

    // Watch Live (visible)
    { id: 'from_the_sidelines', category: 'watch', visibility: 'visible', hasHint: false, hero: false, inkTone: 'plum', shape: 'oval', icon: 'cheer' },

    // Secrets & Curiosities (hidden)
    { id: 'witching_hour', category: 'secrets', visibility: 'hidden', hasHint: true, hero: false, inkTone: 'plum', shape: 'round', icon: 'ghost' },
    { id: 'old_school', category: 'secrets', visibility: 'hidden', hasHint: true, hero: false, inkTone: 'emerald', shape: 'square', icon: 'gamepad' },
    { id: 'great_minds', category: 'secrets', visibility: 'hidden', hasHint: true, hero: false, inkTone: 'amber', shape: 'round', icon: 'fistbump' },
    { id: 'shift_showdown', category: 'secrets', visibility: 'hidden', hasHint: true, hero: false, inkTone: 'crimson', shape: 'square', icon: 'swords' },
    { id: 'three_in_a_row', category: 'secrets', visibility: 'hidden', hasHint: true, hero: false, inkTone: 'crimson', shape: 'diamond', icon: 'tictactoe' },
    { id: 'one_more_round', category: 'secrets', visibility: 'hidden', hasHint: true, hero: false, inkTone: 'cobalt', shape: 'oval', icon: 'rematch' },
    { id: 'unmoved', category: 'secrets', visibility: 'hidden', hasHint: true, hero: false, inkTone: 'slate', shape: 'square', icon: 'anchor' },
    { id: 'no_safety_net', category: 'secrets', visibility: 'hidden', hasHint: true, hero: false, inkTone: 'crimson', shape: 'round', icon: 'target' },
    { id: 'morning_coffee', category: 'secrets', visibility: 'hidden', hasHint: false, hero: false, inkTone: 'amber', shape: 'oval', icon: 'cup' },
    { id: 'whispered_hint', category: 'secrets', visibility: 'hidden', hasHint: false, hero: false, inkTone: 'plum', shape: 'round', icon: 'whisper' },
    { id: 'crooked_stamp', category: 'secrets', visibility: 'hidden', hasHint: false, hero: false, inkTone: 'cobalt', shape: 'square', icon: 'tilted' },

    // Secret Streaks (hidden)
    { id: 'streak_3', category: 'streaks', visibility: 'hidden', hasHint: false, hero: false, inkTone: 'amber', shape: 'round', icon: 'flame' },
    { id: 'streak_7', category: 'streaks', visibility: 'hidden', hasHint: false, hero: false, inkTone: 'emerald', shape: 'oval', icon: 'week' },
    { id: 'streak_14', category: 'streaks', visibility: 'hidden', hasHint: false, hero: false, inkTone: 'cobalt', shape: 'diamond', icon: 'orbit' },
    { id: 'streak_30', category: 'streaks', visibility: 'hidden', hasHint: false, hero: false, inkTone: 'plum', shape: 'round', icon: 'moon' },
    { id: 'streak_100', category: 'streaks', visibility: 'hidden', hasHint: false, hero: false, inkTone: 'crimson', shape: 'square', icon: 'infinity' },

    // Seasons (hidden)
    { id: 'season_spring', category: 'calendar', visibility: 'hidden', hasHint: false, hero: false, inkTone: 'emerald', shape: 'round', icon: 'sprout' },
    { id: 'season_summer', category: 'calendar', visibility: 'hidden', hasHint: false, hero: false, inkTone: 'amber', shape: 'round', icon: 'sun' },
    { id: 'season_autumn', category: 'calendar', visibility: 'hidden', hasHint: false, hero: false, inkTone: 'crimson', shape: 'diamond', icon: 'leaf' },
    { id: 'season_winter', category: 'calendar', visibility: 'hidden', hasHint: false, hero: false, inkTone: 'cobalt', shape: 'square', icon: 'snowflake' },

    // Monthly Stamps (hidden)
    { id: 'month_01', category: 'calendar', visibility: 'hidden', hasHint: false, hero: false, inkTone: 'cobalt', shape: 'oval', icon: 'icicle' },
    { id: 'month_02', category: 'calendar', visibility: 'hidden', hasHint: false, hero: false, inkTone: 'crimson', shape: 'round', icon: 'heart' },
    { id: 'month_03', category: 'calendar', visibility: 'hidden', hasHint: false, hero: false, inkTone: 'emerald', shape: 'oval', icon: 'wind' },
    { id: 'month_04', category: 'calendar', visibility: 'hidden', hasHint: false, hero: false, inkTone: 'cobalt', shape: 'round', icon: 'rain' },
    { id: 'month_05', category: 'calendar', visibility: 'hidden', hasHint: false, hero: false, inkTone: 'emerald', shape: 'round', icon: 'flower' },
    { id: 'month_06', category: 'calendar', visibility: 'hidden', hasHint: false, hero: false, inkTone: 'amber', shape: 'oval', icon: 'sunshine' },
    { id: 'month_07', category: 'calendar', visibility: 'hidden', hasHint: false, hero: false, inkTone: 'cobalt', shape: 'square', icon: 'wave' },
    { id: 'month_08', category: 'calendar', visibility: 'hidden', hasHint: false, hero: false, inkTone: 'amber', shape: 'diamond', icon: 'wheat' },
    { id: 'month_09', category: 'calendar', visibility: 'hidden', hasHint: false, hero: false, inkTone: 'amber', shape: 'round', icon: 'acorn' },
    { id: 'month_10', category: 'calendar', visibility: 'hidden', hasHint: false, hero: false, inkTone: 'crimson', shape: 'square', icon: 'lantern' },
    { id: 'month_11', category: 'calendar', visibility: 'hidden', hasHint: false, hero: false, inkTone: 'plum', shape: 'oval', icon: 'candle' },
    { id: 'month_12', category: 'calendar', visibility: 'hidden', hasHint: false, hero: false, inkTone: 'emerald', shape: 'diamond', icon: 'pine' },
];

export const STAMP_BY_ID = Object.fromEntries(STAMP_CATALOG.map((def) => [def.id, def]));

export function createDefaultStampsState() {
    return {
        version: 1,
        tabUnlocked: false,
        unlocked: {},
        stats: {
            totalSolved: 0,
            solvedVariants: [],
            solvedDifficulties: [],
            solvedDates: [],
            coopSolved: 0,
            tutorialCompleted: false,
            konamiTriggered: false,
            fistBumpTriggered: false,
            ticTacToeTriggered: false,
            ticTacToeWon: false,
            watchInteracted: false,
            watchHintSolved: false,
            crookedStampFound: false,
        },
    };
}

function normalizeStringList(raw, allowedSet) {
    if (!Array.isArray(raw)) return [];
    const seen = new Set();
    const out = [];
    for (const item of raw) {
        if (typeof item === 'string' && (!allowedSet || allowedSet.has(item)) && !seen.has(item)) {
            seen.add(item);
            out.push(item);
        }
    }
    return out;
}

function normalizeDateKeyList(raw) {
    if (!Array.isArray(raw)) return [];
    const seen = new Set();
    const out = [];
    for (const item of raw) {
        if (typeof item === 'string' && DATE_KEY_PATTERN.test(item) && !seen.has(item)) {
            seen.add(item);
            out.push(item);
        }
    }
    return out.sort();
}

export function formatLocalDateKey(date = new Date()) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

function dateKeyToUtcDayIndex(dateKey) {
    if (typeof dateKey !== 'string' || !DATE_KEY_PATTERN.test(dateKey)) return null;
    const [y, m, d] = dateKey.split('-').map(Number);
    return Math.floor(Date.UTC(y, m - 1, d) / 86_400_000);
}

export function computeLongestStreak(dateKeys) {
    const indices = normalizeDateKeyList(dateKeys)
        .map(dateKeyToUtcDayIndex)
        .filter((idx) => idx !== null);
    if (indices.length === 0) return 0;

    let longest = 1;
    let current = 1;
    for (let i = 1; i < indices.length; i += 1) {
        current = indices[i] === indices[i - 1] + 1 ? current + 1 : 1;
        if (current > longest) longest = current;
    }
    return longest;
}

export function parseStampsState(raw) {
    const base = createDefaultStampsState();
    if (!raw || typeof raw !== 'object') return base;

    const unlocked = {};
    if (raw.unlocked && typeof raw.unlocked === 'object') {
        for (const [id, entry] of Object.entries(raw.unlocked)) {
            if (!STAMP_BY_ID[id] || !entry || typeof entry !== 'object') continue;
            const unlockedAt = typeof entry.unlockedAt === 'string' && entry.unlockedAt.length > 0
                ? entry.unlockedAt
                : new Date(0).toISOString();
            unlocked[id] = {
                id,
                unlockedAt,
                celebrationSeen: Boolean(entry.celebrationSeen),
            };
        }
    }

    const rawStats = raw.stats && typeof raw.stats === 'object' ? raw.stats : {};
    const totalSolved = Number.isInteger(rawStats.totalSolved) && rawStats.totalSolved >= 0
        ? rawStats.totalSolved
        : 0;
    const coopSolved = Number.isInteger(rawStats.coopSolved) && rawStats.coopSolved >= 0
        ? rawStats.coopSolved
        : 0;
    const heroSeen = Boolean(unlocked[HERO_STAMP_ID]?.celebrationSeen);

    return {
        version: 1,
        tabUnlocked: Boolean(raw.tabUnlocked) || heroSeen,
        unlocked,
        stats: {
            totalSolved,
            solvedVariants: normalizeStringList(rawStats.solvedVariants, new Set(['2x3', '3x3'])),
            solvedDifficulties: normalizeStringList(rawStats.solvedDifficulties, new Set(CORE_DIFFICULTIES)),
            solvedDates: normalizeDateKeyList(rawStats.solvedDates),
            coopSolved,
            tutorialCompleted: Boolean(rawStats.tutorialCompleted),
            konamiTriggered: Boolean(rawStats.konamiTriggered),
            fistBumpTriggered: Boolean(rawStats.fistBumpTriggered),
            ticTacToeTriggered: Boolean(rawStats.ticTacToeTriggered),
            ticTacToeWon: Boolean(rawStats.ticTacToeWon),
            watchInteracted: Boolean(rawStats.watchInteracted),
            watchHintSolved: Boolean(rawStats.watchHintSolved),
            crookedStampFound: Boolean(rawStats.crookedStampFound),
        },
    };
}

function addUnique(list, value) {
    return list.includes(value) ? list : [...list, value];
}

function unlockStamps(state, idsToUnlock, nowIso) {
    const newlyUnlocked = [];
    let nextUnlocked = state.unlocked;

    for (const id of idsToUnlock) {
        if (!STAMP_BY_ID[id] || nextUnlocked[id]) continue;
        if (nextUnlocked === state.unlocked) {
            nextUnlocked = { ...state.unlocked };
        }
        nextUnlocked[id] = {
            id,
            unlockedAt: nowIso,
            celebrationSeen: false,
        };
        newlyUnlocked.push(id);
    }

    if (newlyUnlocked.length === 0) {
        return { nextState: state, newlyUnlocked };
    }

    return {
        nextState: { ...state, unlocked: nextUnlocked },
        newlyUnlocked,
    };
}

function hasBalancedCoopContribution(playerResults) {
    if (!Array.isArray(playerResults) || playerResults.length < 2) return false;
    const active = playerResults.filter((player) => Number.isFinite(player?.cellsSolved) && player.cellsSolved > 0);
    if (active.length < 2) return false;
    const total = active.reduce((sum, player) => sum + player.cellsSolved, 0);
    if (total <= 0) return false;
    return active.every((player) => player.cellsSolved / total >= 0.4);
}

function normalizeSolveContext(ctx) {
    return {
        variant: ctx.variant === '2x3' ? '2x3' : '3x3',
        difficulty: CORE_DIFFICULTIES.includes(ctx.difficulty) ? ctx.difficulty : 'medium',
        elapsedSeconds: Number.isFinite(ctx.elapsedSeconds) ? ctx.elapsedSeconds : Infinity,
        shiftCount: Number.isInteger(ctx.shiftCount) && ctx.shiftCount >= 0 ? ctx.shiftCount : 0,
        shiftDirections: Array.isArray(ctx.shiftDirections) ? ctx.shiftDirections : [],
        hintsUsed: Number.isInteger(ctx.hintsUsed) && ctx.hintsUsed >= 0 ? ctx.hintsUsed : 0,
        usedNotes: Boolean(ctx.usedNotes),
        usedUndo: Boolean(ctx.usedUndo),
        hadConflict: Boolean(ctx.hadConflict),
        hadNightGhost: Boolean(ctx.hadNightGhost),
        isCoop: Boolean(ctx.isCoop),
        isCoopRematch: Boolean(ctx.isCoopRematch),
        playerResults: ctx.playerResults,
        localHour: Number.isInteger(ctx.localHour) ? ctx.localHour : -1,
    };
}

function collectMilestoneCandidates(stats, info) {
    const ids = [];
    if (stats.totalSolved >= 1) ids.push('first_impression');
    if (stats.solvedVariants.includes('2x3') && stats.solvedVariants.includes('3x3')) ids.push('two_worlds');
    if (CORE_DIFFICULTIES.every((d) => stats.solvedDifficulties.includes(d))) ids.push('full_spectrum');
    if (info.variant === '2x3' && info.difficulty === 'expert') ids.push('compact_master');
    if (info.variant === '3x3' && info.difficulty === 'expert') ids.push('masterpiece');
    if (stats.totalSolved >= 10) ids.push('regular');
    if (stats.totalSolved >= 50) ids.push('collector');
    return ids;
}

function collectShiftAndPrecisionCandidates(info) {
    const ids = [];
    if (info.shiftCount >= 1) ids.push('new_perspective');
    if (ALL_SHIFT_DIRECTIONS.every((dir) => info.shiftDirections.includes(dir))) ids.push('full_motion');
    if (info.shiftCount >= 10) ids.push('grand_rearrangement');

    if (MEDIUM_OR_HIGHER.has(info.difficulty) && info.hintsUsed === 0) ids.push('all_on_your_own');
    if (info.variant === '3x3' && !info.hadConflict && info.hintsUsed === 0) ids.push('clean_ink');
    if (!info.usedNotes && info.hintsUsed === 0) ids.push('pure_memory');
    if (info.variant === '2x3' && info.elapsedSeconds < 90) ids.push('quick_spark');
    if (info.variant === '3x3' && MEDIUM_OR_HIGHER.has(info.difficulty) && info.elapsedSeconds < 300) ids.push('in_the_flow');
    return ids;
}

function collectCoopAndSecretCandidates(info) {
    const ids = [];
    if (info.isCoop) {
        ids.push('better_together');
        if (hasBalancedCoopContribution(info.playerResults)) ids.push('in_sync');
        if (info.isCoopRematch) ids.push('one_more_round');
    }
    if (info.hadNightGhost) ids.push('witching_hour');
    if (info.variant === '3x3' && HARD_OR_HIGHER.has(info.difficulty) && info.shiftCount === 0) ids.push('unmoved');
    if (info.variant === '3x3' && !info.usedUndo && info.hintsUsed === 0) ids.push('no_safety_net');
    if (info.localHour >= 5 && info.localHour < 8) ids.push('morning_coffee');
    return ids;
}

function collectCalendarAndStreakCandidates(stats, localDateKey) {
    const ids = [];
    const longestStreak = computeLongestStreak(stats.solvedDates);
    for (const [days, stampId] of STREAK_MILESTONES) {
        if (longestStreak >= days) ids.push(stampId);
    }

    if (typeof localDateKey === 'string' && DATE_KEY_PATTERN.test(localDateKey)) {
        const month = Number(localDateKey.slice(5, 7));
        if (month >= 1 && month <= 12) {
            ids.push(`month_${String(month).padStart(2, '0')}`);
            if (SEASON_BY_MONTH[month]) ids.push(SEASON_BY_MONTH[month]);
        }
    }
    return ids;
}

function collectSolveCandidates(stats, ctx, localDateKey) {
    const info = normalizeSolveContext(ctx);
    return [
        ...collectMilestoneCandidates(stats, info),
        ...collectShiftAndPrecisionCandidates(info),
        ...collectCoopAndSecretCandidates(info),
        ...collectCalendarAndStreakCandidates(stats, localDateKey),
    ];
}

export function evaluatePuzzleSolved(state, solveContext, nowIso = new Date().toISOString()) {
    const normalized = parseStampsState(state);
    const variant = solveContext?.variant === '2x3' ? '2x3' : '3x3';
    const difficulty = CORE_DIFFICULTIES.includes(solveContext?.difficulty) ? solveContext.difficulty : 'medium';
    const isCoop = Boolean(solveContext?.isCoop);
    const fallbackDateKey = DATE_KEY_PATTERN.test(String(nowIso).slice(0, 10))
        ? String(nowIso).slice(0, 10)
        : formatLocalDateKey(new Date());
    const localDateKey = typeof solveContext?.localDateKey === 'string' && DATE_KEY_PATTERN.test(solveContext.localDateKey)
        ? solveContext.localDateKey
        : fallbackDateKey;

    const nextStats = {
        ...normalized.stats,
        totalSolved: normalized.stats.totalSolved + 1,
        solvedVariants: addUnique(normalized.stats.solvedVariants, variant),
        solvedDifficulties: addUnique(normalized.stats.solvedDifficulties, difficulty),
        solvedDates: normalizeDateKeyList([...normalized.stats.solvedDates, localDateKey]),
        coopSolved: normalized.stats.coopSolved + (isCoop ? 1 : 0),
    };

    const updated = { ...normalized, stats: nextStats };
    const candidates = collectSolveCandidates(nextStats, solveContext || {}, localDateKey);
    return unlockStamps(updated, candidates, nowIso);
}

const EVENT_STAMP_MAP = {
    tutorial_completed: { statKey: 'tutorialCompleted', stampId: 'graduated' },
    konami: { statKey: 'konamiTriggered', stampId: 'old_school' },
    fist_bump: { statKey: 'fistBumpTriggered', stampId: 'great_minds' },
    tic_tac_toe_triggered: { statKey: 'ticTacToeTriggered', stampId: 'shift_showdown' },
    tic_tac_toe_won: { statKey: 'ticTacToeWon', stampId: 'three_in_a_row' },
    watch_interaction: { statKey: 'watchInteracted', stampId: 'from_the_sidelines' },
    watch_hint_solved: { statKey: 'watchHintSolved', stampId: 'whispered_hint' },
    crooked_stamp: { statKey: 'crookedStampFound', stampId: 'crooked_stamp' },
};

export function evaluateStampEvent(state, eventType, nowIso = new Date().toISOString()) {
    const mapping = EVENT_STAMP_MAP[eventType];
    if (!mapping) {
        return { nextState: state, newlyUnlocked: [] };
    }

    const normalized = parseStampsState(state);
    const nextStats = normalized.stats[mapping.statKey]
        ? normalized.stats
        : { ...normalized.stats, [mapping.statKey]: true };

    const withStats = nextStats === normalized.stats
        ? normalized
        : { ...normalized, stats: nextStats };

    return unlockStamps(withStats, [mapping.stampId], nowIso);
}

export function markStampCelebrationSeen(state, stampId) {
    const normalized = parseStampsState(state);
    const entry = normalized.unlocked[stampId];
    if (!entry) return normalized;

    const unlocksTab = stampId === HERO_STAMP_ID && !normalized.tabUnlocked;
    const nextTabUnlocked = normalized.tabUnlocked || stampId === HERO_STAMP_ID;
    if (entry.celebrationSeen && nextTabUnlocked === normalized.tabUnlocked) {
        return normalized;
    }

    // When the hero stamp unlocks the Stamp Book for the very first time,
    // mark any co-unlocked stamps (e.g. season/month) as seen so only the
    // first stamp celebrates before revealing and opening the Stamp Book.
    const nextUnlocked = unlocksTab
        ? Object.fromEntries(
            Object.entries(normalized.unlocked).map(([id, item]) => [id, { ...item, celebrationSeen: true }]),
        )
        : {
            ...normalized.unlocked,
            [stampId]: {
                ...entry,
                celebrationSeen: true,
            },
        };

    return {
        ...normalized,
        tabUnlocked: nextTabUnlocked,
        unlocked: nextUnlocked,
    };
}

export function getNextUnseenCelebration(state) {
    const normalized = parseStampsState(state);
    // Before the Stamp Book tab is unlocked, only the hero stamp ("first_impression")
    // triggers the reveal celebration; any earlier Easter Eggs queue up cleanly after it.
    if (!normalized.tabUnlocked) {
        const hero = normalized.unlocked[HERO_STAMP_ID];
        return hero && !hero.celebrationSeen ? HERO_STAMP_ID : null;
    }

    for (const def of STAMP_CATALOG) {
        const entry = normalized.unlocked[def.id];
        if (entry && !entry.celebrationSeen) {
            return def.id;
        }
    }
    return null;
}

export function countUnlockedStamps(state) {
    if (!state?.unlocked) return 0;
    return Object.keys(state.unlocked).filter((id) => Boolean(STAMP_BY_ID[id])).length;
}
