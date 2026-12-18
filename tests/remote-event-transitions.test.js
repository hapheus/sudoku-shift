import { afterEach, describe, expect, it, vi } from 'vitest';
import { createSudokuGame, serializeGameState } from '../src/domain/sudoku-engine.js';
import boardCatalog from '../src/services/board-background-catalog.json';
import { createJoinTransitions } from '../src/services/join-transitions.js';
import { createRemoteEventRouter } from '../src/services/remote-event-router.js';
import { liveBoardSetters } from './helpers/live-state.js';

const COLLABORATORS = [
    'setHostCursorIndex', 'setRemoteActiveDigit', 'setHostJoinPolicy', 'setRemoteRetroMode',
    'setIncomingJoinRequests', 'setPendingJoinRequest', 'clearBoardInteraction',
    'triggerHintHighlight', 'clearHintHighlight', 'clearUnitCelebration', 'clearPendingHint',
    'clearHintsForCell', 'playMoveSoundFeedback', 'triggerFloatingReaction', 'showNightGhost',
    'triggerFistBumpEffect', 'handleRemoteCellSolveForFistBump', 'persistSnapshotIfNeeded',
    'syncLobbyProgress', 'announce', 'showFeedback',
];

function setup(session = {}) {
    const gameState = createSudokuGame({ difficulty: 'easy', variant: '2x3' });
    const stateRef = { current: {
        gameState, boardBackground: null, myRole: 'host', mode: 'online', isSpectating: false,
        isPlayingGame: true, onlineGameId: 'room-1', joinPolicy: 'confirm', rematchRequestedBy: null,
        incomingJoinRequests: [], pendingJoinRequest: null, selectedIndex: null, activeDigit: null,
        hintsMap: new Map(), messages: {}, ...session,
    } };
    const client = { clientId: 'local-player', broadcastGameEvent: vi.fn() };
    const cursors = { guests: new Map() };
    const ctx = {
        stateRef,
        onlineClientRef: { current: client },
        pendingJoinTimerRef: { current: null },
        joinActionsRef: { current: { approveJoin: vi.fn(), rejectJoin: vi.fn() } },
        updateSession: vi.fn(patch => Object.assign(stateRef.current, patch)),
        setGuestCursors: vi.fn((update) => { cursors.guests = update(cursors.guests); }),
        ...Object.fromEntries(COLLABORATORS.map(name => [name, vi.fn()])),
        triggerUnitCelebration: vi.fn(() => false),
        ...liveBoardSetters(stateRef),
    };
    const route = createRemoteEventRouter({ ...ctx, joinRequests: createJoinTransitions(ctx) });
    const emptyIndex = gameState.board.findIndex(value => value === 0);
    return { ...ctx, route, stateRef, client, cursors, gameState, emptyIndex };
}

const joinRequest = { requestId: 'request-1', requesterId: 'guest-player', requesterName: 'BrightPanda' };

afterEach(() => vi.useRealTimers());

