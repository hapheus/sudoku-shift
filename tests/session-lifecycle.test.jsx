import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSudokuGame, serializeGameState, setCellValue } from '../src/domain/sudoku-engine.js';
import { useOnlineSession } from '../src/hooks/useOnlineSession.js';
import {
    loadOnlineGameSnapshot,
    loadParticipantSession,
    loadSoloGameSnapshot,
    saveOnlineGameSnapshot,
    saveParticipantSession,
    saveSoloGameSnapshot,
} from '../src/services/online-state-storage.js';
import { liveBoardSetters, liveSetter } from './helpers/live-state.js';

vi.mock('../src/services/online-game-client.js', () => ({
    generateEventId: vi.fn(() => 'request-1'),
    generateGameId: vi.fn(() => 'new-room'),
    isValidGameId: vi.fn((id) => typeof id === 'string' && id.length >= 3),
    OnlineGameClient: class MockOnlineGameClient {
        constructor({ onConnectionChange }) {
            this.clientId = 'local-player';
            this.onConnectionChange = onConnectionChange;
            this.client = { connect: vi.fn() };
            this.currentGameId = null;
            this.gameChannel = null;
            this.lobbyChannel = null;
            this.hostedLobbyMeta = null;
            this.joinGameChannel = vi.fn((gameId) => {
                this.currentGameId = gameId;
                this.gameChannel = {};
            });
            this.leaveGameChannel = vi.fn(() => {
                this.currentGameId = null;
                this.gameChannel = null;
            });
            this.joinLobby = vi.fn((options = {}) => {
                this.lobbyChannel = {};
                this.hostedLobbyMeta = options.gameId ? { game_id: options.gameId } : null;
            });
            this.leaveLobby = vi.fn(() => {
                this.lobbyChannel = null;
                this.hostedLobbyMeta = null;
            });
            this.members = null;
            this.getGameMembers = vi.fn(() => this.members);
            for (const name of ['broadcastGameEvent', 'broadcastLobbyUpdate', 'updateGameJoinPolicy', 'updatePlayerName', 'disconnect', 'suspend', 'resume']) {
                this[name] = vi.fn();
            }
        }
    },
}));

const SOLO_ROUTE = { initialMode: 'solo', initialWatch: false, initialGameId: null };
const host = { id: 'host-player', role: 'host', serverClientId: 'sc-host' };
const liveHostSource = { replayed: false, role: 'host', serverClientId: host.serverClientId };
const guest = { id: 'guest-player', role: 'guest' };

function setup({ route = SOLO_ROUTE, session = {}, props = {} } = {}) {
    const stateRef = { current: {
        navTab: 'play', isPlayingGame: false, mode: 'solo', isSpectating: false, onlineGameId: null,
        myRole: null, rematchRequestedBy: null, difficulty: 'easy', variant: '2x3', playerName: 'Tester',
        joinPolicy: 'confirm', gameState: createSudokuGame({ difficulty: 'easy', variant: '2x3' }),
        boardBackground: null, currentMembers: [], hintsMap: new Map(), selectedIndex: null, activeDigit: null,
        incomingJoinRequests: [], pendingJoinRequest: null, pendingHint: null, activeLobbyRooms: [], messages: {},
        ...session,
    } };
    const onlineClientRef = { current: null };
    const cursors = { guests: new Map([['guest-player', 4]]) };
    const ticTacToe = {
        reset: vi.fn(), update: vi.fn(), onEvent: vi.fn(), onMembersChange: vi.fn(), onHostLeave: vi.fn(),
        challengeRef: { current: { triggered: false, shifts: [], game: null } },
    };
    const mocks = Object.fromEntries([
        'setConnectionStatus', 'setDifficulty', 'setVariant', 'setSpectatedGameMode', 'setHostCursorIndex',
        'setRemoteActiveDigit', 'setNotesMode', 'setHostJoinPolicy', 'setIncomingJoinRequests',
        'setPendingJoinRequest', 'setRemoteRetroMode', 'clearBoardInteraction', 'triggerHintHighlight',
        'clearHintHighlight', 'clearUnitCelebration', 'clearPendingHint', 'triggerUnitCelebration',
        'playMoveSoundFeedback', 'triggerFloatingReaction', 'announce', 'showFeedback',
    ].map(name => [name, vi.fn()]));
    const hookProps = {
        initialRoute: route,
        playerName: 'Tester',
        joinPolicy: 'confirm',
        hostJoinPolicy: 'confirm',
        stateRef,
        onlineClientRef,
        pendingJoinTimerRef: { current: null },
        updateSession: vi.fn(patch => Object.assign(stateRef.current, patch)),
        setGuestCursors: vi.fn((update) => { cursors.guests = update(cursors.guests); }),
        setActiveLobbyRooms: liveSetter(stateRef, 'activeLobbyRooms'),
        ticTacToe,
        ...mocks,
        ...liveBoardSetters(stateRef),
        ...props,
    };
    const view = renderHook(currentProps => useOnlineSession(currentProps), { initialProps: hookProps });
    const client = onlineClientRef.current;
    const lastRoomCallbacks = () => client.joinGameChannel.mock.calls.at(-1)[1];
    return { ...hookProps, ...view, api: view.result, stateRef, client, cursors, ticTacToe, lastRoomCallbacks };
}

