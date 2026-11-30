import React, { useState } from 'react';
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GamePlayView } from '../src/components/GamePlayView.jsx';
import { NightGhost } from '../src/components/NightGhost.jsx';
import { applyGhostSwap, NIGHT_GHOST_DURATION } from '../src/domain/night-ghost.js';
import { createSudokuGame, toggleCellNote } from '../src/domain/sudoku-engine.js';
import { getVariantSpec } from '../src/domain/sudoku-variants.js';
import {
    canScheduleNightGhost,
    isNightGhostScene,
    useNightGhost,
    useScheduledNightGhost,
} from '../src/hooks/useNightGhost.js';
import en from '../src/locales/en.json';

const SOLUTIONS = {
    '3x3': [
        5, 3, 4, 6, 7, 8, 9, 1, 2,
        6, 7, 2, 1, 9, 5, 3, 4, 8,
        1, 9, 8, 3, 4, 2, 5, 6, 7,
        8, 5, 9, 7, 6, 1, 4, 2, 3,
        4, 2, 6, 8, 5, 3, 7, 9, 1,
        7, 1, 3, 9, 2, 4, 8, 5, 6,
        9, 6, 1, 5, 3, 7, 2, 8, 4,
        2, 8, 7, 4, 1, 9, 6, 3, 5,
        3, 4, 5, 2, 8, 6, 1, 7, 9,
    ],
    '2x3': [
        1, 2, 3, 4, 5, 6,
        4, 5, 6, 1, 2, 3,
        2, 3, 1, 5, 6, 4,
        5, 6, 4, 2, 3, 1,
        3, 1, 2, 6, 4, 5,
        6, 4, 5, 3, 1, 2,
    ],
};

const { flight, hover, swap: swapTime, grin } = NIGHT_GHOST_DURATION;
const SHOW_LENGTH = flight + hover + swapTime + grin + flight;
const MINUTE = 60_000;
const BEFORE_MIDNIGHT = new Date(2026, 10, 18, 23, 59, 30);
const MIDNIGHT_SLOT = '2026-11-19/00';
const MIDNIGHT_CLAIM_KEY = 'sudoku_night_ghost_v1/2026-11-19';
const BAND_SWAP = { slot: MIDNIGHT_SLOT, axis: 'band', from: 0, direction: 1 };
const STACK_SWAP = { slot: MIDNIGHT_SLOT, axis: 'stack', from: 1, direction: 1 };
// chooseGhostSwap picks this swap when every random draw is 0.
const DRAWN_SWAP = { slot: MIDNIGHT_SLOT, axis: 'band', from: 0, direction: -1 };

function makeGame(variant = '3x3') {
    const solution = SOLUTIONS[variant];
    const puzzle = solution.map((digit, index) => (index % 4 === 1 ? 0 : digit));
    const game = createSudokuGame({ difficulty: 'easy', variant, puzzle, solution });
    return toggleCellNote(toggleCellNote(game, 1, 1), 1, 2);
}

function setPageHidden(hidden) {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
    document.dispatchEvent(new Event('visibilitychange'));
}

function advance(ms) {
    act(() => {
        vi.advanceTimersByTime(ms);
    });
}

beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(BEFORE_MIDNIGHT);
    localStorage.clear();
});

afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    delete document.hidden;
    localStorage.clear();
});

describe('night ghost scene rules', () => {
    it.each([
        ['a solo player on the board', [true, false, 'solo', null], true],
        ['the host of an online room', [true, false, 'online', 'host'], true],
        ['a guest of an online room', [true, false, 'online', 'guest'], false],
        ['a spectator', [true, true, 'online', 'spectator'], false],
        ['a spectator left in solo mode', [true, true, 'solo', null], false],
        ['a solo player away from the board', [false, false, 'solo', null], false],
        ['a host away from the board', [false, false, 'online', 'host'], false],
    ])('decides whether to schedule the visit for %s', (_label, args, expected) => {
        expect(canScheduleNightGhost(...args)).toBe(expected);
    });

    const playing = {
        navTab: 'play', isPlayingGame: true, isSpectating: false, gameState: { status: 'in_progress' }, ticTacToeActive: false,
    };

    it.each([
        ['a running game on the play tab', playing, null, true],
        ['a spectated game on the watch tab', { ...playing, navTab: 'watch', isPlayingGame: false, isSpectating: true }, null, true],
        ['the setup screen on the play tab', { ...playing, isPlayingGame: false }, null, false],
        ['spectating state while on the play tab', { ...playing, isPlayingGame: false, isSpectating: true }, null, false],
        ['the watch directory', { ...playing, navTab: 'watch' }, null, false],
        ['the settings tab', { ...playing, navTab: 'settings' }, null, false],
        ['an open legal page', playing, 'privacy', false],
        ['a tic-tac-toe duel', { ...playing, ticTacToeActive: true }, null, false],
        ['a solved puzzle', { ...playing, gameState: { status: 'solved' } }, null, false],
    ])('decides whether %s is a ghost scene', (_label, view, legalPage, expected) => {
        expect(isNightGhostScene(view, legalPage)).toBe(expected);
    });
});