describe('incoming join requests', () => {
    it.each([
        ['a solved puzzle', (h) => { h.stateRef.current.gameState = { ...h.gameState, status: 'solved' }; }, { accepted: false, reason: 'solved' }],
        ['closed joins', (h) => { h.stateRef.current.joinPolicy = 'disabled'; }, { accepted: false, reason: 'disabled' }],
        ['automatic acceptance', (h) => { h.stateRef.current.joinPolicy = 'auto'; }, { accepted: true }],
    ])('answers immediately for %s without asking the host', (_label, arrange, answer) => {
        const h = setup();
        arrange(h);

        h.route('join-request', joinRequest);

        expect(h.client.broadcastGameEvent).toHaveBeenCalledExactlyOnceWith('room-1', 'join-response', {
            requestId: 'request-1', requesterId: 'guest-player', ...answer,
        });
        expect(h.stateRef.current.incomingJoinRequests).toEqual([]);
        expect(h.announce).not.toHaveBeenCalled();
    });

    it('queues one request per player and drops it again when the player cancels', () => {
        const h = setup();

        h.route('join-request', joinRequest);
        h.route('join-request', { ...joinRequest, requestId: 'request-2' });

        expect(h.stateRef.current.incomingJoinRequests).toEqual([
            { ...joinRequest, gameId: 'room-1' },
        ]);
        expect(h.announce).toHaveBeenCalledExactlyOnceWith('Player wants to join');

        h.route('join-cancel', { requestId: 'request-1', requesterId: 'guest-player' });
        expect(h.stateRef.current.incomingJoinRequests).toEqual([]);
    });

    it.each([
        ['a guest', { myRole: 'guest' }, joinRequest],
        ['a spectator', { myRole: 'spectator', isSpectating: true }, joinRequest],
        ['a host on the setup screen', { isPlayingGame: false }, joinRequest],
        ['the requesting player itself', {}, { ...joinRequest, requesterId: 'local-player' }],
    ])('is ignored by %s', (_label, session, request) => {
        const h = setup(session);
        h.route('join-request', request);
        expect(h.stateRef.current.incomingJoinRequests).toEqual([]);
        expect(h.client.broadcastGameEvent).not.toHaveBeenCalled();
    });
});

describe('answers to the local join request', () => {
    const pending = { gameId: 'room-1', requestId: 'request-1', fromSpectating: true };
    const response = { requestId: 'request-1', requesterId: 'local-player', accepted: true };

    it('consumes the pending request before admitting the player', () => {
        const h = setup({ myRole: 'spectator', isSpectating: true, pendingJoinRequest: pending });
        h.joinActionsRef.current.approveJoin.mockImplementation(() => {
            expect(h.stateRef.current.pendingJoinRequest).toBeNull();
        });

        h.route('join-response', response);
        h.route('join-response', response);

        expect(h.joinActionsRef.current.approveJoin).toHaveBeenCalledExactlyOnceWith(pending);
        expect(h.joinActionsRef.current.rejectJoin).not.toHaveBeenCalled();
    });

    it('reports the reason of a rejection and defaults to a declined request', () => {
        const disabled = setup({ pendingJoinRequest: pending });
        disabled.route('join-response', { ...response, accepted: false, reason: 'disabled' });
        expect(disabled.joinActionsRef.current.rejectJoin).toHaveBeenCalledExactlyOnceWith(pending, 'disabled');

        const declined = setup({ pendingJoinRequest: pending });
        declined.route('join-response', { ...response, accepted: false });
        expect(declined.joinActionsRef.current.rejectJoin).toHaveBeenCalledExactlyOnceWith(pending, 'declined');
    });

    it.each([
        ['another request', { ...response, requestId: 'request-9' }],
        ['another player', { ...response, requesterId: 'other-player' }],
    ])('keeps waiting when the answer is for %s', (_label, answer) => {
        const h = setup({ pendingJoinRequest: pending });
        h.route('join-response', answer);
        expect(h.stateRef.current.pendingJoinRequest).toBe(pending);
        expect(h.joinActionsRef.current.approveJoin).not.toHaveBeenCalled();
    });
});