function withProgress(game) {
    const index = game.board.findIndex(value => value === 0);
    return setCellValue(game, index, game.solution[index]);
}

beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    window.history.replaceState({}, '', '/');
});

afterEach(() => vi.useRealTimers());

describe('solo start and restore', () => {
    it('restores the saved puzzle with its room and preferences without opening a room', () => {
        const saved = withProgress(createSudokuGame({ difficulty: 'easy', variant: '2x3' }));
        saveSoloGameSnapshot(saved, 'saved-room', null);

        const h = setup({ session: { difficulty: 'hard', variant: '3x3' } });

        expect(h.stateRef.current.gameState.board).toEqual(saved.board);
        expect(h.stateRef.current).toMatchObject({ mode: 'solo', myRole: 'host', onlineGameId: 'saved-room', isSpectating: false });
        expect(h.setDifficulty).toHaveBeenCalledWith('easy');
        expect(h.setVariant).toHaveBeenCalledWith('2x3');
        expect(localStorage.getItem('sudoku_variant')).toBe('2x3');
        expect(h.client.joinGameChannel).not.toHaveBeenCalled();
        expect(h.announce).toHaveBeenCalledWith('Resumed 2×3 easy Solo puzzle.');
        expect(h.ticTacToe.reset).not.toHaveBeenCalled();
    });

    it('hosts a new room for a fresh puzzle and clears what belonged to the previous one', () => {
        const h = setup({ session: { currentMembers: [{ id: 'old-watcher', role: 'spectator' }], incomingJoinRequests: [{ requestId: 'r', requesterId: 'g', gameId: 'old' }] } });
        h.clearBoardInteraction.mockClear();

        act(() => h.api.current.startNewSoloGame());

        const game = h.stateRef.current.gameState;
        expect(h.stateRef.current).toMatchObject({ onlineGameId: 'new-room', currentMembers: [], incomingJoinRequests: [] });
        expect(h.clearBoardInteraction).toHaveBeenCalledOnce();
        expect(h.setNotesMode).toHaveBeenLastCalledWith(false);
        expect(h.ticTacToe.reset).toHaveBeenCalledOnce();
        expect(loadSoloGameSnapshot()).toMatchObject({ roomId: 'new-room' });
        expect(h.client.joinGameChannel).toHaveBeenCalledWith('new-room', expect.objectContaining({ role: 'host', gameMode: 'solo', joinPolicy: 'confirm' }));
        expect(h.client.joinLobby).toHaveBeenCalledWith(expect.objectContaining({
            gameId: 'new-room', gameMode: 'solo', hasGuest: false, totalCells: 36, filledCount: game.filledCount, hostName: 'Tester',
        }));
        expect(h.client.broadcastGameEvent).not.toHaveBeenCalled();
    });

    it('keeps an occupied room and hands the new puzzle to the people in it', () => {
        const h = setup();
        act(() => h.api.current.startNewSoloGame());
        act(() => h.updateSession({ isPlayingGame: true }));
        h.client.members = [{ id: 'local-player', role: 'host' }, guest];
        act(() => h.lastRoomCallbacks().onPresenceChange(h.client.members));
        h.client.joinGameChannel.mockClear();
        h.client.broadcastGameEvent.mockClear();
        const previous = h.stateRef.current.gameState;

        act(() => h.api.current.startNewSoloGame('easy', '2x3'));

        const next = h.stateRef.current.gameState;
        expect(next).not.toBe(previous);
        expect(h.stateRef.current.onlineGameId).toBe('new-room');
        expect(h.stateRef.current.currentMembers).toEqual(h.client.members);
        expect(h.client.joinGameChannel).not.toHaveBeenCalled();
        expect(h.client.broadcastGameEvent).toHaveBeenCalledWith('new-room', 'new-puzzle-accept', {
            gameState: serializeGameState(next), boardBackgroundId: h.stateRef.current.boardBackground.id,
        });
        expect(h.client.broadcastLobbyUpdate).toHaveBeenLastCalledWith(
            'new-room', 'in_progress', next.filledCount, 'easy', 'online',
            expect.objectContaining({ hasGuest: true, totalCells: 36 }),
        );
    });
});

