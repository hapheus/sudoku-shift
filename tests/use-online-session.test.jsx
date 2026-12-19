import { clearPendingJoinState, respondToQueuedJoinRequests } from '../src/services/join-transitions.js';
import { useNavigationAndSetup } from '../src/hooks/useNavigationAndSetup.js';
import { createSudokuGame } from '../src/domain/sudoku-engine.js';
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
    useOnlineSession,
} from '../src/hooks/useOnlineSession.js';
import { liveBoardSetters, liveSetter } from './helpers/live-state.js';

vi.mock('../src/services/online-game-client.js', () => ({
    generateEventId: vi.fn(() => 'evt-1'),
    generateGameId: vi.fn(() => 'game-new-1'),
    isValidGameId: vi.fn((id) => Boolean(id && id.length >= 3)),
    OnlineGameClient: class MockOnlineGameClient {
        constructor({ onConnectionChange }) {
            this.clientId = 'client-1';
            this.onConnectionChange = onConnectionChange;
            this.client = { connect: vi.fn() };
            this.joinLobby = vi.fn();
            this.leaveLobby = vi.fn();
            this.joinGameChannel = vi.fn();
            this.leaveGameChannel = vi.fn();
            this.broadcastGameEvent = vi.fn();
            this.broadcastLobbyUpdate = vi.fn();
            this.updateGameJoinPolicy = vi.fn();
            this.disconnect = vi.fn();
            this.suspend = vi.fn();
            this.resume = vi.fn();
            this.getGameMembers = vi.fn(() => []);
        }
    },
}));