describe('remote cell edits', () => {
    it('applies a partner digit with its feedback and lets the fist-bump tracker see it', () => {
        const h = setup();
        const value = h.gameState.solution[h.emptyIndex];
        h.triggerUnitCelebration.mockReturnValue(true);

        h.route('cell-update', { index: h.emptyIndex, value, owner: 'guest', senderId: 'guest-player' });

        const patched = h.stateRef.current.gameState;
        expect(patched.board[h.emptyIndex]).toBe(value);
        expect(patched.cellOwners[h.emptyIndex]).toBe('guest');
        expect(h.clearPendingHint).toHaveBeenCalledWith(false);
        expect(h.clearHintsForCell).toHaveBeenCalledWith(h.emptyIndex);
        expect(h.playMoveSoundFeedback).toHaveBeenCalledWith(patched, h.emptyIndex, value, true);
        expect(h.handleRemoteCellSolveForFistBump).toHaveBeenCalledWith(expect.objectContaining({ index: h.emptyIndex, value }), patched, h.gameState.board);
        expect(h.persistSnapshotIfNeeded).toHaveBeenCalledWith(patched);
    });

    it('stays quiet when the partner repeats a digit that is already on the board', () => {
        const h = setup();
        const value = h.gameState.solution[h.emptyIndex];
        h.route('cell-update', { index: h.emptyIndex, value });
        h.playMoveSoundFeedback.mockClear();

        h.route('cell-update', { index: h.emptyIndex, value });

        expect(h.playMoveSoundFeedback).not.toHaveBeenCalled();
    });

    it('keeps the selection for note-only edits and releases it when the partner solves the puzzle', () => {
        const h = setup({ selectedIndex: 2, activeDigit: 4 });
        h.route('cell-update', { index: h.emptyIndex, value: null, notes: [1, 2] });
        expect(h.stateRef.current.gameState.notes[h.emptyIndex]).toEqual([1, 2]);
        expect(h.clearPendingHint).not.toHaveBeenCalled();
        expect(h.stateRef.current).toMatchObject({ selectedIndex: 2, activeDigit: 4 });

        const board = [...h.gameState.solution];
        board[h.emptyIndex] = 0;
        h.stateRef.current.gameState = { ...h.gameState, board, filledCount: 35 };
        h.route('cell-update', { index: h.emptyIndex, value: h.gameState.solution[h.emptyIndex] });

        expect(h.stateRef.current.gameState.status).toBe('solved');
        expect(h.stateRef.current).toMatchObject({ selectedIndex: null, activeDigit: null });
    });
});

describe('remote presence on the board', () => {
    it('tracks the host cursor and one cursor per guest', () => {
        const h = setup({ myRole: 'spectator', isSpectating: true });

        h.route('cursor', { senderId: 'host-player', role: 'host', index: 5 });
        h.route('cursor', { senderId: 'guest-a', role: 'guest', index: 7 });
        h.route('cursor', { senderId: 'guest-b', role: 'guest', index: 9 });
        h.route('cursor', { senderId: 'guest-a', role: 'guest', index: null });
        h.route('cursor', { senderId: 'local-player', role: 'guest', index: 3 });

        expect(h.setHostCursorIndex).toHaveBeenCalledExactlyOnceWith(5);
        expect([...h.cursors.guests]).toEqual([['guest-b', 9]]);
    });

    it('shows the host digit lock and retro mode to spectators only', () => {
        const spectator = setup({ myRole: 'spectator', isSpectating: true });
        spectator.route('active-digit', { senderId: 'host-player', digit: 4 });
        spectator.route('active-digit', { senderId: 'host-player', digit: null });
        spectator.route('retro-mode', { enabled: true });
        spectator.route('join-policy', { joinPolicy: 'auto' });
        expect(spectator.setRemoteActiveDigit.mock.calls).toEqual([[4], [null]]);
        expect(spectator.setRemoteRetroMode).toHaveBeenCalledExactlyOnceWith(true);
        expect(spectator.setHostJoinPolicy).toHaveBeenCalledExactlyOnceWith('auto');

        const guest = setup({ myRole: 'guest' });
        guest.route('active-digit', { senderId: 'host-player', digit: 4 });
        guest.route('retro-mode', { enabled: true });
        guest.route('join-policy', { joinPolicy: 'auto' });
        expect(guest.setRemoteActiveDigit).not.toHaveBeenCalled();
        expect(guest.setRemoteRetroMode).not.toHaveBeenCalled();
        expect(guest.setHostJoinPolicy).not.toHaveBeenCalled();
    });

    it('keeps spectator suggestions for empty cells and removes retracted ones', () => {
        const h = setup();
        const filledIndex = h.gameState.board.findIndex(value => value > 0);

        h.route('hint', { senderId: 'watcher-1', index: h.emptyIndex, value: 3 });
        h.route('hint', { senderId: 'watcher-2', index: filledIndex, value: 2 });
        h.route('hint', { senderId: 'watcher-3', index: h.emptyIndex });
        expect([...h.stateRef.current.hintsMap]).toEqual([
            ['watcher-1', { senderId: 'watcher-1', index: h.emptyIndex, value: 3 }],
            ['watcher-3', { senderId: 'watcher-3', index: h.emptyIndex, value: null }],
        ]);

        h.route('hint', { senderId: 'watcher-1', index: null });
        h.route('hint', { index: h.emptyIndex, value: 1 });
        expect([...h.stateRef.current.hintsMap.keys()]).toEqual(['watcher-3']);
    });

    it('mirrors partner hint highlights and their removal', () => {
        const h = setup();

        h.route('hint-highlight', { senderId: 'host-player', mode: 'preview', index: 4, contextEntries: [[4, 0], [5, 40]] });
        h.route('hint-highlight', { senderId: 'host-player', mode: 'solve', index: 6 });
        h.route('hint-highlight', { senderId: 'local-player', mode: 'solve', index: 8 });
        h.route('hint-highlight', { senderId: 'host-player', mode: 'clear' });

        expect(h.triggerHintHighlight.mock.calls).toEqual([
            [{ index: 4, contextDelays: new Map([[4, 0], [5, 40]]) }, 'preview'],
            [{ index: 6, contextDelays: new Map([[6, 0]]) }, 'solve'],
        ]);
        expect(h.clearHintHighlight).toHaveBeenCalledOnce();
    });

    it('forwards reactions and normalizes fist-bump phrases', () => {
        const h = setup();
        h.route('reaction', { emoji: '🔥' });
        h.route('fist-bump', { index: 3, value: 5 });
        expect(h.triggerFloatingReaction).toHaveBeenCalledExactlyOnceWith('🔥');
        expect(h.triggerFistBumpEffect).toHaveBeenCalledExactlyOnceWith({ index: 3, value: 5, phraseKey: 'fistBumpAwesome' });
    });
});