describe('persistence and lobby publication', () => {
    it('stores solo progress locally and shared progress per room', () => {
        const h = setup();
        const game = h.stateRef.current.gameState;
        localStorage.clear();

        act(() => h.api.current.persistSnapshotIfNeeded(game));
        expect(loadSoloGameSnapshot().roomId).toBe('new-room');
        expect(loadOnlineGameSnapshot('new-room')).toBeNull();

        act(() => h.updateSession({ mode: 'online', rematchRequestedBy: 'guest' }));
        localStorage.clear();
        act(() => h.api.current.persistSnapshotIfNeeded(game));
        expect(loadSoloGameSnapshot()).toBeNull();
        expect(loadOnlineGameSnapshot('new-room').rematchRequestedBy).toBe('guest');
    });

    it('publishes lobby progress only for a host who is playing', () => {
        const h = setup();
        act(() => h.api.current.syncLobbyProgress());
        expect(h.client.broadcastLobbyUpdate).not.toHaveBeenCalled();

        act(() => h.updateSession({ isPlayingGame: true }));
        h.ticTacToe.challengeRef.current.game = { board: [] };
        act(() => h.api.current.syncLobbyProgress());
        expect(h.client.broadcastLobbyUpdate).toHaveBeenCalledExactlyOnceWith(
            'new-room', 'in_progress', h.stateRef.current.gameState.filledCount, 'easy', 'solo',
            { variant: '2x3', totalCells: 36, hasGuest: false, joinPolicy: 'confirm', ticTacToe: true, hostName: 'Tester', elapsedSeconds: 0 },
        );

        act(() => h.updateSession({ myRole: 'guest' }));
        act(() => h.api.current.syncLobbyProgress());
        expect(h.client.broadcastLobbyUpdate).toHaveBeenCalledOnce();
    });

    it('applies a changed join policy to the room and answers everyone still waiting', () => {
        const h = setup({ session: { isPlayingGame: true } });
        act(() => h.updateSession({ myRole: 'host' }));
        h.stateRef.current.incomingJoinRequests = [{ gameId: 'new-room', requestId: 'r-1', requesterId: 'g-1' }];

        h.rerender({ ...h, joinPolicy: 'auto' });

        expect(h.client.updateGameJoinPolicy).toHaveBeenLastCalledWith('auto');
        expect(h.client.broadcastGameEvent).toHaveBeenCalledWith('new-room', 'join-response', {
            requestId: 'r-1', requesterId: 'g-1', accepted: true, reason: undefined,
        });
        expect(h.stateRef.current.incomingJoinRequests).toEqual([]);
    });

    it('forwards a changed player name and reconnects on request', () => {
        const h = setup();
        h.rerender({ ...h, playerName: 'Renamed' });
        expect(h.client.updatePlayerName).toHaveBeenLastCalledWith('Renamed');

        act(() => h.api.current.handleReconnect());
        expect(h.client.client.connect).toHaveBeenCalledOnce();
        expect(h.showFeedback).toHaveBeenCalledWith('Reconnecting to live server...');
    });
});