describe('useNightGhost', () => {
    function setupGhost({ state = {}, props = {} } = {}) {
        const game = makeGame();
        const stateRef = { current: { onlineGameId: null, gameState: game, messages: en, ...state } };
        const sounds = { playNightGhost: vi.fn(), playNightGhostSwap: vi.fn() };
        const soundEffectsRef = { current: sounds };
        const announce = vi.fn();
        const view = renderHook(
            (hookProps) => useNightGhost({ stateRef, soundEffectsRef, announce, ...hookProps }),
            { initialProps: { scene: 'play', visible: true, solution: game.solution, ...props } },
        );
        const show = (swap = BAND_SWAP, shownGame = game) => act(() => {
            view.result.current.showNightGhost(swap, shownGame);
        });
        const phase = () => view.result.current.nightGhost?.phase ?? null;
        return { ...view, game, stateRef, sounds, soundEffectsRef, announce, show, phase };
    }

    it('flies in, hovers, swaps, grins, flies out and then disappears', () => {
        const { result, game, sounds, show, phase } = setupGhost();
        expect(result.current.nightGhost).toBeNull();

        show();
        expect(result.current.nightGhost).toMatchObject({ swap: BAND_SWAP, phase: 'enter' });
        expect(result.current.nightGhost.game).toBe(game);
        expect(sounds.playNightGhost).toHaveBeenCalledTimes(1);

        advance(flight - 1);
        expect(phase()).toBe('enter');
        advance(1);
        expect(phase()).toBe('hover');
        advance(hover);
        expect(phase()).toBe('swap');
        advance(swapTime);
        expect(phase()).toBe('grin');
        advance(grin);
        expect(phase()).toBe('exit');
        advance(flight - 1);
        expect(phase()).toBe('exit');
        expect(result.current.nightGhost.swap).toEqual(BAND_SWAP);
        advance(1);
        expect(result.current.nightGhost).toBeNull();

        expect(sounds.playNightGhost).toHaveBeenCalledTimes(1);
        expect(sounds.playNightGhostSwap).toHaveBeenCalledTimes(1);
    });

    it.each([
        ['band', BAND_SWAP, en.nightGhostBands],
        ['stack', STACK_SWAP, en.nightGhostStacks],
    ])('announces a %s swap exactly when the slabs start moving', (_axis, swap, message) => {
        const { sounds, announce, show } = setupGhost();
        show(swap);

        advance(flight + hover - 1);
        expect(announce).not.toHaveBeenCalled();
        expect(sounds.playNightGhostSwap).not.toHaveBeenCalled();

        advance(1);
        expect(sounds.playNightGhostSwap).toHaveBeenCalledTimes(1);
        advance(SHOW_LENGTH);
        expect(announce.mock.calls).toEqual([[message]]);
    });

    it('still runs the show when sound effects are unavailable', () => {
        const { soundEffectsRef, announce, show, phase } = setupGhost();
        soundEffectsRef.current = null;

        show();
        expect(phase()).toBe('enter');
        advance(flight + hover);
        expect(phase()).toBe('swap');
        expect(announce).toHaveBeenCalledWith(en.nightGhostBands);
    });

    it('vanishes as soon as the page is hidden and does not resume afterwards', () => {
        const { result, sounds, announce, show, phase } = setupGhost();
        show();
        advance(flight);

        setPageHidden(false);
        expect(phase()).toBe('hover');

        act(() => setPageHidden(true));
        expect(result.current.nightGhost).toBeNull();

        act(() => setPageHidden(false));
        advance(SHOW_LENGTH);
        expect(result.current.nightGhost).toBeNull();
        expect(sounds.playNightGhostSwap).not.toHaveBeenCalled();
        expect(announce).not.toHaveBeenCalled();
    });

    it('ignores a visit while the page is hidden without using up the slot', () => {
        const { result, sounds, show, phase } = setupGhost();
        act(() => setPageHidden(true));
        show();
        expect(result.current.nightGhost).toBeNull();
        expect(sounds.playNightGhost).not.toHaveBeenCalled();

        act(() => setPageHidden(false));
        show();
        expect(phase()).toBe('enter');
        expect(sounds.playNightGhost).toHaveBeenCalledTimes(1);
    });

    it('ignores a visit while the board is off screen without using up the slot', () => {
        const { result, game, sounds, show, phase, rerender } = setupGhost({ props: { visible: false } });
        show();
        expect(result.current.nightGhost).toBeNull();
        expect(sounds.playNightGhost).not.toHaveBeenCalled();

        rerender({ scene: 'play', visible: true, solution: game.solution });
        show();
        expect(phase()).toBe('enter');
    });

    it('ignores a visit to a solved puzzle', () => {
        const { result, game, sounds, show } = setupGhost();
        show(BAND_SWAP, { ...game, status: 'solved' });
        expect(result.current.nightGhost).toBeNull();
        expect(sounds.playNightGhost).not.toHaveBeenCalled();
        expect(vi.getTimerCount()).toBe(0);
    });

    it('plays each slot only once per room', () => {
        const { result, stateRef, sounds, show, phase } = setupGhost({ state: { onlineGameId: 'room-a' } });
        show();
        expect(phase()).toBe('enter');

        show();
        advance(flight);
        expect(phase()).toBe('hover');

        advance(SHOW_LENGTH);
        show();
        expect(result.current.nightGhost).toBeNull();
        expect(sounds.playNightGhost).toHaveBeenCalledTimes(1);

        show({ ...BAND_SWAP, slot: '2026-11-19/01' });
        expect(result.current.nightGhost).toMatchObject({ phase: 'enter', swap: { slot: '2026-11-19/01' } });
        act(() => result.current.dismissNightGhost());

        stateRef.current.onlineGameId = 'room-b';
        show();
        expect(result.current.nightGhost).toMatchObject({ phase: 'enter', swap: BAND_SWAP });
        expect(sounds.playNightGhost).toHaveBeenCalledTimes(3);
    });

    it('restarts the show when a newer visit arrives mid-flight', () => {
        const { result, show, phase } = setupGhost();
        const later = { ...STACK_SWAP, slot: '2026-11-19/01' };
        show();
        advance(1000);
        show(later);
        expect(result.current.nightGhost).toMatchObject({ phase: 'enter', swap: later });

        advance(flight - 1000);
        expect(phase()).toBe('enter');
        advance(1000);
        expect(result.current.nightGhost).toMatchObject({ phase: 'hover', swap: later });

        // The first visit would have ended here; the newer one keeps its full length.
        advance(SHOW_LENGTH - flight - 1000);
        expect(phase()).toBe('exit');
        advance(999);
        expect(phase()).toBe('exit');
        advance(1);
        expect(result.current.nightGhost).toBeNull();
    });

    it('dismissNightGhost removes the ghost at once and cancels the rest of the show', () => {
        const { result, sounds, announce, show, phase } = setupGhost();
        show();
        advance(flight);
        expect(phase()).toBe('hover');

        act(() => result.current.dismissNightGhost());
        expect(result.current.nightGhost).toBeNull();
        expect(vi.getTimerCount()).toBe(0);

        advance(SHOW_LENGTH);
        expect(result.current.nightGhost).toBeNull();
        expect(sounds.playNightGhostSwap).not.toHaveBeenCalled();
        expect(announce).not.toHaveBeenCalled();
    });

    it('drops the ghost when the scene changes', () => {
        const { result, game, sounds, announce, show, rerender } = setupGhost();
        show();
        advance(flight);

        rerender({ scene: 'watch', visible: true, solution: game.solution });
        expect(result.current.nightGhost).toBeNull();
        expect(vi.getTimerCount()).toBe(0);

        rerender({ scene: 'play', visible: true, solution: game.solution });
        advance(SHOW_LENGTH);
        expect(result.current.nightGhost).toBeNull();
        expect(sounds.playNightGhostSwap).not.toHaveBeenCalled();
        expect(announce).not.toHaveBeenCalled();
    });

    it('drops the ghost when the board leaves the screen and does not bring it back', () => {
        const { result, game, announce, show, phase, rerender } = setupGhost();
        show();
        expect(phase()).toBe('enter');

        rerender({ scene: 'play', visible: false, solution: game.solution });
        expect(result.current.nightGhost).toBeNull();

        rerender({ scene: 'play', visible: true, solution: game.solution });
        advance(SHOW_LENGTH);
        expect(result.current.nightGhost).toBeNull();
        expect(announce).not.toHaveBeenCalled();
    });

    it('hides the ghost and stops the show once a different puzzle layout is on the board', () => {
        const { result, game, stateRef, sounds, announce, show, phase, rerender } = setupGhost();
        show();
        advance(flight);
        expect(phase()).toBe('hover');

        const otherGame = applyGhostSwap(game, STACK_SWAP);
        stateRef.current.gameState = otherGame;
        rerender({ scene: 'play', visible: true, solution: otherGame.solution });
        expect(result.current.nightGhost).toBeNull();

        advance(SHOW_LENGTH);
        expect(result.current.nightGhost).toBeNull();
        expect(sounds.playNightGhostSwap).not.toHaveBeenCalled();
        expect(announce).not.toHaveBeenCalled();
    });

    it('stops its timers and its page listener when unmounted', () => {
        const added = vi.spyOn(document, 'addEventListener');
        const removed = vi.spyOn(document, 'removeEventListener');
        const { sounds, announce, show, unmount } = setupGhost();
        const listener = added.mock.calls.find(([type]) => type === 'visibilitychange')[1];
        show();

        unmount();
        expect(removed).toHaveBeenCalledWith('visibilitychange', listener);
        expect(vi.getTimerCount()).toBe(0);

        advance(SHOW_LENGTH);
        expect(sounds.playNightGhostSwap).not.toHaveBeenCalled();
        expect(announce).not.toHaveBeenCalled();
    });
});

