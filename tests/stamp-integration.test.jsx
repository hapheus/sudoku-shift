import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useStamps } from '../src/hooks/useStamps.js';
import { useStampGameTracking } from '../src/hooks/useStampGameTracking.js';
import { useEasterEggs } from '../src/hooks/useEasterEggs.js';
import { createDefaultStampsState, evaluatePuzzleSolved, evaluateStampEvent } from '../src/domain/stamps.js';
import { createSudokuGame, hydrateGameState, serializeGameState, shiftRow } from '../src/domain/sudoku-engine.js';
import { advanceShiftCircle } from '../src/domain/easter-eggs.js';

const puzzle = { puzzleKey: 'example', variant: '3x3', difficulty: 'hard', elapsedSeconds: 400 };

beforeEach(() => localStorage.clear());
afterEach(() => vi.useRealTimers());

describe('stamp integration', () => {
    it('restores game metrics across reloads while isolating the next puzzle', () => {
        const first = renderHook(() => useStamps({ isOnSetupWithNav: false }));
        act(() => {
            first.result.current.setPuzzleScope('play:example');
            first.result.current.recordShift('row', 1);
            first.result.current.recordConflict();
            first.result.current.recordNote();
            first.result.current.recordUndo();
        });
        first.unmount();
        const restored = renderHook(() => useStamps({ isOnSetupWithNav: false }));
        act(() => {
            restored.result.current.setPuzzleScope('play:example');
            restored.result.current.recordPuzzleSolved(puzzle);
        });
        const stamps = restored.result.current.stampsState.unlocked;
        expect(stamps.new_perspective).toBeTruthy();
        for (const id of ['clean_ink', 'pure_memory', 'unmoved', 'no_safety_net']) expect(stamps[id]).toBeUndefined();
        act(() => {
            restored.result.current.setPuzzleScope('play:next');
            restored.result.current.recordPuzzleSolved({ ...puzzle, puzzleKey: 'next' });
        });
        expect(restored.result.current.stampsState.unlocked.clean_ink).toBeTruthy();
        expect(restored.result.current.stampsState.stats.totalSolved).toBe(2);
    });

    it('preserves independent unlocks from two concurrently open instances', () => {
        const a = renderHook(() => useStamps({ isOnSetupWithNav: false }));
        const b = renderHook(() => useStamps({ isOnSetupWithNav: false }));
        act(() => a.result.current.triggerEvent('konami'));
        act(() => b.result.current.triggerEvent('title_shift'));
        expect(b.result.current.stampsState.unlocked.old_school).toBeTruthy();
        expect(b.result.current.stampsState.unlocked.title_shift).toBeTruthy();
    });

    it('does not award spectator hints for a different puzzle', () => {
        const { result } = renderHook(() => useStamps({ isOnSetupWithNav: false }));
        act(() => {
            result.current.setPuzzleScope('watch:first');
            result.current.recordSpectatorHintSent();
            result.current.setPuzzleScope('watch:second');
            result.current.recordSpectatedGameSolved();
        });
        expect(result.current.stampsState.unlocked.whispered_hint).toBeUndefined();
    });

    it('cancels the automatic book navigation when a new game starts', () => {
        vi.useFakeTimers();
        const navigate = vi.fn();
        const { result, rerender } = renderHook(({ setup }) => useStamps({ isOnSetupWithNav: setup, onNavigateToStamps: navigate }), { initialProps: { setup: true } });
        act(() => result.current.recordPuzzleSolved(puzzle));
        act(() => vi.advanceTimersByTime(450));
        act(() => result.current.dismissCelebration());
        rerender({ setup: false });
        act(() => vi.advanceTimersByTime(1200));
        expect(navigate).not.toHaveBeenCalled();
    });

    it('deduplicates solves across reloads and awards the new milestones', () => {
        let state = createDefaultStampsState();
        for (const variant of ['2x3', '3x3']) {
            for (const difficulty of ['easy', 'medium', 'hard', 'expert']) {
                state = evaluatePuzzleSolved(state, { ...puzzle, puzzleKey: `${variant}:${difficulty}`, variant, difficulty, isCoop: true, joinedAsGuest: true }).nextState;
            }
        }
        expect(state.unlocked.versatile_master).toBeTruthy();
        expect(state.unlocked.hand_in_hand).toBeTruthy();
        expect(state.unlocked.guest_of_honor).toBeTruthy();
        state = evaluatePuzzleSolved(state, { ...puzzle, puzzleKey: '3x3:expert' }).nextState;
        expect(state.stats.totalSolved).toBe(8);
        for (let i = 0; i < 100; i++) state = evaluateStampEvent(state, 'shift_performed').nextState;
        expect(state.unlocked.shift_artist).toBeTruthy();
    });

    it('keeps puzzle identity through shifts and hydration; circles require the original layout', () => {
        const game = createSudokuGame({ difficulty: 'easy' });
        const shifted = shiftRow(game, 0, 1);
        expect(hydrateGameState(serializeGameState(shifted)).puzzleId).toBe(game.puzzleId);
        expect(createSudokuGame({ difficulty: 'easy' }).puzzleId).not.toBe(game.puzzleId);
        let circle = advanceShiftCircle(null, { axis: 'row', direction: 1, groupSize: 3, groupIndex: 0, beforeLayout: 'abc', afterLayout: 'bac' });
        circle = advanceShiftCircle(circle, { axis: 'row', direction: 1, groupSize: 3, groupIndex: 1, beforeLayout: 'bac', afterLayout: 'bca' });
        expect(circle.completed).toBe(false);
        circle = advanceShiftCircle(circle, { axis: 'row', direction: 1, groupSize: 3, groupIndex: 1, beforeLayout: 'bca', afterLayout: 'bac' });
        expect(circle.completed).toBe(true);
    });
});