describe('watch directory', () => {
    it('keeps the list of live rooms in step with lobby events', () => {
        const h = setup({ route: { initialMode: 'watch', initialWatch: false, initialGameId: null } });
        const lobby = h.client.joinLobby.mock.calls.at(-1)[0];
        const roomA = { id: 'conn-a', game_id: 'room-a', status: 'in_progress', filled_count: 10 };
        const roomB = { id: 'conn-b', game_id: 'room-b', status: 'in_progress' };

        act(() => lobby.onLobbyPresenceChange([roomA]));
        act(() => lobby.onLobbyMemberJoin(roomB));
        act(() => lobby.onLobbyMemberJoin({ ...roomA, filled_count: 12 }));
        act(() => lobby.onLobbyUpdate({ game_id: 'room-b', filled_count: 20 }));
        act(() => lobby.onLobbyUpdate({ game_id: 'room-c', status: 'in_progress' }));
        expect(h.stateRef.current.activeLobbyRooms).toEqual([
            { ...roomA, filled_count: 12 }, { ...roomB, filled_count: 20 }, { game_id: 'room-c', status: 'in_progress' },
        ]);

        act(() => lobby.onLobbyUpdate({ game_id: 'room-c', status: 'solved' }));
        act(() => lobby.onLobbyMemberLeave({ id: 'conn-a', game_id: 'room-a' }));
        act(() => lobby.onLobbyPresenceChange(null));
        expect(h.stateRef.current.activeLobbyRooms).toEqual([]);
    });
});

describe('spectating', () => {
    it('waits for a live host and board, then follows updated host settings', () => {
        const cached = withProgress(createSudokuGame({ difficulty: 'easy', variant: '2x3' }));
        saveOnlineGameSnapshot('room-live', cached, 'guest', null);
        const h = setup({
            route: { initialMode: 'watch', initialWatch: true, initialGameId: 'room-live' },
            session: { rematchRequestedBy: 'host', activeLobbyRooms: [{ game_id: 'room-live', join_policy: 'auto' }] },
        });
        const callbacks = h.lastRoomCallbacks();
        const initial = h.stateRef.current.gameState;
        expect(h.api.current.gameLinkStatus).toBe('verifying');
        expect(h.stateRef.current.isSpectating).toBe(false);
        act(() => callbacks.onEvent('sync', { gameState: serializeGameState(cached) }, { ...liveHostSource, replayed: true }));
        expect(h.stateRef.current.gameState).toBe(initial);
        const live = createSudokuGame({ difficulty: 'easy', variant: '2x3' });
        // A live sync may arrive before the full presence snapshot.
        act(() => callbacks.onEvent('sync', { gameState: serializeGameState(live) }, liveHostSource));
        expect(h.api.current.gameLinkStatus).toBe('verifying');
        h.client.members = [{ ...host, game_mode: 'online', join_policy: 'auto' }];
        act(() => callbacks.onPresenceChange(h.client.members));
        expect(h.api.current.gameLinkStatus).toBe('idle');
        expect(h.stateRef.current).toMatchObject({ navTab: 'watch', mode: 'watch', isSpectating: true, onlineGameId: 'room-live', myRole: 'spectator' });
        expect(h.stateRef.current.gameState.board).toEqual(live.board);
        expect(h.setHostJoinPolicy).toHaveBeenLastCalledWith('auto');
        expect(window.location.pathname + window.location.search).toBe('/games/room-live?watch=1');

        h.client.members = [{ ...host, game_mode: 'online', join_policy: 'disabled' }];
        act(() => callbacks.onPresenceChange(h.client.members));
        expect(h.setSpectatedGameMode).toHaveBeenLastCalledWith('online');
        expect(h.setHostJoinPolicy).toHaveBeenLastCalledWith('disabled');
        expect(h.stateRef.current.currentMembers).toEqual(h.client.members);
    });

    it('rejects recovered history without a live host, even for watch links', () => {
        vi.useFakeTimers();
        const h = setup({ route: { initialMode: 'watch', initialWatch: true, initialGameId: 'room-live' } });
        const callbacks = h.lastRoomCallbacks();
        const initial = h.stateRef.current.gameState;
        const cached = createSudokuGame({ difficulty: 'hard' });
        act(() => callbacks.onEvent('sync', { gameState: serializeGameState(cached) }, { ...liveHostSource, replayed: true }));
        act(() => callbacks.onPresenceChange([]));
        act(() => vi.advanceTimersByTime(1300));
        expect(h.api.current.gameLinkStatus).toBe('ended');
        expect(h.stateRef.current.gameState).toBe(initial);
        expect(h.client.leaveGameChannel).toHaveBeenCalled();
    });

    it('cancels verification and returns to a saved solo puzzle from any tab', () => {
        vi.useFakeTimers();
        const saved = createSudokuGame({ difficulty: 'easy' });
        saveSoloGameSnapshot(saved, 'solo-room');
        const h = setup({ route: { initialMode: 'watch', initialWatch: true, initialGameId: 'room-live' } });
        const callbacks = h.lastRoomCallbacks();
        act(() => h.api.current.dismissEndedGameLink('settings'));
        act(() => {
            callbacks.onPresenceChange([{ ...host, join_policy: 'auto' }]);
            callbacks.onEvent('sync', { gameState: serializeGameState(createSudokuGame({ difficulty: 'hard' })) }, liveHostSource);
            vi.advanceTimersByTime(9000);
        });
        expect(h.api.current.gameLinkStatus).toBe('idle');
        expect(h.stateRef.current).toMatchObject({ navTab: 'settings', mode: 'solo', onlineGameId: 'solo-room', hasStartedPuzzle: true });
        expect(h.stateRef.current.gameState.board).toEqual(saved.board);
    });

    it('refuses rooms that are invalid or need a newer app version', () => {
        const h = setup({ session: { activeLobbyRooms: [{ game_id: 'room-future', protocolVersion: 99, minProtocolVersion: 99 }] } });
        h.client.joinGameChannel.mockClear();

        act(() => h.api.current.spectateGame('x'));
        act(() => h.api.current.spectateGame('room-future'));
        act(() => h.api.current.joinWatchGame('room-future'));

        expect(h.client.joinGameChannel).not.toHaveBeenCalled();
        expect(h.stateRef.current.isSpectating).toBe(false);
        expect(h.showFeedback).toHaveBeenCalledTimes(2);
        expect(h.showFeedback).toHaveBeenLastCalledWith(expect.stringContaining('newer version'));
    });
});

