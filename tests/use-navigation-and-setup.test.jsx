import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createSudokuGame } from '../src/domain/sudoku-engine.js';
import { useNavigationAndSetup } from '../src/hooks/useNavigationAndSetup.js';

describe('useNavigationAndSetup', () => {
    beforeEach(() => {
        localStorage.clear();
        window.history.replaceState({}, '', '/');
        vi.clearAllMocks();
    });

    it('keeps the same observable room when the remaining guest continues solo', () => {
        const gameState = createSudokuGame({ difficulty: 'easy' });
        const spectator = { id: 'watcher', role: 'spectator' };
        const stateRef = { current: {
            isPlayingGame: true, isSpectating: false, mode: 'online', myRole: 'guest',
            onlineGameId: 'room-remaining', currentMembers: [spectator], gameState,
            boardBackground: null,
        } };
        const client = { leaveGameChannel: vi.fn(), leaveLobby: vi.fn() };
        const ensureHostOnlineSession = vi.fn();
        const setters = Object.fromEntries([
            'setCurrentMembers', 'clearRemoteCursors', 'setHintsMap',
        ].map(name => [name, vi.fn()]));
        const { result } = renderHook(() => useNavigationAndSetup({
            ...setters, stateRef, updateSession: patch => Object.assign(stateRef.current, patch), onlineClientRef: { current: client },
            ensureHostOnlineSession, showFeedback: vi.fn(), announce: vi.fn(),
        }));
        window.history.replaceState({}, '', '/games/room-remaining');
        act(() => result.current.handleContinueSolo());
        expect(window.location.pathname).toBe('/');
        expect(stateRef.current.mode).toBe('solo');
        expect(stateRef.current.myRole).toBe('host');
        expect(stateRef.current.onlineGameId).toBe('room-remaining');
        expect(stateRef.current.gameState).toBe(gameState);
        expect(ensureHostOnlineSession).toHaveBeenCalledWith(gameState, 'room-remaining', 'solo');
        expect(JSON.parse(localStorage.getItem('sudoku_solo_snapshot_v1')).roomId).toBe('room-remaining');
    });

    it('opens and closes legal pages on web and blocks on native app', () => {
        const setLegalPage = vi.fn();
        const baseParams = {
            isNativeApp: false,
            stateRef: {
                current: {
                    mode: 'solo',
                    isSpectating: false,
                    currentMembers: [],
                    gameState: { board: Array(81).fill(0), given: Array(81).fill(false), status: 'playing', difficulty: 'easy', variant: '9x9' },
                    incomingJoinRequests: [],
                    pendingJoinRequest: null,
                },
            },
            onlineClientRef: { current: null },
            pendingJoinTimerRef: { current: null },
            cellRefs: { current: [] },
            setDifficulty: vi.fn(),
            setVariant: vi.fn(),
            setGameState: vi.fn(),
            setBoardBackground: vi.fn(),
            setCurrentMembers: vi.fn(),
            setHintsMap: vi.fn(),
            setSelectedIndex: vi.fn(),
            setActiveDigit: vi.fn(),
            clearRemoteCursors: vi.fn(),
            clearBoardInteraction: vi.fn(),
            setNotesMode: vi.fn(),
            setHostJoinPolicy: vi.fn(),
            setIncomingJoinRequests: vi.fn(),
            setPendingJoinRequest: vi.fn(),
            setPendingConfirm: vi.fn(),
            setLegalPage,
            clearUnitCelebration: vi.fn(),
            persistSnapshotIfNeeded: vi.fn(),
            syncLobbyProgress: vi.fn(),
            openWatchDirectory: vi.fn(),
            ensureHostOnlineSession: vi.fn(),
            startNewSoloGame: vi.fn(),
            broadcastCursor: vi.fn(),
            broadcastActiveDigit: vi.fn(),
            announce: vi.fn(),
            showFeedback: vi.fn(),
        };

        const { result, rerender } = renderHook(
            ({ isNativeApp }) => useNavigationAndSetup({
                ...baseParams, isNativeApp,
                updateSession: patch => Object.assign(baseParams.stateRef.current, patch),
            }),
            { initialProps: { isNativeApp: false } },
        );

        act(() => {
            result.current.openLegalPage('privacy');
        });
        expect(setLegalPage).toHaveBeenCalledWith('privacy');
        expect(window.location.pathname).toBe('/privacy');

        act(() => {
            result.current.closeLegalPage();
        });
        expect(setLegalPage).toHaveBeenCalledWith(null);
        expect(window.location.pathname).toBe('/');

        setLegalPage.mockClear();
        rerender({ isNativeApp: true });
        act(() => {
            result.current.openLegalPage('impressum');
        });
        expect(setLegalPage).not.toHaveBeenCalled();
    });

    it('declines incoming join requests and leaves lobby on handleBackToSetup when solo host', () => {
        const broadcastGameEvent = vi.fn();
        const leaveLobby = vi.fn();
        const setIncomingJoinRequests = vi.fn();
        const stateRef = {
            current: {
                isPlayingGame: true,
                myRole: 'host',
                currentMembers: [],
                incomingJoinRequests: [
                    { gameId: 'room-1', requestId: 'req-1', requesterId: 'guest-1' },
                ],
                pendingJoinRequest: null,
                gameState: { board: Array(81).fill(0), given: Array(81).fill(false), status: 'playing', difficulty: 'easy', variant: '9x9' },
            },
        };

        const { result } = renderHook(() => useNavigationAndSetup({
            isNativeApp: false,
            stateRef,
            updateSession: patch => Object.assign(stateRef.current, patch),
            onlineClientRef: { current: { broadcastGameEvent, leaveLobby } },
            pendingJoinTimerRef: { current: null },
            cellRefs: { current: [] },
            setDifficulty: vi.fn(),
            setVariant: vi.fn(),
            setGameState: vi.fn(),
            setBoardBackground: vi.fn(),
            setCurrentMembers: vi.fn(),
            setHintsMap: vi.fn(),
            setSelectedIndex: vi.fn(),
            setActiveDigit: vi.fn(),
            clearRemoteCursors: vi.fn(),
            clearBoardInteraction: vi.fn(),
            setNotesMode: vi.fn(),
            setHostJoinPolicy: vi.fn(),
            setIncomingJoinRequests,
            setPendingJoinRequest: vi.fn(),
            setPendingConfirm: vi.fn(),
            setLegalPage: vi.fn(),
            clearUnitCelebration: vi.fn(),
            persistSnapshotIfNeeded: vi.fn(),
            syncLobbyProgress: vi.fn(),
            openWatchDirectory: vi.fn(),
            ensureHostOnlineSession: vi.fn(),
            startNewSoloGame: vi.fn(),
            broadcastCursor: vi.fn(),
            broadcastActiveDigit: vi.fn(),
            announce: vi.fn(),
            showFeedback: vi.fn(),
        }));

        act(() => {
            result.current.handleBackToSetup();
        });

        expect(stateRef.current.isPlayingGame).toBe(false);
        expect(setIncomingJoinRequests).toHaveBeenCalledWith([]);
        expect(broadcastGameEvent).toHaveBeenCalledWith('room-1', 'join-response', {
            requestId: 'req-1',
            requesterId: 'guest-1',
            accepted: false,
            reason: 'declined',
        });
        expect(leaveLobby).toHaveBeenCalledTimes(1);
    });

    it('prompts before overwriting an in-progress solo puzzle from Setup, but not when untouched or solved', () => {
        const setPendingConfirm = vi.fn();
        const startNewSoloGame = vi.fn();
        const stateRef = {
            current: {
                navTab: 'play',
                isPlayingGame: false,
                mode: 'solo',
                myRole: 'host',
                isSpectating: false,
                onlineGameId: 'room-solo-1',
                difficulty: 'easy',
                variant: '2x3',
                currentMembers: [],
                incomingJoinRequests: [],
                gameState: {
                    board: Array(81).fill(0),
                    givens: Array(81).fill(false),
                    notes: Array.from({ length: 81 }, () => []),
                    filledCount: 4,
                    difficulty: 'medium',
                    variant: '3x3',
                    status: 'playing',
                },
            },
        };
        const updateSession = vi.fn((patch) => Object.assign(stateRef.current, patch));

        const { result } = renderHook(() => useNavigationAndSetup({
            isNativeApp: false,
            stateRef,
            updateSession,
            onlineClientRef: { current: { disconnect: vi.fn() } },
            pendingJoinTimerRef: { current: null },
            cellRefs: { current: [] },
            setDifficulty: vi.fn(),
            setVariant: vi.fn(),
            setGameState: vi.fn(),
            setBoardBackground: vi.fn(),
            setCurrentMembers: vi.fn(),
            setHintsMap: vi.fn(),
            setSelectedIndex: vi.fn(),
            setActiveDigit: vi.fn(),
            clearRemoteCursors: vi.fn(),
            clearBoardInteraction: vi.fn(),
            setNotesMode: vi.fn(),
            setHostJoinPolicy: vi.fn(),
            setIncomingJoinRequests: vi.fn(),
            setPendingJoinRequest: vi.fn(),
            setPendingConfirm,
            setLegalPage: vi.fn(),
            clearUnitCelebration: vi.fn(),
            persistSnapshotIfNeeded: vi.fn(),
            syncLobbyProgress: vi.fn(),
            openWatchDirectory: vi.fn(),
            ensureHostOnlineSession: vi.fn(),
            startNewSoloGame,
            broadcastCursor: vi.fn(),
            broadcastActiveDigit: vi.fn(),
            announce: vi.fn(),
            showFeedback: vi.fn(),
        }));

        // 1. In-progress solo puzzle -> asks for confirmation before overwriting
        act(() => {
            result.current.handlePlayFromSetup();
        });
        expect(startNewSoloGame).not.toHaveBeenCalled();
        expect(setPendingConfirm).toHaveBeenCalledTimes(1);
        const confirmPayload = setPendingConfirm.mock.calls[0][0];
        expect(confirmPayload.title).toBe('Start a new puzzle?');
        expect(confirmPayload.message).toContain('3×3');
        expect(confirmPayload.message).toContain('Medium');

        // Confirming starts the newly selected puzzle
        act(() => {
            confirmPayload.onConfirm();
        });
        expect(startNewSoloGame).toHaveBeenCalledWith('easy', '2x3', { startSession: true });

        // 2. Solved puzzle -> launches immediately with no confirmation
        setPendingConfirm.mockClear();
        startNewSoloGame.mockClear();
        stateRef.current.gameState = {
            ...stateRef.current.gameState,
            status: 'solved',
        };
        act(() => {
            result.current.handlePlayFromSetup();
        });
        expect(setPendingConfirm).not.toHaveBeenCalled();
        expect(startNewSoloGame).toHaveBeenCalledTimes(1);
    });
});