it('serializes competing writes with Web Locks and retains both stamps', async () => {
    const originalLocks = Object.getOwnPropertyDescriptor(navigator, 'locks');
    let queue = Promise.resolve();
    Object.defineProperty(navigator, 'locks', {
        configurable: true,
        value: { request: (_name, callback) => {
            queue = queue.then(callback);
            return queue;
        } },
    });
    try {
        const a = renderHook(() => useStamps({ isOnSetupWithNav: false }));
        const b = renderHook(() => useStamps({ isOnSetupWithNav: false }));
        await act(async () => {
            a.result.current.triggerEvent('konami');
            b.result.current.triggerEvent('title_shift');
            await queue;
        });
        const persisted = JSON.parse(localStorage.getItem('sudoku_stamps_v1'));
        expect(persisted.unlocked.old_school).toBeTruthy();
        expect(persisted.unlocked.title_shift).toBeTruthy();
    } finally {
        if (originalLocks) Object.defineProperty(navigator, 'locks', originalLocks);
        else delete navigator.locks;
    }
});


it('awards Double Act only when different players complete distinct units close together', () => {
    const stamp = renderHook(() => useStamps({ isOnSetupWithNav: false }));
    const gameState = createSudokuGame({ difficulty: 'easy' });
    const effects = renderHook(() => useEasterEggs({ stamps: stamp.result.current, gameState, selectedIndex: null,
        isPlayingGame: true, isCoopSession: true, isSpectating: false }));
    const row = { hasAny: true, rows: [0], cols: [], boxes: [] };
    const col = { hasAny: true, rows: [], cols: [0], boxes: [] };
    act(() => {
        effects.result.current.handleCompletedUnits(row, 'local');
        effects.result.current.handleCompletedUnits(row, 'remote');
    });
    expect(stamp.result.current.stampsState.unlocked.double_act).toBeUndefined();
    act(() => effects.result.current.handleCompletedUnits(col, 'local'));
    expect(stamp.result.current.stampsState.unlocked.double_act).toBeTruthy();
});

it('bounds inactive puzzle metrics and removes metrics after a persisted solve', () => {
    for (let i = 0; i < 140; i++) {
        localStorage.setItem(`sudoku_stamp_metrics:play:old-${i}`, JSON.stringify({ lastPlayedAt: i + 1 }));
    }
    const { result } = renderHook(() => useStamps({ isOnSetupWithNav: false }));
    act(() => result.current.setPuzzleScope('play:example', { playing: true }));
    const keys = Object.keys(localStorage).filter((key) => key.startsWith('sudoku_stamp_metrics:'));
    expect(keys.length).toBeLessThanOrEqual(128);
    expect(localStorage.getItem('sudoku_stamp_metrics:play:example')).not.toBeNull();
    expect(localStorage.getItem('sudoku_stamp_metrics:play:old-0')).toBeNull();
    act(() => result.current.recordPuzzleSolved(puzzle));
    expect(localStorage.getItem('sudoku_stamp_metrics:play:example')).toBeNull();
});

it('bounds duplicate-solve history without changing milestone totals', () => {
    const state = createDefaultStampsState();
    state.stats.totalSolved = 1100;
    state.stats.solvedPuzzleIds = Array.from({ length: 1100 }, (_, i) => `old-${i}`);
    const solved = evaluatePuzzleSolved(state, { ...puzzle, puzzleKey: 'latest' }).nextState;
    expect(solved.stats.solvedPuzzleIds).toHaveLength(1024);
    expect(solved.stats.solvedPuzzleIds.at(-1)).toBe('latest');
    expect(solved.stats.totalSolved).toBe(1101);
});