describe('joining a watched game', () => {
    it('does not ask a host who has closed the room', () => {
        const h = setup({ session: { activeLobbyRooms: [{ game_id: 'room-live', join_policy: 'disabled' }] } });
        act(() => h.api.current.joinWatchGame('room-live'));
        expect(h.showFeedback).toHaveBeenCalledWith('The host does not allow joins right now.');
        expect(h.stateRef.current.pendingJoinRequest).toBeNull();
        expect(h.client.joinGameChannel).not.toHaveBeenCalled();
    });

    it('enters an open room directly as guest with the cached board', () => {
        const cached = withProgress(createSudokuGame({ difficulty: 'easy', variant: '2x3' }));
        saveOnlineGameSnapshot('room-live', cached, 'host', null);
        const h = setup();
        h.clearBoardInteraction.mockClear();

        act(() => h.api.current.joinWatchGame('room-live', 'auto'));

        expect(h.stateRef.current).toMatchObject({
            navTab: 'play', isPlayingGame: true, mode: 'online', myRole: 'guest', isSpectating: false, onlineGameId: 'room-live',
        });
        expect(h.stateRef.current.gameState.board).toEqual(cached.board);
        expect(h.clearBoardInteraction).toHaveBeenCalledOnce();
        expect(loadParticipantSession('room-live')).toEqual(expect.objectContaining({ role: 'guest' }));
        expect(window.location.pathname).toBe('/games/room-live');
        expect(h.client.leaveLobby).toHaveBeenCalled();
        expect(h.client.joinGameChannel).toHaveBeenLastCalledWith('room-live', expect.objectContaining({ role: 'guest', gameMode: 'online' }));
        expect(h.client.joinLobby).not.toHaveBeenCalledWith(expect.objectContaining({ gameId: 'room-live' }));
        expect(h.showFeedback).toHaveBeenLastCalledWith('Joined live match as co-op partner!');
    });

    it('asks the host once, then enters when the request is approved', () => {
        const h = setup();

        act(() => h.api.current.joinWatchGame('room-live'));
        act(() => h.api.current.joinWatchGame('room-live'));

        expect(h.stateRef.current.pendingJoinRequest).toMatchObject({ gameId: 'room-live', requestId: 'request-1', fromSpectating: false });
        expect(h.client.joinGameChannel).toHaveBeenCalledOnce();
        expect(h.showFeedback).toHaveBeenLastCalledWith('Waiting for host approval...');
        const room = h.lastRoomCallbacks();
        expect(room.role).toBe('spectator');
        expect(h.client.broadcastGameEvent).not.toHaveBeenCalled();

        act(() => room.onSubscribed());
        expect(h.client.broadcastGameEvent).toHaveBeenCalledExactlyOnceWith('room-live', 'join-request', {
            requestId: 'request-1', requesterId: 'local-player', requesterName: 'Tester',
        });

        act(() => room.onEvent('join-response', { requestId: 'request-1', requesterId: 'local-player', accepted: true }));
        expect(h.stateRef.current).toMatchObject({ myRole: 'guest', mode: 'online', pendingJoinRequest: null });
        expect(h.pendingJoinTimerRef.current).toBeNull();
    });

    it.each([
        ['disabled', 'The host does not allow joins right now.'],
        ['solved', 'Puzzle is already solved.'],
        [undefined, 'Host declined your join request.'],
    ])('returns to the directory when the host answers %s', (reason, feedback) => {
        const h = setup();
        act(() => h.api.current.joinWatchGame('room-live'));
        const room = h.lastRoomCallbacks();

        act(() => room.onEvent('join-response', { requestId: 'request-1', requesterId: 'local-player', accepted: false, reason }));

        expect(h.client.leaveGameChannel).toHaveBeenCalledOnce();
        expect(h.client.joinLobby).toHaveBeenLastCalledWith(expect.objectContaining({ onLobbyPresenceChange: expect.any(Function) }));
        expect(h.showFeedback).toHaveBeenLastCalledWith(feedback);
        expect(h.stateRef.current.myRole).not.toBe('guest');
    });

    it('gives up after thirty seconds without an answer', () => {
        vi.useFakeTimers();
        const h = setup();
        act(() => h.api.current.joinWatchGame('room-live'));

        act(() => vi.advanceTimersByTime(29_999));
        expect(h.stateRef.current.pendingJoinRequest).not.toBeNull();
        act(() => vi.advanceTimersByTime(1));

        expect(h.stateRef.current.pendingJoinRequest).toBeNull();
        expect(h.client.broadcastGameEvent).toHaveBeenLastCalledWith('room-live', 'join-cancel', { requestId: 'request-1', requesterId: 'local-player' });
        expect(h.client.leaveGameChannel).toHaveBeenCalledOnce();
        expect(h.showFeedback).toHaveBeenLastCalledWith('No response from the host. Try again later.');
    });

    it('stays in the spectated room while asking and after cancelling', () => {
        const h = setup({ route: { initialMode: 'watch', initialWatch: true, initialGameId: 'room-live' } });
        const callbacks = h.lastRoomCallbacks();
        const watched = h.stateRef.current.gameState;
        act(() => {
            callbacks.onPresenceChange([{ ...host, join_policy: 'confirm' }]);
            callbacks.onEvent('sync', { gameState: serializeGameState(watched) }, liveHostSource);
        });
        h.client.joinGameChannel.mockClear();

        act(() => h.api.current.joinWatchGame('room-live'));

        expect(h.client.joinGameChannel).not.toHaveBeenCalled();
        expect(h.client.broadcastGameEvent).toHaveBeenCalledWith('room-live', 'join-request', expect.objectContaining({ requestId: 'request-1' }));
        expect(h.stateRef.current.pendingJoinRequest).toMatchObject({ fromSpectating: true, gameStateSnapshot: h.stateRef.current.gameState });

        act(() => h.api.current.cancelPendingJoinRequest());
        act(() => h.api.current.cancelPendingJoinRequest());

        expect(h.client.broadcastGameEvent.mock.calls.filter(([, type]) => type === 'join-cancel')).toHaveLength(1);
        expect(h.client.leaveGameChannel).not.toHaveBeenCalled();
        expect(h.stateRef.current.isSpectating).toBe(true);
    });

    it('leaves a room it only entered to ask when the request is cancelled', () => {
        const h = setup();
        act(() => h.api.current.joinWatchGame('room-live'));
        act(() => h.api.current.cancelPendingJoinRequest());
        expect(h.client.leaveGameChannel).toHaveBeenCalledOnce();
        expect(h.client.joinLobby).toHaveBeenLastCalledWith(expect.objectContaining({ onLobbyUpdate: expect.any(Function) }));
    });
});