describe('useScheduledNightGhost', () => {
    function setupSchedule({ active = true, state = {}, start = BEFORE_MIDNIGHT } = {}) {
        vi.setSystemTime(start);
        const game = makeGame();
        const stateRef = {
            current: {
                gameState: game,
                ticTacToeActive: false,
                myRole: null,
                onlineGameId: null,
                hintsMap: new Map([[1, { index: 1, topValue: 3, count: 2 }]]),
                ...state,
            },
        };
        const onlineClientRef = { current: { broadcastGameEvent: vi.fn() } };
        // The app's setters publish to the live ref synchronously before scheduling the React update.
        const writeThrough = (key) => vi.fn((next) => {
            stateRef.current[key] = typeof next === 'function' ? next(stateRef.current[key]) : next;
        });
        const deps = {
            setGameState: writeThrough('gameState'),
            setHintsMap: writeThrough('hintsMap'),
            clearPendingHint: vi.fn(),
            clearHintHighlight: vi.fn(),
            clearUnitCelebration: vi.fn(),
            showNightGhost: vi.fn(),
            persistSnapshotIfNeeded: vi.fn(),
            buildSyncPayload: vi.fn(() => ({
                gameState: stateRef.current.gameState,
                hintPreview: { index: 1, value: 3 },
                sentAt: 123,
            })),
        };
        const view = renderHook(
            (props) => useScheduledNightGhost({ ...props, stateRef, onlineClientRef, ...deps }),
            { initialProps: { active } },
        );
        const expectNoVisit = () => {
            expect(deps.setGameState).not.toHaveBeenCalled();
            expect(deps.setHintsMap).not.toHaveBeenCalled();
            expect(deps.showNightGhost).not.toHaveBeenCalled();
            expect(deps.persistSnapshotIfNeeded).not.toHaveBeenCalled();
            expect(onlineClientRef.current.broadcastGameEvent).not.toHaveBeenCalled();
            expect(stateRef.current.gameState).toBe(game);
        };
        return { ...view, game, stateRef, onlineClientRef, deps, expectNoVisit };
    }

    beforeEach(() => {
        vi.spyOn(Math, 'random').mockReturnValue(0);
    });

    it('swaps a solo board exactly at the top of a night hour and claims the slot', () => {
        const { game, stateRef, onlineClientRef, deps, expectNoVisit } = setupSchedule();
        const swapped = applyGhostSwap(game, DRAWN_SWAP);

        advance(29_999);
        expectNoVisit();
        expect(localStorage.getItem(MIDNIGHT_CLAIM_KEY)).toBeNull();

        advance(1);
        expect(swapped.solution).not.toEqual(game.solution);
        expect(deps.setGameState.mock.calls).toEqual([[swapped]]);
        expect(stateRef.current.gameState).toEqual(swapped);
        expect(deps.showNightGhost.mock.calls).toEqual([[DRAWN_SWAP, swapped]]);
        expect(deps.showNightGhost.mock.calls[0][1]).toBe(stateRef.current.gameState);
        expect(deps.persistSnapshotIfNeeded.mock.calls).toEqual([[swapped]]);
        expect(onlineClientRef.current.broadcastGameEvent).not.toHaveBeenCalled();
        expect(localStorage.getItem(MIDNIGHT_CLAIM_KEY)).toBe('1');

        advance(5 * MINUTE);
        expect(deps.setGameState).toHaveBeenCalledTimes(1);
    });

    it('clears spectator hints and hint highlights that pointed at the old layout', () => {
        const { stateRef, deps } = setupSchedule();
        advance(30_000);

        expect(deps.setHintsMap.mock.calls).toEqual([[new Map()]]);
        expect(stateRef.current.hintsMap.size).toBe(0);
        expect(deps.clearPendingHint.mock.calls).toEqual([[false]]);
        expect(deps.clearHintHighlight).toHaveBeenCalledTimes(1);
        expect(deps.clearUnitCelebration).toHaveBeenCalledTimes(1);
    });

    it('broadcasts the swapped board to the room when hosting', () => {
        const { game, onlineClientRef, deps } = setupSchedule({ state: { myRole: 'host', onlineGameId: 'room-1' } });
        advance(30_000);

        expect(onlineClientRef.current.broadcastGameEvent.mock.calls).toEqual([['room-1', 'sync', {
            gameState: applyGhostSwap(game, DRAWN_SWAP),
            sentAt: 123,
            hintPreview: null,
            nightGhost: DRAWN_SWAP,
        }]]);
        expect(onlineClientRef.current.broadcastGameEvent.mock.calls[0][2].gameState).toBe(deps.setGameState.mock.calls[0][0]);
    });

    it.each([
        ['a host has not opened a room yet', { myRole: 'host', onlineGameId: null }],
        ['the player is not the host', { myRole: 'guest', onlineGameId: 'room-1' }],
    ])('keeps the swap local when %s', (_label, state) => {
        const { onlineClientRef, deps } = setupSchedule({ state });
        advance(30_000);

        expect(deps.setGameState).toHaveBeenCalledTimes(1);
        expect(deps.buildSyncPayload).not.toHaveBeenCalled();
        expect(onlineClientRef.current.broadcastGameEvent).not.toHaveBeenCalled();
    });

    it('still swaps the host board while the online client is gone', () => {
        const { game, onlineClientRef, deps } = setupSchedule({ state: { myRole: 'host', onlineGameId: 'room-1' } });
        onlineClientRef.current = null;
        advance(30_000);

        const swapped = applyGhostSwap(game, DRAWN_SWAP);
        expect(deps.setGameState.mock.calls).toEqual([[swapped]]);
        expect(deps.showNightGhost.mock.calls).toEqual([[DRAWN_SWAP, swapped]]);
        expect(deps.persistSnapshotIfNeeded.mock.calls).toEqual([[swapped]]);
    });

    it('never arms the clock while scheduling is inactive', () => {
        const { expectNoVisit } = setupSchedule({ active: false });
        expect(vi.getTimerCount()).toBe(0);

        advance(2 * MINUTE);
        expectNoVisit();
        expect(localStorage.getItem(MIDNIGHT_CLAIM_KEY)).toBeNull();
    });

    it('skips a slot another tab already claimed and visits at the next hour instead', () => {
        localStorage.setItem(MIDNIGHT_CLAIM_KEY, '1');
        const { game, deps, expectNoVisit } = setupSchedule();

        advance(30_000 + 59 * MINUTE + 59_999);
        expectNoVisit();

        advance(1);
        const laterSwap = { ...DRAWN_SWAP, slot: '2026-11-19/01' };
        expect(deps.showNightGhost.mock.calls).toEqual([[laterSwap, applyGhostSwap(game, laterSwap)]]);
        expect(localStorage.getItem(MIDNIGHT_CLAIM_KEY)).toBe('3');
    });

    it('does not swap when the claim cannot be stored', () => {
        const { expectNoVisit } = setupSchedule();
        vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
            throw new Error('QuotaExceededError');
        });

        advance(30_000);
        expectNoVisit();
    });

    it.each([
        ['the puzzle is already solved', (state) => ({ gameState: { ...state.gameState, status: 'solved' } })],
        ['a tic-tac-toe duel is running', () => ({ ticTacToeActive: true })],
    ])('leaves the slot unclaimed when %s', (_label, change) => {
        const { stateRef, deps } = setupSchedule();
        Object.assign(stateRef.current, change(stateRef.current));

        advance(30_000);
        expect(deps.setGameState).not.toHaveBeenCalled();
        expect(deps.showNightGhost).not.toHaveBeenCalled();
        expect(deps.setHintsMap).not.toHaveBeenCalled();
        expect(stateRef.current.hintsMap.size).toBe(1);
        expect(localStorage.getItem(MIDNIGHT_CLAIM_KEY)).toBeNull();
    });

    it('stays away at ordinary minutes and after 03:00', () => {
        const { expectNoVisit } = setupSchedule({ start: new Date(2026, 10, 19, 3, 58, 30) });

        advance(30_000 + MINUTE + MINUTE);
        expectNoVisit();
        expect(localStorage.getItem(MIDNIGHT_CLAIM_KEY)).toBeNull();
    });

    it('misses the visit when the page is hidden across the boundary', () => {
        const { expectNoVisit } = setupSchedule();
        advance(15_000);
        setPageHidden(true);
        expect(vi.getTimerCount()).toBe(0);

        advance(35_000);
        setPageHidden(false);
        advance(2 * MINUTE);
        expectNoVisit();
        expect(localStorage.getItem(MIDNIGHT_CLAIM_KEY)).toBeNull();
    });

    it('does not visit a page that is hidden when the timer fires, even without a visibility event', () => {
        const { deps, expectNoVisit } = setupSchedule();
        Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });

        advance(30_000);
        expectNoVisit();
        expect(localStorage.getItem(MIDNIGHT_CLAIM_KEY)).toBeNull();

        Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
        window.dispatchEvent(new Event('pageshow'));
        advance(60 * MINUTE);
        expect(deps.showNightGhost).toHaveBeenCalledTimes(1);
        expect(deps.showNightGhost.mock.calls[0][0]).toEqual({ ...DRAWN_SWAP, slot: '2026-11-19/01' });
    });

    it.each([
        ['visibilitychange', () => document],
        ['pageshow', () => window],
    ])('rearms on %s when the page comes back before the boundary', (type, target) => {
        setPageHidden(true);
        const { deps, expectNoVisit } = setupSchedule();
        expect(vi.getTimerCount()).toBe(0);

        advance(15_000);
        Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
        target().dispatchEvent(new Event(type));
        advance(14_999);
        expectNoVisit();

        advance(1);
        expect(deps.showNightGhost).toHaveBeenCalledTimes(1);
        expect(deps.showNightGhost.mock.calls[0][0]).toEqual(DRAWN_SWAP);
    });

    it('still visits when the timer fires a moment late', () => {
        const { deps } = setupSchedule();
        vi.setSystemTime(BEFORE_MIDNIGHT.getTime() + 1000);

        advance(30_000);
        expect(deps.showNightGhost).toHaveBeenCalledTimes(1);
        expect(deps.showNightGhost.mock.calls[0][0]).toEqual(DRAWN_SWAP);
    });

    it('skips the slot when the device slept through the boundary', () => {
        const { expectNoVisit } = setupSchedule();
        vi.setSystemTime(BEFORE_MIDNIGHT.getTime() + 2000);

        advance(30_000);
        expectNoVisit();
        expect(localStorage.getItem(MIDNIGHT_CLAIM_KEY)).toBeNull();

        advance(2 * MINUTE);
        expectNoVisit();
    });

    it('disarms the clock when scheduling is switched off', () => {
        const { rerender, expectNoVisit } = setupSchedule();
        expect(vi.getTimerCount()).toBe(1);

        rerender({ active: false });
        expect(vi.getTimerCount()).toBe(0);
        advance(MINUTE);
        expectNoVisit();
    });

    it('disarms the clock and its page listeners when unmounted', () => {
        const { unmount, expectNoVisit } = setupSchedule();
        unmount();
        expect(vi.getTimerCount()).toBe(0);

        document.dispatchEvent(new Event('visibilitychange'));
        window.dispatchEvent(new Event('pageshow'));
        expect(vi.getTimerCount()).toBe(0);
        advance(MINUTE);
        expectNoVisit();
    });
});