it('falls back once when Web Locks throws or rejects', async () => {
    const originalLocks = Object.getOwnPropertyDescriptor(navigator, 'locks');
    const request = vi.fn().mockImplementationOnce(() => { throw new Error('unavailable'); })
        .mockRejectedValueOnce(new Error('lock denied'));
    Object.defineProperty(navigator, 'locks', { configurable: true, value: { request } });
    try {
        const { result } = renderHook(() => useStamps({ isOnSetupWithNav: false }));
        await act(async () => {
            result.current.triggerEvent('konami');
            result.current.triggerEvent('title_shift');
        });
        expect(JSON.parse(localStorage.getItem('sudoku_stamps_v1')).unlocked.old_school).toBeTruthy();
        expect(JSON.parse(localStorage.getItem('sudoku_stamps_v1')).unlocked.title_shift).toBeTruthy();
        localStorage.setItem('sudoku_stamps_v1', JSON.stringify(evaluateStampEvent(result.current.stampsState, 'fist_bump').nextState));
        request.mockImplementation((_name, callback) => Promise.resolve(callback()));
        await act(async () => result.current.triggerEvent('crooked_stamp'));
        expect(result.current.stampsState.unlocked.great_minds).toBeTruthy();
    } finally {
        if (originalLocks) Object.defineProperty(navigator, 'locks', originalLocks);
        else delete navigator.locks;
    }
});

it('waits to play the celebration sound until an open panel is closed', () => {
    vi.useFakeTimers();
    const state = createDefaultStampsState();
    state.tabUnlocked = true;
    localStorage.setItem('sudoku_stamps_v1', JSON.stringify(state));
    const playStampPress = vi.fn();
    const soundEffectsRef = { current: { playStampPress } };
    const { result, rerender } = renderHook(({ canCelebrate }) => useStamps({ canCelebrate, soundEffectsRef }), { initialProps: { canCelebrate: false } });
    act(() => result.current.triggerEvent('settings_cat'));
    act(() => vi.advanceTimersByTime(600));
    expect(playStampPress).not.toHaveBeenCalled();
    rerender({ canCelebrate: true });
    act(() => vi.advanceTimersByTime(600));
    expect(playStampPress).toHaveBeenCalledTimes(1);
});


it('does not rewrite metrics on clock ticks or repeated identical flags', () => {
    const gameState = createSudokuGame({ difficulty: 'easy' });
    const spy = vi.spyOn(Storage.prototype, 'setItem');
    const onlineClientRef = { current: null };
    const easterEggs = { triggerSolveFx: vi.fn() };
    const currentMembers = [];
    try {
        const { result, rerender } = renderHook(({ state }) => {
            const stamps = useStamps({ isOnSetupWithNav: false });
            useStampGameTracking({ gameState: state, navTab: 'play', isPlayingGame: true, isSpectating: false,
                isCoopSession: false, onlineGameId: null, currentMembers, onlineClientRef, myRole: 'host',
                musicEnabled: true, soundEnabled: true, stamps, easterEggs });
            return stamps;
        }, { initialProps: { state: gameState } });
        spy.mockClear();
        for (let t = 1; t <= 10; t++) rerender({ state: { ...gameState, elapsedSeconds: t } });
        expect(spy).not.toHaveBeenCalled();
        act(() => {
            result.current.recordNote();
            result.current.recordNote();
        });
        expect(spy).toHaveBeenCalledTimes(1);
    } finally {
        spy.mockRestore();
    }
});

it('replays the interaction effect without unlocking the same stamp twice', () => {
    const stamp = renderHook(() => useStamps({ isOnSetupWithNav: false }));
    const gameState = createSudokuGame({ difficulty: 'easy' });
    const effects = renderHook(() => useEasterEggs({ stamps: stamp.result.current, gameState,
        selectedIndex: null, isPlayingGame: true, isSpectating: false }));
    act(() => effects.result.current.handleGhostTap());
    const firstEffect = effects.result.current.effect;
    const unlocked = stamp.result.current.stampsState.unlocked.ghost_buddy;
    act(() => effects.result.current.handleGhostTap());
    expect(effects.result.current.effect.id).toBeGreaterThan(firstEffect.id);
    expect(stamp.result.current.stampsState.unlocked.ghost_buddy).toEqual(unlocked);
});