describe('room membership', () => {
    function hostedRoom() {
        const h = setup();
        act(() => h.api.current.startNewSoloGame());
        act(() => h.updateSession({ isPlayingGame: true }));
        h.client.broadcastGameEvent.mockClear();
        return h;
    }

    it('welcomes a guest, drops their pending request and sends them the board', () => {
        const h = hostedRoom();
        h.stateRef.current.incomingJoinRequests = [
            { gameId: 'new-room', requestId: 'r-1', requesterId: 'guest-player' },
            { gameId: 'new-room', requestId: 'r-2', requesterId: 'other-player' },
        ];
        h.client.members = [{ id: 'local-player', role: 'host' }, guest];

        act(() => h.lastRoomCallbacks().onMemberJoin(guest));

        expect(h.stateRef.current.currentMembers).toEqual(h.client.members);
        expect(h.stateRef.current.incomingJoinRequests.map(request => request.requestId)).toEqual(['r-2']);
        expect(h.showFeedback).toHaveBeenCalledWith('A partner joined your game!');
        expect(h.stateRef.current.gameState.wasMultiplayer).toBe(true);
        expect(h.client.broadcastGameEvent).toHaveBeenCalledWith('new-room', 'sync', expect.objectContaining({
            gameState: serializeGameState(h.stateRef.current.gameState), rematchRequestedBy: null,
        }));
        expect(h.ticTacToe.onMembersChange).toHaveBeenLastCalledWith(h.client.members);
    });

    it('forgets a departed guest together with their cursor, hint and rematch request', () => {
        const h = hostedRoom();
        h.client.members = [{ id: 'local-player', role: 'host' }, guest];
        act(() => h.lastRoomCallbacks().onMemberJoin(guest));
        act(() => {
            h.updateSession({ rematchRequestedBy: 'guest' });
            h.setHintsMap(new Map([['guest-player', { senderId: 'guest-player', index: 1, value: 2 }]]));
        });
        h.client.members = [{ id: 'local-player', role: 'host' }];

        act(() => h.lastRoomCallbacks().onMemberLeave(guest));

        expect(h.stateRef.current.currentMembers).toEqual(h.client.members);
        expect(h.stateRef.current.rematchRequestedBy).toBeNull();
        expect(loadOnlineGameSnapshot('new-room').rematchRequestedBy).toBeNull();
        expect(h.cursors.guests.has('guest-player')).toBe(false);
        expect(h.stateRef.current.hintsMap.size).toBe(0);
        expect(h.ticTacToe.onHostLeave).not.toHaveBeenCalled();
    });

    it('clears the host cursor for a guest whose host left', () => {
        const h = setup();
        act(() => h.api.current.joinWatchGame('room-live', 'auto'));
        act(() => h.setCurrentMembers([host, { id: 'local-player', role: 'guest' }]));

        act(() => h.lastRoomCallbacks().onMemberLeave(host));

        expect(h.stateRef.current.currentMembers).toEqual([{ id: 'local-player', role: 'guest' }]);
        expect(h.ticTacToe.onHostLeave).toHaveBeenCalledOnce();
        expect(h.setHostCursorIndex).toHaveBeenLastCalledWith(null);
        expect(h.setRemoteActiveDigit).toHaveBeenLastCalledWith(null);
    });

    it('keeps mini-game traffic away from the board and resets the mini-game on a rematch', () => {
        const h = hostedRoom();
        const room = h.lastRoomCallbacks();
        const board = h.stateRef.current.gameState;

        act(() => room.onEvent('tic-tac-toe-move', { playerId: 'guest-player', index: 4 }));
        expect(h.ticTacToe.onEvent).toHaveBeenCalledExactlyOnceWith('tic-tac-toe-move', { playerId: 'guest-player', index: 4 });
        expect(h.stateRef.current.gameState).toBe(board);

        h.ticTacToe.reset.mockClear();
        act(() => room.onEvent('new-puzzle-accept', { gameState: serializeGameState(createSudokuGame({ difficulty: 'easy', variant: '2x3' })) }));
        expect(h.ticTacToe.reset).toHaveBeenCalledOnce();
        expect(h.stateRef.current.gameState).not.toBe(board);

        act(() => room.onEvent('cursor', { role: 'spectator', index: 1 }));
        act(() => room.onEvent('unknown', {}));
        expect(h.setHostCursorIndex).not.toHaveBeenCalled();
    });
});