describe('snapshots from the room', () => {
    it('adopts a host sync with its hints, rematch decision and spectator visuals', () => {
        const h = setup({ myRole: 'spectator', isSpectating: true, selectedIndex: 80 });
        const next = createSudokuGame({ difficulty: 'easy', variant: '2x3' });
        const hintIndex = next.board.findIndex(value => value === 0);

        h.route('sync', {
            gameState: serializeGameState(next),
            rematchRequestedBy: 'guest',
            isRetroMode: true,
            hostCursorIndex: 7,
            hostActiveDigit: 3,
            hints: [['watcher-1', { senderId: 'watcher-1', index: hintIndex, value: 2 }]],
            hintPreview: { index: hintIndex, contextEntries: [[hintIndex, 0]] },
        });

        expect(h.stateRef.current.gameState.board).toEqual(next.board);
        expect(h.stateRef.current.selectedIndex).toBeNull();
        expect(h.stateRef.current.rematchRequestedBy).toBe('guest');
        expect([...h.stateRef.current.hintsMap.keys()]).toEqual(['watcher-1']);
        expect(h.setRemoteRetroMode).toHaveBeenCalledWith(true);
        expect(h.setHostCursorIndex).toHaveBeenCalledWith(7);
        expect(h.setRemoteActiveDigit).toHaveBeenCalledWith(3);
        expect(h.triggerHintHighlight).toHaveBeenCalledWith(
            { index: hintIndex, contextDelays: new Map([[hintIndex, 0]]) }, 'preview',
        );
        expect(h.persistSnapshotIfNeeded).toHaveBeenCalledWith(h.stateRef.current.gameState, 'guest', null);
    });

    it('keeps a valid selection and leaves player-only state alone for a guest', () => {
        const h = setup({ myRole: 'guest', selectedIndex: 4 });
        h.route('init', { gameState: serializeGameState(h.gameState), isRetroMode: true, hostActiveDigit: 3 });
        expect(h.stateRef.current.selectedIndex).toBe(4);
        expect(h.setRemoteRetroMode).not.toHaveBeenCalled();
        expect(h.setRemoteActiveDigit).not.toHaveBeenCalled();
        expect(h.updateSession).not.toHaveBeenCalled();
    });

    it('plays the night ghost only for a fresh swap', () => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date(2026, 10, 18, 0, 0, 2));
        const h = setup({ myRole: 'guest' });
        const nightGhost = { slot: '2026-11-18/00', axis: 'band', from: 0, direction: 1 };
        const payload = { gameState: serializeGameState(h.gameState), nightGhost };

        h.route('sync', { ...payload, sentAt: Date.now() - 6000 });
        expect(h.showNightGhost).not.toHaveBeenCalled();

        h.route('sync', { ...payload, sentAt: Date.now() - 1000 });
        expect(h.showNightGhost).toHaveBeenCalledExactlyOnceWith(nightGhost, h.stateRef.current.gameState);
        expect(h.clearPendingHint).toHaveBeenCalledWith(false);
        expect(h.clearHintHighlight).toHaveBeenCalledOnce();
        expect(h.clearUnitCelebration).toHaveBeenCalledOnce();
    });

    it('replaces the puzzle and everything tied to the old one when a rematch is accepted', () => {
        const h = setup({ myRole: 'guest', rematchRequestedBy: 'guest', selectedIndex: 3 });
        const next = createSudokuGame({ difficulty: 'easy', variant: '2x3' });
        const boardBackgroundId = boardCatalog.selected[0];
        const order = [];
        h.clearBoardInteraction.mockImplementation(() => order.push('clear'));
        h.persistSnapshotIfNeeded.mockImplementation(() => order.push('persist'));

        h.route('new-puzzle-accept', { gameState: serializeGameState(next), boardBackgroundId });

        const replaced = h.stateRef.current.gameState;
        expect(replaced.board).toEqual(next.board);
        expect(h.stateRef.current.boardBackground.id).toBe(boardBackgroundId);
        expect(order).toEqual(['clear', 'persist']);
        expect(h.clearUnitCelebration).toHaveBeenCalledOnce();
        expect(h.persistSnapshotIfNeeded).toHaveBeenCalledWith(replaced, null, boardBackgroundId);
        expect(h.syncLobbyProgress).toHaveBeenCalledWith(replaced);
        expect(h.announce).toHaveBeenCalledWith('New puzzle started.');
    });

    it('tells the other player about a rematch request but not the one who asked', () => {
        const h = setup({ myRole: 'host' });
        h.route('new-puzzle-request', { role: 'guest' });
        expect(h.showFeedback).toHaveBeenCalledExactlyOnceWith('Partner requested a new puzzle. Click Accept New Puzzle to confirm.');
        h.showFeedback.mockClear();

        h.route('new-puzzle-request', { role: 'host' });
        expect(h.stateRef.current.rematchRequestedBy).toBe('host');
        expect(h.showFeedback).not.toHaveBeenCalled();
    });

    it('lets an empty online host recover progress from a partner heartbeat, but not a different puzzle', () => {
        const h = setup({ myRole: 'host', mode: 'online' });
        const progressed = [...h.gameState.board];
        progressed[h.emptyIndex] = h.gameState.solution[h.emptyIndex];
        const remote = { ...serializeGameState(h.gameState), board: progressed };

        h.route('ping', { gameState: remote });
        expect(h.stateRef.current.gameState.board[h.emptyIndex]).toBe(progressed[h.emptyIndex]);

        const other = setup({ myRole: 'host', mode: 'online' });
        const original = other.stateRef.current.gameState;
        other.route('ping', { gameState: remote });
        expect(other.stateRef.current.gameState).toBe(original);
    });
});