describe('useOnlineSession', () => {
    beforeEach(() => {
        localStorage.clear();
        vi.clearAllMocks();
    });

    it('respondToQueuedJoinRequests clears incoming requests and broadcasts responses', () => {
        const broadcastGameEvent = vi.fn();
        const setIncomingJoinRequests = vi.fn();
        const stateRef = {
            current: {
                incomingJoinRequests: [
                    { gameId: 'room-1', requestId: 'req-1', requesterId: 'guest-1' },
                    { gameId: 'room-1', requestId: 'req-2', requesterId: 'guest-2' },
                ],
            },
        };
        const onlineClientRef = { current: { broadcastGameEvent } };

        respondToQueuedJoinRequests({
            stateRef,
            onlineClientRef,
            setIncomingJoinRequests,
            accepted: false,
            reason: 'declined',
        });

        expect(setIncomingJoinRequests).toHaveBeenCalledWith([]);
        expect(stateRef.current.incomingJoinRequests).toEqual([]);
        expect(broadcastGameEvent).toHaveBeenCalledTimes(2);
        expect(broadcastGameEvent).toHaveBeenCalledWith('room-1', 'join-response', {
            requestId: 'req-1',
            requesterId: 'guest-1',
            accepted: false,
            reason: 'declined',
        });
    });

    it('clearPendingJoinState clears timer, resets pending request, and sends join-cancel', () => {
        const timer = setTimeout(() => {}, 10000);
        const pendingJoinTimerRef = { current: timer };
        const setPendingJoinRequest = vi.fn();
        const broadcastGameEvent = vi.fn();
        const stateRef = {
            current: {
                pendingJoinRequest: { gameId: 'room-2', requestId: 'req-9', fromSpectating: false },
            },
        };
        const onlineClientRef = { current: { clientId: 'c-9', broadcastGameEvent } };

        const cleared = clearPendingJoinState({
            pendingJoinTimerRef,
            stateRef,
            onlineClientRef,
            setPendingJoinRequest,
        });

        expect(cleared).toEqual({ gameId: 'room-2', requestId: 'req-9', fromSpectating: false });
        expect(pendingJoinTimerRef.current).toBeNull();
        expect(stateRef.current.pendingJoinRequest).toBeNull();
        expect(setPendingJoinRequest).toHaveBeenCalledWith(null);
        expect(broadcastGameEvent).toHaveBeenCalledWith('room-2', 'join-cancel', {
            requestId: 'req-9',
            requesterId: 'c-9',
        });
    });

    it('boots OnlineGameClient and handles reconnect and join responses', () => {
        const stateRef = {
            current: {
                navTab: 'play',
                isPlayingGame: true,
                mode: 'solo',
                difficulty: 'easy',
                variant: '9x9',
                isSpectating: false,
                onlineGameId: 'room-abc',
                myRole: 'host',
                joinPolicy: 'confirm',
                gameState: {
                    board: Array(81).fill(0),
                    filledCount: 30,
                    difficulty: 'easy',
                    variant: '9x9',
                    status: 'playing',
                },
                boardBackground: { id: 'bg-1' },
                rematchRequestedBy: null,
                currentMembers: [],
                hintsMap: new Map(),
                selectedIndex: null,
                activeDigit: null,
                incomingJoinRequests: [{ gameId: 'room-abc', requestId: 'r-1', requesterId: 'g-1' }],
                pendingJoinRequest: null,
                pendingHint: null,
                activeLobbyRooms: [],
                messages: {},
            },
        };
        const onlineClientRef = { current: null };
        const pendingJoinTimerRef = { current: null };
        const showFeedback = vi.fn();
        const ticTacToe = { reset: vi.fn(), update: vi.fn(), challengeRef: { current: { triggered: false, shifts: [], game: null } }, onMembersChange: vi.fn() };
        const setIncomingJoinRequests = vi.fn();

        const { result, unmount } = renderHook(() => useOnlineSession({
            ticTacToe,
            initialRoute: { initialMode: 'solo', initialWatch: false, initialGameId: null },
            joinPolicy: 'confirm',
            hostJoinPolicy: 'confirm',
            stateRef,
            updateSession: patch => Object.assign(stateRef.current, patch),
            onlineClientRef,
            pendingJoinTimerRef,
            setConnectionStatus: vi.fn(),
            setDifficulty: vi.fn(),
            setVariant: vi.fn(),
            setSpectatedGameMode: vi.fn(),
            ...liveBoardSetters(stateRef, [
                'setGameState', 'setBoardBackground', 'setCurrentMembers', 'setHintsMap', 'setSelectedIndex', 'setActiveDigit',
            ]),
            clearBoardInteraction: vi.fn(),
            setHostCursorIndex: vi.fn(),
            setGuestCursors: vi.fn(),
            setRemoteActiveDigit: vi.fn(),
            setNotesMode: vi.fn(),
            setHostJoinPolicy: vi.fn(),
            setIncomingJoinRequests,
            setPendingJoinRequest: vi.fn(),
            setActiveLobbyRooms: vi.fn(),
            triggerHintHighlight: vi.fn(),
            clearHintHighlight: vi.fn(),
            clearUnitCelebration: vi.fn(),
            clearPendingHint: vi.fn(),
            triggerUnitCelebration: vi.fn(),
            playMoveSoundFeedback: vi.fn(),
            triggerFloatingReaction: vi.fn(),
            announce: vi.fn(),
            showFeedback,
        }));

        expect(onlineClientRef.current).toBeTruthy();
        const sessionClient = onlineClientRef.current;
        act(() => {
            window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }));
            window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
        });
        expect(sessionClient.suspend).toHaveBeenCalledTimes(1);
        expect(sessionClient.resume).toHaveBeenCalledTimes(1);
        expect(sessionClient.disconnect).not.toHaveBeenCalled();
        expect(onlineClientRef.current).toBe(sessionClient);

        act(() => {
            result.current.handleReconnect();
        });
        expect(onlineClientRef.current.client.connect).toHaveBeenCalledTimes(1);
        expect(showFeedback).toHaveBeenCalledWith('Reconnecting to live server...');

        act(() => {
            stateRef.current.incomingJoinRequests = [{ gameId: 'room-abc', requestId: 'r-1', requesterId: 'g-1' }];
            result.current.handleRespondJoinRequest(true);
        });
        expect(setIncomingJoinRequests).toHaveBeenCalledWith([]);
        expect(onlineClientRef.current.broadcastGameEvent).toHaveBeenCalledWith('room-abc', 'join-response', {
            requestId: 'r-1',
            requesterId: 'g-1',
            accepted: true,
            reason: undefined,
        });

        // Exercise the real continuation -> hosting -> lobby path after host departure.
        const gameState = createSudokuGame({ difficulty: 'easy' });
        Object.assign(stateRef.current, {
            gameState, mode: 'online', myRole: 'guest', onlineGameId: 'room-abc',
            currentMembers: [{ id: 'watcher', role: 'spectator' }],
        });
        const setters = {
            setCurrentMembers: liveSetter(stateRef, 'currentMembers'),
            clearRemoteCursors: vi.fn(),
            setHintsMap: vi.fn(),
        };
        const navigation = renderHook(() => useNavigationAndSetup({
            ...setters, stateRef, updateSession: patch => Object.assign(stateRef.current, patch), onlineClientRef,
            ensureHostOnlineSession: result.current.ensureHostOnlineSession,
            showFeedback: vi.fn(), announce: vi.fn(),
        }));
        act(() => navigation.result.current.handleContinueSolo());
        expect(onlineClientRef.current.joinGameChannel).toHaveBeenLastCalledWith('room-abc', expect.objectContaining({
            role: 'host', gameMode: 'solo',
        }));
        expect(onlineClientRef.current.joinLobby).toHaveBeenLastCalledWith(expect.objectContaining({
            gameId: 'room-abc', gameMode: 'solo', hasGuest: false,
            filledCount: gameState.filledCount, totalCells: 81,
        }));
        const members = [{ id: 'client-1', role: 'host' }, { id: 'watcher', role: 'spectator' }];
        onlineClientRef.current.getGameMembers.mockReturnValue(members);
        const callbacks = onlineClientRef.current.joinGameChannel.mock.calls.at(-1)[1];
        act(() => callbacks.onPresenceChange(members));
        const snapshot = { board: Array(81).fill(0), givens: Array(81).fill(false) };
        act(() => {
            callbacks.onEvent('new-puzzle-accept', { gameState: snapshot, hints: [null] });
            callbacks.onEvent('sync', { gameState: snapshot, ticTacToe: { bad: true } });
        });
        expect(ticTacToe.reset).not.toHaveBeenCalled();
        expect(ticTacToe.update).not.toHaveBeenCalled();
        expect(stateRef.current.currentMembers).toEqual(members);
        expect(onlineClientRef.current.broadcastLobbyUpdate).toHaveBeenLastCalledWith(
            'room-abc', 'in_progress', gameState.filledCount, 'easy', 'solo',
            expect.objectContaining({ hasGuest: false, totalCells: 81 }),
        );
        unmount();
        sessionClient.resume.mockClear();
        window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
        expect(sessionClient.resume).not.toHaveBeenCalled();
        expect(sessionClient.disconnect).toHaveBeenCalledTimes(1);
    });

    it('shows verifying then ended state for invalid or hostless remote game links without binding local board', () => {
        vi.useFakeTimers();
        try {
            const localGame = createSudokuGame({ difficulty: 'easy' });
            const stateRef = {
                current: {
                    navTab: 'play',
                    isPlayingGame: false,
                    mode: 'solo',
                    difficulty: 'easy',
                    variant: '3x3',
                    isSpectating: false,
                    onlineGameId: null,
                    myRole: 'host',
                    joinPolicy: 'confirm',
                    gameState: localGame,
                    currentMembers: [],
                    incomingJoinRequests: [],
                    activeLobbyRooms: [],
                    boardBackground: { id: 'bg-1' },
                },
            };
            const onlineClientRef = { current: null };
            const setGameState = vi.fn();
            const updateSession = vi.fn((patch) => Object.assign(stateRef.current, patch));

            const { result, unmount } = renderHook(() => useOnlineSession({
                initialRoute: { initialMode: 'online', initialGameId: 'expired-room-99', initialWatch: false },
                joinPolicy: 'confirm',
                hostJoinPolicy: 'confirm',
                stateRef,
                updateSession,
                onlineClientRef,
                pendingJoinTimerRef: { current: null },
                setConnectionStatus: vi.fn(),
                setDifficulty: vi.fn(),
                setVariant: vi.fn(),
                setSpectatedGameMode: vi.fn(),
                setNotesMode: vi.fn(),
                setGameState,
                setBoardBackground: vi.fn(),
                setCurrentMembers: vi.fn(),
                setHintsMap: vi.fn(),
                ...liveBoardSetters(stateRef),
                setHostJoinPolicy: vi.fn(),
                setIncomingJoinRequests: vi.fn(),
                setPendingJoinRequest: vi.fn(),
                setActiveLobbyRooms: vi.fn(),
                clearBoardInteraction: vi.fn(),
                triggerHintHighlight: vi.fn(),
                clearHintHighlight: vi.fn(),
                clearUnitCelebration: vi.fn(),
                clearPendingHint: vi.fn(),
                triggerUnitCelebration: vi.fn(),
                playMoveSoundFeedback: vi.fn(),
                triggerFloatingReaction: vi.fn(),
                announce: vi.fn(),
                showFeedback: vi.fn(),
            }));

            // Immediately verifying, never entered spectator view or bound local board
            expect(result.current.gameLinkStatus).toBe('verifying');
            expect(stateRef.current.isSpectating).toBe(false);
            expect(setGameState).not.toHaveBeenCalled();

            // Presence returns with no host
            const callbacks = onlineClientRef.current.joinGameChannel.mock.calls.at(-1)[1];
            act(() => {
                callbacks.onPresenceChange([]);
            });

            // After grace timeout, transitions to ended and leaves channel
            act(() => {
                vi.advanceTimersByTime(1300);
            });
            expect(result.current.gameLinkStatus).toBe('ended');
            expect(onlineClientRef.current.leaveGameChannel).toHaveBeenCalled();
            expect(stateRef.current.isSpectating).toBe(false);

            // Dismissing ended screen cleans up state and routes to Watch, and Play resets host role
            act(() => {
                result.current.dismissEndedGameLink('watch');
            });
            expect(result.current.gameLinkStatus).toBe('idle');
            expect(stateRef.current.navTab).toBe('watch');
            expect(stateRef.current.mode).toBe('watch');

            act(() => {
                result.current.dismissEndedGameLink('play');
            });
            expect(stateRef.current.navTab).toBe('play');
            expect(stateRef.current.mode).toBe('solo');
            expect(stateRef.current.myRole).toBe('host');

            unmount();
        } finally {
            vi.useRealTimers();
        }
    });
});