describe('opening a shared game link', () => {
    const route = { initialMode: 'online', initialWatch: false, initialGameId: 'room-live' };

    it('returns a known participant to their seat with the cached board', () => {
        const cached = withProgress(createSudokuGame({ difficulty: 'easy', variant: '2x3' }));
        saveOnlineGameSnapshot('room-live', cached, 'host', null);
        saveParticipantSession('room-live', 'host');

        const h = setup({ route });

        expect(h.stateRef.current).toMatchObject({ myRole: 'host', mode: 'online', isPlayingGame: true, rematchRequestedBy: 'host' });
        expect(h.stateRef.current.gameState.board).toEqual(cached.board);
        expect(h.client.joinGameChannel).toHaveBeenCalledWith('room-live', expect.objectContaining({ role: 'host' }));
        expect(h.client.joinLobby).toHaveBeenCalledWith(expect.objectContaining({ gameId: 'room-live', gameMode: 'online', filledCount: cached.filledCount }));
    });

    it('seats a newcomer as guest when the host accepts everyone', () => {
        const h = setup({ route });
        expect(h.stateRef.current.myRole).toBe('spectator');
        h.client.members = [{ ...host, join_policy: 'auto' }];

        act(() => {
            h.lastRoomCallbacks().onPresenceChange(h.client.members);
            h.lastRoomCallbacks().onEvent('sync', { gameState: serializeGameState(h.stateRef.current.gameState) }, liveHostSource);
        });

        expect(h.stateRef.current).toMatchObject({ myRole: 'guest', mode: 'online', isPlayingGame: true });
        expect(loadParticipantSession('room-live')).toEqual(expect.objectContaining({ role: 'guest' }));
        expect(h.client.joinGameChannel).toHaveBeenLastCalledWith('room-live', expect.objectContaining({ role: 'guest' }));
    });

    it('does not resume a cached guest until a snapshot from the current host arrives', () => {
        const cached = withProgress(createSudokuGame({ difficulty: 'easy' }));
        saveOnlineGameSnapshot('room-live', cached);
        saveParticipantSession('room-live', 'guest');
        const h = setup({ route });
        const callbacks = h.lastRoomCallbacks();
        const initial = h.stateRef.current.gameState;
        act(() => callbacks.onPresenceChange([{ ...host, join_policy: 'confirm' }]));
        act(() => {
            callbacks.onEvent('sync', { gameState: serializeGameState(cached) }, { ...liveHostSource, replayed: true });
            callbacks.onEvent('sync', { gameState: serializeGameState(cached) }, { ...liveHostSource, serverClientId: 'old-host-connection' });
        });
        expect(h.api.current.gameLinkStatus).toBe('verifying');
        expect(h.stateRef.current.gameState).toBe(initial);
        expect(h.client.joinGameChannel).toHaveBeenCalledOnce();

        const live = createSudokuGame({ difficulty: 'easy' });
        act(() => callbacks.onEvent('sync', { gameState: serializeGameState(live) }, liveHostSource));
        expect(h.api.current.gameLinkStatus).toBe('idle');
        expect(h.stateRef.current).toMatchObject({ myRole: 'guest', mode: 'online', isPlayingGame: true });
        expect(h.stateRef.current.gameState.board).toEqual(live.board);
    });

    it('lets a newcomer watch when the host confirms joins', () => {
        const h = setup({ route });
        h.client.members = [{ ...host, join_policy: 'confirm' }];

        act(() => {
            h.lastRoomCallbacks().onPresenceChange(null);
            h.lastRoomCallbacks().onEvent('sync', { gameState: serializeGameState(h.stateRef.current.gameState) }, liveHostSource);
        });

        expect(h.stateRef.current).toMatchObject({ myRole: 'spectator', mode: 'watch', isSpectating: true, navTab: 'watch' });
        expect(h.setHostJoinPolicy).toHaveBeenLastCalledWith('confirm');
        expect(window.location.search).toBe('?watch=1');
        expect(h.announce).toHaveBeenLastCalledWith('Joined live match as spectator. Tap Join Game to request co-op.');
        expect(loadParticipantSession('room-live')).toBeNull();
    });
});