describe('NightGhost overlay', () => {
    const cellText = (game) => (index) => (game.board[index] ? String(game.board[index]) : game.notes[index].join(' '));
    const slabTexts = (slab) => [...slab.querySelectorAll('.night-ghost-slab__cell')].map((cell) => cell.textContent);
    const slabVar = (slab, name) => slab.style.getPropertyValue(`--slab-${name}`);
    const marked = (slab, attribute) => slab.querySelectorAll(`[data-${attribute}="true"]`).length;

    function renderGhost(variant, swap, phase = 'swap') {
        const before = makeGame(variant);
        const appearance = { swap, game: applyGhostSwap(before, swap), phase };
        const spec = getVariantSpec(variant);
        const view = render(<NightGhost appearance={appearance} spec={spec} />);
        const [mint, lilac] = view.container.querySelectorAll('.night-ghost-slab');
        return { ...view, before, appearance, spec, mint, lilac };
    }

    it('exposes every phase to the stylesheet while staying hidden from assistive tech', () => {
        const { container, appearance, spec, rerender } = renderGhost('3x3', BAND_SWAP, 'enter');
        const ghost = container.querySelector('.night-ghost');

        for (const phase of ['enter', 'hover', 'swap', 'grin', 'exit']) {
            rerender(<NightGhost appearance={{ ...appearance, phase }} spec={spec} />);
            expect(container.querySelector('.night-ghost')).toBe(ghost);
            expect(ghost).toHaveAttribute('data-phase', phase);
        }
        expect(ghost).toHaveAttribute('aria-hidden', 'true');
        expect(ghost.querySelectorAll('button, a, input, [tabindex], [role]')).toHaveLength(0);
        expect(ghost.querySelector('.night-ghost__flight .night-ghost__body .night-ghost__eyes')).not.toBeNull();
        expect(ghost.querySelector('.night-ghost__flight .night-ghost__body .night-ghost__mouth')).not.toBeNull();
    });

    it('gives the stylesheet the same durations the show timers use', () => {
        const { container } = renderGhost('3x3', BAND_SWAP);
        const ghost = container.querySelector('.night-ghost');
        expect(ghost.style.getPropertyValue('--night-ghost-flight-duration')).toBe(`${flight}ms`);
        expect(ghost.style.getPropertyValue('--night-ghost-swap-duration')).toBe(`${swapTime}ms`);
    });

    it('lifts both swapped bands as slabs that carry their old cells to the new place', () => {
        const { container, before, mint, lilac } = renderGhost('3x3', BAND_SWAP);
        const indices = (firstRow) => Array.from({ length: 27 }, (_, cell) => firstRow * 9 + cell);
        expect(container.querySelectorAll('.night-ghost-slab')).toHaveLength(2);

        expect(mint).toHaveClass('night-ghost-slab--mint');
        expect(slabTexts(mint)).toEqual(indices(0).map(cellText(before)));
        expect(slabVar(mint, 'top')).toBe('0%');
        expect(slabVar(mint, 'left')).toBe('0%');
        expect(slabVar(mint, 'width')).toBe('100%');
        expect(parseFloat(slabVar(mint, 'height'))).toBeCloseTo(100 / 3);
        expect(slabVar(mint, 'rows')).toBe('3');
        expect(slabVar(mint, 'cols')).toBe('9');
        expect([slabVar(mint, 'x'), slabVar(mint, 'y')]).toEqual(['0%', '100%']);
        expect([slabVar(mint, 'arc-x'), slabVar(mint, 'arc-y')]).toEqual(['-25%', '0%']);

        expect(lilac).toHaveClass('night-ghost-slab--lilac');
        expect(slabTexts(lilac)).toEqual(indices(3).map(cellText(before)));
        expect(parseFloat(slabVar(lilac, 'top'))).toBeCloseTo(100 / 3);
        expect([slabVar(lilac, 'x'), slabVar(lilac, 'y')]).toEqual(['0%', '-100%']);
        expect([slabVar(lilac, 'arc-x'), slabVar(lilac, 'arc-y')]).toEqual(['25%', '0%']);
    });

    it('keeps givens, pencil notes and inner box borders on a band slab', () => {
        const { before, mint } = renderGhost('3x3', BAND_SWAP);
        const cells = [...mint.querySelectorAll('.night-ghost-slab__cell')];

        expect(cells.map((cell) => cell.getAttribute('data-given'))).toEqual(before.givens.slice(0, 27).map(String));
        expect(cells[0]).toHaveAttribute('data-given', 'true');
        expect(cells[1]).toHaveAttribute('data-given', 'false');
        expect(cells[1].querySelector('.night-ghost-slab__notes')).toHaveTextContent('1 2');
        expect(cells[5].querySelector('.night-ghost-slab__notes')).toBeEmptyDOMElement();
        expect(cells[0].querySelector('.night-ghost-slab__notes')).toBeNull();

        expect(cells.flatMap((cell, index) => (cell.getAttribute('data-box-right') === 'true' ? [index % 9] : [])))
            .toEqual([2, 5, 2, 5, 2, 5]);
        expect(marked(mint, 'box-bottom')).toBe(0);
    });

    it('lifts 6x6 stacks sideways and wraps the last stack round to the first', () => {
        const { before, mint, lilac } = renderGhost('2x3', STACK_SWAP);
        const indices = (firstCol) => Array.from({ length: 18 }, (_, cell) => Math.floor(cell / 3) * 6 + firstCol + cell % 3);

        expect(slabTexts(mint)).toEqual(indices(3).map(cellText(before)));
        expect([slabVar(mint, 'top'), slabVar(mint, 'left')]).toEqual(['0%', '50%']);
        expect([slabVar(mint, 'width'), slabVar(mint, 'height')]).toEqual(['50%', '100%']);
        expect([slabVar(mint, 'rows'), slabVar(mint, 'cols')]).toEqual(['6', '3']);
        expect([slabVar(mint, 'x'), slabVar(mint, 'y')]).toEqual(['-100%', '0%']);
        expect([slabVar(mint, 'arc-x'), slabVar(mint, 'arc-y')]).toEqual(['0%', '-25%']);

        expect(slabTexts(lilac)).toEqual(indices(0).map(cellText(before)));
        expect(slabTexts(lilac)[1]).toBe('1 2');
        expect([slabVar(lilac, 'top'), slabVar(lilac, 'left')]).toEqual(['0%', '0%']);
        expect([slabVar(lilac, 'x'), slabVar(lilac, 'y')]).toEqual(['100%', '0%']);
        expect([slabVar(lilac, 'arc-x'), slabVar(lilac, 'arc-y')]).toEqual(['0%', '25%']);

        const cells = [...mint.querySelectorAll('.night-ghost-slab__cell')];
        expect(cells.flatMap((cell, index) => (cell.getAttribute('data-box-bottom') === 'true' ? [Math.floor(index / 3)] : [])))
            .toEqual([1, 1, 1, 3, 3, 3]);
        expect(marked(mint, 'box-right')).toBe(0);
    });

    it('sends a band pushed over the top edge down to the bottom', () => {
        const { before, mint, lilac } = renderGhost('3x3', DRAWN_SWAP);
        const indices = (firstRow) => Array.from({ length: 27 }, (_, cell) => firstRow * 9 + cell);

        expect(slabTexts(mint)).toEqual(indices(0).map(cellText(before)));
        expect(slabVar(mint, 'top')).toBe('0%');
        expect(slabVar(mint, 'y')).toBe('200%');

        expect(slabTexts(lilac)).toEqual(indices(6).map(cellText(before)));
        expect(parseFloat(slabVar(lilac, 'top'))).toBeCloseTo(200 / 3);
        expect(slabVar(lilac, 'y')).toBe('-200%');
    });
});

