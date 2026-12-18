import { describe, expect, it } from 'vitest';
import enMessages from '../src/locales/en.json';
import deMessages from '../src/locales/de.json';
import {
    HERO_STAMP_ID,
    STAMP_BY_ID,
    STAMP_CATALOG,
    STAMP_CATEGORIES,
    computeLongestStreak,
    countUnlockedStamps,
    createDefaultStampsState,
    evaluatePuzzleSolved,
    evaluateStampEvent,
    getNextUnseenCelebration,
    markStampCelebrationSeen,
    parseStampsState,
} from '../src/domain/stamps.js';
import { STAMPS_STORAGE_KEY, loadStampsState, saveStampsState } from '../src/services/stamps-storage.js';

function createMemoryStorage() {
    const map = new Map();
    return {
        getItem: (key) => (map.has(key) ? map.get(key) : null),
        setItem: (key, value) => map.set(key, String(value)),
        removeItem: (key) => map.delete(key),
    };
}

describe('stamps catalog and localization', () => {
    it('defines 108 unique stamps with complete EN and DE copy', () => {
        expect(STAMP_CATALOG).toHaveLength(110);
        const ids = new Set(STAMP_CATALOG.map((item) => item.id));
        expect(ids.size).toBe(110);

        for (const cat of STAMP_CATEGORIES) {
            expect(enMessages.stampsCategories[cat]).toBeTruthy();
            expect(deMessages.stampsCategories[cat]).toBeTruthy();
            expect(enMessages.stampsCategoryDescs[cat]).toBeTruthy();
            expect(deMessages.stampsCategoryDescs[cat]).toBeTruthy();
        }

        for (const def of STAMP_CATALOG) {
            expect(STAMP_BY_ID[def.id]).toBe(def);
            const en = enMessages.stampsItems[def.id];
            const de = deMessages.stampsItems[def.id];
            expect(en?.title, `missing EN title for ${def.id}`).toBeTruthy();
            expect(en?.desc, `missing EN desc for ${def.id}`).toBeTruthy();
            expect(de?.title, `missing DE title for ${def.id}`).toBeTruthy();
            expect(de?.desc, `missing DE desc for ${def.id}`).toBeTruthy();
            if (def.visibility === 'visible') {
                expect(en?.criteria, `missing EN criteria for ${def.id}`).toBeTruthy();
                expect(de?.criteria, `missing DE criteria for ${def.id}`).toBeTruthy();
            }
            if (def.visibility === 'hidden' && def.id !== 'crooked_stamp') {
                expect(def.hasHint, `hidden stamp ${def.id} must have hasHint: true`).toBe(true);
            }
            if (def.hasHint) {
                expect(en?.hint, `missing EN hint for ${def.id}`).toBeTruthy();
                expect(de?.hint, `missing DE hint for ${def.id}`).toBeTruthy();
            }
        }
    });
});

