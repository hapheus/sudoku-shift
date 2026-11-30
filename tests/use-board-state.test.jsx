import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { createSudokuGame } from '../src/domain/sudoku-engine.js';
import { useBoardActions } from '../src/hooks/useBoardActions.js';
import { useBoardState, useLiveState } from '../src/hooks/useBoardState.js';
import { useFeedbackTimers } from '../src/hooks/useFeedbackTimers.js';

function renderBoardState(session = {}) {
    const stateRef = { current: { rematchRequestedBy: null, ...session } };
    const updateSession = vi.fn(patch => Object.assign(stateRef.current, patch));
    const createInitialGame = vi.fn(() => createSudokuGame({ difficulty: 'easy', variant: '2x3' }));
    const view = renderHook(() => useBoardState({ stateRef, updateSession, createInitialGame }));
    return { ...view, stateRef, updateSession, createInitialGame };
}

describe('useLiveState', () => {
    it('seeds the live ref once and keeps the published value across rerenders', () => {
        const liveRef = { current: {} };
        const { result, rerender } = renderHook(() => useLiveState(liveRef, 'count', () => 1));
        expect(result.current[0]).toBe(1);
        expect(liveRef.current.count).toBe(1);

        act(() => result.current[1](5));
        rerender();
        expect(result.current[0]).toBe(5);
        expect(liveRef.current.count).toBe(5);
    });

    it('publishes each update before React renders so consecutive callbacks compose', () => {
        const liveRef = { current: {} };
        const { result } = renderHook(() => useLiveState(liveRef, 'count', 0));
        const seenBeforeRender = [];

        act(() => {
            const setCount = result.current[1];
            setCount(current => current + 1);
            seenBeforeRender.push(liveRef.current.count);
            setCount(current => current + 1);
            seenBeforeRender.push(liveRef.current.count);
            expect(result.current[0]).toBe(0);
        });

        expect(seenBeforeRender).toEqual([1, 2]);
        expect(result.current[0]).toBe(2);
    });

    it('keeps a stable setter and stores falsy values', () => {
        const liveRef = { current: {} };
        const { result } = renderHook(() => useLiveState(liveRef, 'selected', 3));
        const setSelected = result.current[1];

        act(() => setSelected(null));
        expect(liveRef.current.selected).toBeNull();
        expect(result.current[0]).toBeNull();
        expect(result.current[1]).toBe(setSelected);
    });
});