describe('night ghost on the game screen', () => {
    const EMPTY_HINTS = new Map();
    const NO_REACTIONS = [];
    const NO_MEMBERS = [];
    const NO_SOUND = { current: null };
    const NO_CLIENT = { current: null };
    const noop = () => {};

    function GhostGame({ stateRef, announce }) {
        const [gameState, renderGameState] = useState(stateRef.current.gameState);
        // Mirrors the app's write-through setters: publish to the live ref, then schedule the render.
        const setGameState = (next) => {
            stateRef.current.gameState = next;
            renderGameState(next);
        };
        const setHintsMap = (next) => {
            stateRef.current.hintsMap = next;
        };
        const { nightGhost, showNightGhost, dismissNightGhost } = useNightGhost({
            stateRef,
            soundEffectsRef: NO_SOUND,
            announce,
            scene: 'play',
            visible: true,
            solution: gameState.solution,
        });
        useScheduledNightGhost({
            active: true,
            stateRef,
            onlineClientRef: NO_CLIENT,
            setGameState,
            setHintsMap,
            clearPendingHint: noop,
            clearHintHighlight: noop,
            clearUnitCelebration: noop,
            showNightGhost,
            persistSnapshotIfNeeded: noop,
            buildSyncPayload: () => ({}),
        });
        return (
            <GamePlayView
                mainAriaLabel="Sudoku game"
                mode="solo"
                isSpectating={false}
                currentMembers={NO_MEMBERS}
                gameState={gameState}
                selectedIndex={null}
                hintsByCell={EMPTY_HINTS}
                floatingReactions={NO_REACTIONS}
                onCellSelect={noop}
                playerCursorIndex={null}
                nightGhost={nightGhost}
                dismissNightGhost={dismissNightGhost}
                messages={en}
            />
        );
    }

    function renderGame() {
        const game = makeGame();
        const stateRef = { current: { onlineGameId: null, gameState: game, messages: en, hintsMap: new Map() } };
        const announce = vi.fn();
        const view = render(<GhostGame stateRef={stateRef} announce={announce} />);
        const digits = () => screen.getAllByRole('gridcell').map((cell) => cell.querySelector('.sudoku-cell__digit')?.textContent ?? '');
        const ghost = () => view.container.querySelector('.night-ghost');
        const board = () => view.container.querySelector('#sudoku-board');
        const artwork = () => view.container.querySelector('.landscape-artwork--bottom');
        const boardOf = (state) => state.board.map((digit) => (digit ? String(digit) : ''));
        return { ...view, game, stateRef, announce, digits, ghost, board, artwork, boardOf };
    }

    beforeEach(() => {
        vi.spyOn(Math, 'random').mockReturnValue(0);
    });

    it('shows the ghost over the swapped board at midnight and clears it after the show', () => {
        const { game, announce, digits, ghost, board, artwork, boardOf } = renderGame();
        expect(ghost()).toBeNull();
        expect(board()).not.toHaveAttribute('data-night-ghost-phase');
        expect(artwork()).not.toBeVisible();
        expect(digits()).toEqual(boardOf(game));

        advance(30_000);
        const swapped = applyGhostSwap(game, DRAWN_SWAP);
        expect(digits()).toEqual(boardOf(swapped));
        expect(ghost()).toHaveAttribute('data-phase', 'enter');
        expect(board()).toContainElement(ghost());
        expect(board()).toHaveAttribute('data-night-ghost-phase', 'enter');
        expect(artwork()).toBeVisible();
        expect(artwork().querySelector('img')).not.toBeNull();

        const lifted = screen.getAllByRole('gridcell')
            .filter((cell) => cell.hasAttribute('data-night-ghost-group'))
            .map((cell) => Math.floor(Number(cell.dataset.index) / 9));
        expect([...new Set(lifted)]).toEqual([0, 1, 2, 6, 7, 8]);
        expect(lifted).toHaveLength(54);

        advance(flight + hover);
        expect(ghost()).toHaveAttribute('data-phase', 'swap');
        expect(board()).toHaveAttribute('data-night-ghost-phase', 'swap');
        expect(announce.mock.calls).toEqual([[en.nightGhostBands]]);

        advance(swapTime + grin + flight);
        expect(ghost()).toBeNull();
        expect(board()).not.toHaveAttribute('data-night-ghost-phase');
        expect(artwork()).not.toBeVisible();
        expect(screen.getAllByRole('gridcell').some((cell) => cell.hasAttribute('data-night-ghost-group'))).toBe(false);
        expect(digits()).toEqual(boardOf(swapped));
    });

    it.each([
        ['a tap', (target) => fireEvent.pointerDown(target)],
        ['a key press', (target) => fireEvent.keyDown(target, { key: 'ArrowRight' })],
    ])('lets the player dismiss the ghost with %s while keeping the swap', (_label, interact) => {
        const { game, announce, digits, ghost, artwork, boardOf } = renderGame();
        advance(30_000 + flight);
        expect(ghost()).toHaveAttribute('data-phase', 'hover');

        interact(screen.getAllByRole('gridcell')[40]);
        expect(ghost()).toBeNull();
        expect(artwork()).not.toBeVisible();
        expect(digits()).toEqual(boardOf(applyGhostSwap(game, DRAWN_SWAP)));

        advance(SHOW_LENGTH);
        expect(ghost()).toBeNull();
        expect(announce).not.toHaveBeenCalled();
    });
});