describe('stamps evaluation and tab reveal lifecycle', () => {
    it('keeps the Stamps tab locked until the first solved Sudoku celebration is seen', () => {
        let state = createDefaultStampsState();

        // Triggering an Easter Egg before the first solve unlocks it silently without opening the tab yet.
        const konami = evaluateStampEvent(state, 'konami', '2026-12-18T10:00:00.000Z');
        state = konami.nextState;
        expect(konami.newlyUnlocked).toEqual(['old_school']);
        expect(state.tabUnlocked).toBe(false);
        expect(getNextUnseenCelebration(state)).toBeNull();

        // Solving the first Sudoku unlocks the hero stamp and queues its celebration.
        const solved = evaluatePuzzleSolved(state, {
            variant: '2x3',
            difficulty: 'easy',
            elapsedSeconds: 120,
            hintsUsed: 1,
            usedNotes: true,
            usedUndo: true,
            hadConflict: true,
            shiftCount: 0,
            shiftDirections: [],
            localHour: 14,
        }, '2026-12-18T14:00:00.000Z');
        state = solved.nextState;
        expect(solved.newlyUnlocked).toContain(HERO_STAMP_ID);
        expect(state.tabUnlocked).toBe(false);
        expect(getNextUnseenCelebration(state)).toBe(HERO_STAMP_ID);

        // Dismissing the hero celebration opens the Stamp Book tab and marks any
        // co-unlocked stamps from that first solve as seen so only the first stamp celebrates.
        state = markStampCelebrationSeen(state, HERO_STAMP_ID);
        expect(state.tabUnlocked).toBe(true);
        expect(getNextUnseenCelebration(state)).toBeNull();

        // Subsequent stamps unlocked after the Stamp Book is open celebrate normally.
        const fistBump = evaluateStampEvent(state, 'fist_bump', '2026-12-18T15:00:00.000Z');
        state = fistBump.nextState;
        expect(getNextUnseenCelebration(state)).toBe('great_minds');
        state = markStampCelebrationSeen(state, 'great_minds');
        expect(getNextUnseenCelebration(state)).toBeNull();
    });

    it('awards milestone, shift, precision, co-op, and hidden solve stamps accurately', () => {
        let state = createDefaultStampsState();

        // Solve 1: Fast 6x6 expert with shifts in all 4 directions, 10 shifts, no notes/hints, morning coffee
        let res = evaluatePuzzleSolved(state, {
            variant: '2x3',
            difficulty: 'expert',
            elapsedSeconds: 75,
            hintsUsed: 0,
            usedNotes: false,
            usedUndo: false,
            hadConflict: false,
            shiftCount: 10,
            shiftDirections: ['up', 'down', 'left', 'right'],
            localHour: 6,
        }, '2026-12-18T06:30:00.000Z');
        state = res.nextState;
        expect(res.newlyUnlocked).toEqual(expect.arrayContaining([
            'first_impression',
            'compact_master',
            'new_perspective',
            'full_motion',
            'grand_rearrangement',
            'all_on_your_own',
            'pure_memory',
            'quick_spark',
            'morning_coffee',
        ]));

        // Solve 2: 9x9 expert, clean ink, no undo, no shifts (unmoved), under 5 min, night ghost, co-op balanced rematch
        res = evaluatePuzzleSolved(state, {
            variant: '3x3',
            difficulty: 'expert',
            elapsedSeconds: 240,
            hintsUsed: 0,
            usedNotes: true,
            usedUndo: false,
            hadConflict: false,
            shiftCount: 0,
            shiftDirections: [],
            hadNightGhost: true,
            isCoop: true,
            isCoopRematch: true,
            playerResults: [
                { id: 'p1', cellsSolved: 25 },
                { id: 'p2', cellsSolved: 25 },
            ],
            localHour: 1,
        }, '2026-12-18T01:05:00.000Z');
        state = res.nextState;
        expect(res.newlyUnlocked).toEqual(expect.arrayContaining([
            'two_worlds',
            'masterpiece',
            'clean_ink',
            'in_the_flow',
            'better_together',
            'in_sync',
            'one_more_round',
            'witching_hour',
            'unmoved',
            'no_safety_net',
        ]));

        // Complete all four difficulties
        for (const difficulty of ['easy', 'medium', 'hard']) {
            state = evaluatePuzzleSolved(state, { variant: '3x3', difficulty, elapsedSeconds: 600, hintsUsed: 1 }).nextState;
        }
        expect(state.unlocked.full_spectrum).toBeTruthy();

        // Reach 10 and 50 total solved
        for (let i = state.stats.totalSolved; i < 10; i += 1) {
            state = evaluatePuzzleSolved(state, { variant: '2x3', difficulty: 'easy', elapsedSeconds: 200, hintsUsed: 1 }).nextState;
        }
        expect(state.unlocked.regular).toBeTruthy();
        expect(state.unlocked.collector).toBeUndefined();

        for (let i = state.stats.totalSolved; i < 50; i += 1) {
            state = evaluatePuzzleSolved(state, { variant: '2x3', difficulty: 'easy', elapsedSeconds: 200, hintsUsed: 1 }).nextState;
        }
        expect(state.unlocked.collector).toBeTruthy();
    });

    it('awards secret streaks, all 4 seasons, and all 12 monthly stamps', () => {
        expect(computeLongestStreak([])).toBe(0);
        expect(computeLongestStreak(['2026-01-01', '2026-01-01', '2026-01-02', '2026-01-04'])).toBe(2);

        let state = createDefaultStampsState();
        const startUtc = Date.UTC(2026, 0, 1);

        // 100 consecutive days starting Jan 1 -> unlocks 3, 7, 14, 30, 100 streaks + winter/spring + Jan..Apr
        for (let offset = 0; offset < 100; offset += 1) {
            const d = new Date(startUtc + offset * 86_400_000);
            const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
            state = evaluatePuzzleSolved(state, {
                variant: '2x3',
                difficulty: 'easy',
                elapsedSeconds: 180,
                hintsUsed: 1,
                localDateKey: key,
            }, `${key}T12:00:00.000Z`).nextState;

            if (offset === 2) expect(state.unlocked.streak_3).toBeTruthy();
            if (offset === 6) expect(state.unlocked.streak_7).toBeTruthy();
            if (offset === 13) expect(state.unlocked.streak_14).toBeTruthy();
            if (offset === 29) expect(state.unlocked.streak_30).toBeTruthy();
            if (offset === 98) expect(state.unlocked.streak_100).toBeUndefined();
            if (offset === 99) expect(state.unlocked.streak_100).toBeTruthy();
        }

        // Solve one puzzle in each of the remaining months (May..Dec)
        for (let month = 5; month <= 12; month += 1) {
            const key = `2026-${String(month).padStart(2, '0')}-15`;
            state = evaluatePuzzleSolved(state, {
                variant: '2x3',
                difficulty: 'easy',
                elapsedSeconds: 180,
                hintsUsed: 1,
                localDateKey: key,
            }, `${key}T12:00:00.000Z`).nextState;
        }

        for (const season of ['season_spring', 'season_summer', 'season_autumn', 'season_winter']) {
            expect(state.unlocked[season], `missing ${season}`).toBeTruthy();
            expect(STAMP_BY_ID[season].visibility).toBe('hidden');
        }
        for (let month = 1; month <= 12; month += 1) {
            const id = `month_${String(month).padStart(2, '0')}`;
            expect(state.unlocked[id], `missing ${id}`).toBeTruthy();
            expect(STAMP_BY_ID[id].visibility).toBe('hidden');
        }
        for (const streakId of ['streak_3', 'streak_7', 'streak_14', 'streak_30', 'streak_100']) {
            expect(STAMP_BY_ID[streakId].visibility).toBe('hidden');
        }
    });

    it('awards all non-solve event stamps', () => {
        let state = createDefaultStampsState();
        const events = [
            ['tutorial_completed', 'graduated'],
            ['konami', 'old_school'],
            ['fist_bump', 'great_minds'],
            ['tic_tac_toe_triggered', 'shift_showdown'],
            ['tic_tac_toe_won', 'three_in_a_row'],
            ['watch_interaction', 'from_the_sidelines'],
            ['watch_hint_solved', 'whispered_hint'],
            ['crooked_stamp', 'crooked_stamp'],
        ];

        for (const [eventType, expectedStampId] of events) {
            const res = evaluateStampEvent(state, eventType, '2026-12-18T12:00:00.000Z');
            state = res.nextState;
            expect(res.newlyUnlocked).toEqual([expectedStampId]);
            expect(state.unlocked[expectedStampId]).toBeTruthy();
        }
        expect(countUnlockedStamps(state)).toBe(events.length);
    });

    it('persists and parses stamps state safely', () => {
        const storage = createMemoryStorage();
        expect(loadStampsState(storage)).toEqual(createDefaultStampsState());

        let state = evaluatePuzzleSolved(createDefaultStampsState(), { variant: '3x3', difficulty: 'easy', elapsedSeconds: 180 }).nextState;
        state = markStampCelebrationSeen(state, HERO_STAMP_ID);
        saveStampsState(state, storage);

        expect(storage.getItem(STAMPS_STORAGE_KEY)).toBeTruthy();
        const reloaded = loadStampsState(storage);
        expect(reloaded.tabUnlocked).toBe(true);
        expect(reloaded.unlocked[HERO_STAMP_ID].celebrationSeen).toBe(true);
        expect(reloaded.stats.totalSolved).toBe(1);

        // Ignores unknown stamp IDs and corrupt fields safely
        const sanitized = parseStampsState({
            unlocked: { unknown_stamp: { id: 'unknown_stamp', unlockedAt: '2026-01-01' } },
            stats: { totalSolved: -5, solvedVariants: ['invalid', '3x3'] },
        });
        expect(sanitized.unlocked).toEqual({});
        expect(sanitized.stats.totalSolved).toBe(0);
        expect(sanitized.stats.solvedVariants).toEqual(['3x3']);
    });
});