describe('useBoardState', () => {
    it('creates one puzzle and publishes the live board fields on mount', () => {
        const h = renderBoardState();
        expect(h.createInitialGame).toHaveBeenCalledOnce();
        expect(h.stateRef.current).toMatchObject({
            gameState: h.result.current.gameState,
            boardBackground: h.result.current.boardBackground,
            currentMembers: [],
            selectedIndex: null,
            activeDigit: null,
        });
        expect(h.stateRef.current.hintsMap).toBe(h.result.current.hintsMap);
        expect(h.result.current.gameState.board).toHaveLength(36);
    });

    it('clears only what other players were pointing at', () => {
        const h = renderBoardState();
        act(() => {
            h.result.current.setSelectedIndex(4);
            h.result.current.setHostCursorIndex(7);
            h.result.current.setGuestCursors(new Map([['guest-1', 9]]));
            h.result.current.setRemoteActiveDigit(5);
        });

        act(() => h.result.current.clearRemoteCursors());

        expect(h.result.current.hostCursorIndex).toBeNull();
        expect(h.result.current.guestCursors.size).toBe(0);
        expect(h.result.current.remoteActiveDigit).toBeNull();
        expect(h.result.current.selectedIndex).toBe(4);
    });

    it('drops selection, cursors, hints and the rematch decision but keeps the puzzle, room and notes mode', () => {
        const h = renderBoardState({ rematchRequestedBy: 'guest' });
        const members = [{ id: 'host-1', role: 'host' }, { id: 'guest-1', role: 'guest' }];
        act(() => {
            h.result.current.setCurrentMembers(members);
            h.result.current.setSelectedIndex(4);
            h.result.current.setActiveDigit(2);
            h.result.current.setHostCursorIndex(7);
            h.result.current.setGuestCursors(new Map([['guest-1', 9]]));
            h.result.current.setRemoteActiveDigit(5);
            h.result.current.setNotesMode(true);
            h.result.current.setHintsMap(new Map([['watcher', { senderId: 'watcher', index: 1, value: 3 }]]));
        });
        const puzzle = h.result.current.gameState;

        act(() => {
            h.result.current.clearBoardInteraction();
            expect(h.stateRef.current).toMatchObject({ selectedIndex: null, activeDigit: null, rematchRequestedBy: null });
            expect(h.stateRef.current.hintsMap.size).toBe(0);
        });

        expect(h.result.current).toMatchObject({
            selectedIndex: null, activeDigit: null, hostCursorIndex: null, remoteActiveDigit: null,
            notesMode: true, gameState: puzzle, currentMembers: members,
        });
        expect(h.result.current.guestCursors.size).toBe(0);
        expect(h.result.current.hintsMap.size).toBe(0);
        expect(h.updateSession).toHaveBeenCalledWith({ rematchRequestedBy: null });
    });

    it('sends the moved selection as host cursor when a shift is synchronized in the same tick', () => {
        const stateRef = { current: {
            mode: 'online', myRole: 'host', isSpectating: false, onlineGameId: 'shift-room', messages: {},
        } };
        const client = { clientId: 'host-1', broadcastGameEvent: vi.fn(), supportsFeature: () => true };
        const noop = vi.fn();
        const { result } = renderHook(() => {
            const board = useBoardState({
                stateRef,
                updateSession: patch => Object.assign(stateRef.current, patch),
                createInitialGame: () => createSudokuGame({ difficulty: 'easy', variant: '3x3' }),
            });
            const actions = useBoardActions({
                stateRef,
                onlineClientRef: { current: client },
                soundEffectsRef: { current: null },
                selectedIndex: board.selectedIndex,
                notesMode: board.notesMode,
                setGameState: board.setGameState,
                setSelectedIndex: board.setSelectedIndex,
                setActiveDigit: board.setActiveDigit,
                setHintsMap: board.setHintsMap,
                setPendingHint: noop,
                clearPendingHint: noop,
                persistSnapshotIfNeeded: noop,
                syncLobbyProgress: noop,
                buildSyncPayload: () => ({
                    hostCursorIndex: stateRef.current.selectedIndex,
                    board: stateRef.current.gameState.board,
                }),
            });
            return { board, actions };
        });
        act(() => result.current.board.setSelectedIndex(0));
        const before = result.current.board.gameState;

        act(() => result.current.actions.handleShift('row', 1));

        const moved = result.current.board.selectedIndex;
        expect(moved).toBe(9);
        const sync = client.broadcastGameEvent.mock.calls.find(([, type]) => type === 'sync');
        expect(sync[2].hostCursorIndex).toBe(moved);
        expect(sync[2].board).toBe(result.current.board.gameState.board);
        expect(sync[2].board).not.toEqual(before.board);
    });
});

describe('pending hint ownership', () => {
    const hint = { index: 3, digit: 4, contextDelays: new Map([[3, 0]]) };

    it('clears and announces a hint that was armed in the same tick', () => {
        const stateRef = { current: {} };
        const onBroadcastHintClear = vi.fn();
        const { result } = renderHook(() => useFeedbackTimers({ stateRef, onBroadcastHintClear }));

        act(() => {
            result.current.setPendingHint(hint);
            expect(stateRef.current.pendingHint).toBe(hint);
            result.current.clearPendingHint();
        });

        expect(result.current.pendingHint).toBeNull();
        expect(stateRef.current.pendingHint).toBeNull();
        expect(onBroadcastHintClear).toHaveBeenCalledOnce();
    });

    it('stays silent for remote edits and when no hint is armed', () => {
        const onBroadcastHintClear = vi.fn();
        const { result } = renderHook(() => useFeedbackTimers({ onBroadcastHintClear }));

        act(() => result.current.clearPendingHint());
        act(() => {
            result.current.setPendingHint(hint);
            result.current.clearPendingHint(false);
        });

        expect(result.current.pendingHint).toBeNull();
        expect(onBroadcastHintClear).not.toHaveBeenCalled();
    });
});
