import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { hasRematchPartner } from '../domain/coop-rematch.js';
import { rememberCoopPlayers } from '../domain/game-contributions.js';
import {
    getVariantSpec,
    inferVariantFromBoardLength,
    normalizeVariant,
} from '../domain/sudoku-variants.js';
import {
    createSudokuGame,
    hydrateGameState,
    serializeGameState,
} from '../domain/sudoku-engine.js';
import {
    generateEventId,
    generateGameId,
    isValidGameId,
    OnlineGameClient,
} from '../services/online-game-client.js';
import { createRemoteEventRouter } from '../services/remote-event-router.js';
import { normalizeJoinPolicy } from '../services/join-settings.js';
import { validateIncomingGameMessage } from '../services/message-security.js';
import { checkProtocolCompatibility } from '../services/multiplayer-protocol.js';
import {
    loadOnlineGameSnapshot,
    loadParticipantSession,
    loadSoloGameSnapshot,
    saveOnlineGameSnapshot,
    saveParticipantSession,
    saveSoloGameSnapshot,
} from '../services/online-state-storage.js';
import {
    getBoardBackgroundById,
    selectBoardBackground,
} from '../services/board-backgrounds.js';
import { parseGameDeepLink, replaceBrowserUrl, updateBrowserUrl } from '../utils/app-routing.js';
import { registerAppDeepLinkListener } from '../services/deep-links.js';
import { setStorageItem } from '../utils/storage.js';
import { buildHintPreviewPayload } from './useGameTimersAndModals.js';

import { clearPendingJoinState, respondToQueuedJoinRequests, createJoinTransitions } from '../services/join-transitions.js';

const REMOTE_GAME_VERIFY_TIMEOUT_MS = 8000;
const REMOTE_GAME_NO_HOST_GRACE_MS = 1200;

/**
 * Manages WebSocket session lifecycle, persistence, lobby sync, presence, spectating, and co-op joins.
 */
function resolveSoloRoomId(saved, isRestoringSaved, keepActiveRoom, currentRoomId) {
    if (isRestoringSaved) return saved.roomId || generateGameId();
    return keepActiveRoom ? currentRoomId : generateGameId();
}

export function useOnlineSession({
    initialRoute,
    playerName = null,
    joinPolicy,
    hostJoinPolicy,
    stateRef,
    updateSession,
    onlineClientRef,
    pendingJoinTimerRef,
    setConnectionStatus,
    setDifficulty,
    setVariant,
    setSpectatedGameMode,
    setGameState,
    setBoardBackground,
    setCurrentMembers,
    setHintsMap,
    setSelectedIndex,
    setActiveDigit,
    setHostCursorIndex,
    setGuestCursors,
    setRemoteActiveDigit,
    setNotesMode,
    setHostJoinPolicy,
    setIncomingJoinRequests,
    setPendingJoinRequest,
    setActiveLobbyRooms,
    setRemoteRetroMode = null,
    clearBoardInteraction,
    triggerHintHighlight,
    clearHintHighlight,
    clearUnitCelebration,
    clearPendingHint,
    triggerUnitCelebration,
    playMoveSoundFeedback,
    triggerFloatingReaction,
    showNightGhost = null,
    triggerFistBumpEffect = null,
    handleRemoteCellSolveForFistBump = null,
    ticTacToe = null,
    announce,
    showFeedback,
}) {
    const joinRequests = useMemo(() => createJoinTransitions({
        stateRef, onlineClientRef, pendingJoinTimerRef,
        setIncomingJoinRequests, setPendingJoinRequest,
    }), [stateRef, onlineClientRef, pendingJoinTimerRef, setIncomingJoinRequests, setPendingJoinRequest]);

    const persistSnapshotIfNeeded = useCallback((
        nextGameState,
        nextRematch = stateRef.current.rematchRequestedBy,
        nextBoardBgId = stateRef.current.boardBackground?.id || null,
    ) => {
        const { onlineGameId: gId, mode: m, isSpectating: spec, currentMembers: members } = stateRef.current;
        const hasGuest = members.some((member) => member.role === 'guest');
        if (m === 'solo' && !spec) {
            saveSoloGameSnapshot(nextGameState, gId, nextBoardBgId);
        }
        if (gId && (m === 'online' || spec || hasGuest)) {
            saveOnlineGameSnapshot(gId, nextGameState, nextRematch, nextBoardBgId);
        }
    }, [stateRef]);

    const syncLobbyProgress = useCallback((overrideState = null, overrideMode = null) => {
        const {
            isPlayingGame: playing,
            myRole: role,
            onlineGameId: gId,
            mode: curMode,
            currentMembers: members,
            gameState: curState,
            isSpectating: spec,
            joinPolicy: curJoinPolicy,
        } = stateRef.current;
        const targetState = overrideState || curState;
        const targetMode = overrideMode || curMode;
        if (!playing || role !== 'host' || !gId || spec || (targetMode !== 'solo' && targetMode !== 'online')) return;

        const guestOnline = members.some((m) => m.role === 'guest');
        const effectiveMode = guestOnline ? 'online' : targetMode;
        const resolvedVariant = targetState.variant || inferVariantFromBoardLength(targetState.board?.length);
        const specInfo = getVariantSpec(resolvedVariant);
        const status = targetState.status === 'solved' ? 'solved' : 'in_progress';

        onlineClientRef.current?.broadcastLobbyUpdate(
            gId,
            status,
            targetState.filledCount,
            targetState.difficulty,
            effectiveMode,
            {
                variant: specInfo.id,
                totalCells: specInfo.totalCells,
                hasGuest: guestOnline,
                joinPolicy: curJoinPolicy,
                ticTacToe: Boolean(ticTacToe?.challengeRef.current.game),
                hostName: stateRef.current.playerName,
                elapsedSeconds: targetState.elapsedSeconds || 0,
            },
        );
    }, [onlineClientRef, stateRef, ticTacToe]);

    const joinActionsRef = useRef({
        approveJoin: () => {},
        rejectJoin: () => {},
    });
    const lobbyLoadTimerRef = useRef(null);
    const [isLobbyLoading, setIsLobbyLoading] = useState(false);
    const [lobbyTimedOut, setLobbyTimedOut] = useState(false);
    const gameLinkTimerRef = useRef(null);
    const verifyingGameIdRef = useRef(null);
    const [gameLinkStatus, setGameLinkStatus] = useState(
        initialRoute.initialGameId || initialRoute.initialInvalidGameLink ? 'verifying' : 'idle',
    );

    const clearGameLinkTimer = useCallback(() => {
        if (gameLinkTimerRef.current) {
            clearTimeout(gameLinkTimerRef.current);
            gameLinkTimerRef.current = null;
        }
    }, []);

    const markGameLinkEnded = useCallback(() => {
        clearGameLinkTimer();
        verifyingGameIdRef.current = null;
        onlineClientRef.current?.leaveGameChannel?.();
        onlineClientRef.current?.leaveLobby?.();
        setCurrentMembers([]);
        updateSession({ isPlayingGame: false, isSpectating: false, onlineGameId: null, myRole: null });
        setGameLinkStatus('ended');
    }, [clearGameLinkTimer, onlineClientRef, setCurrentMembers, updateSession]);

    const clearLobbyLoadTimer = useCallback(() => {
        if (lobbyLoadTimerRef.current) {
            clearTimeout(lobbyLoadTimerRef.current);
            lobbyLoadTimerRef.current = null;
        }
    }, []);

    const finishLobbyLoad = useCallback(() => {
        clearLobbyLoadTimer();
        setIsLobbyLoading(false);
        setLobbyTimedOut(false);
    }, [clearLobbyLoadTimer]);

    const startLobbyLoadTimer = useCallback(() => {
        clearLobbyLoadTimer();
        lobbyLoadTimerRef.current = setTimeout(() => {
            lobbyLoadTimerRef.current = null;
            setIsLobbyLoading(false);
            setLobbyTimedOut(true);
        }, 8000);
    }, [clearLobbyLoadTimer]);

    const openWatchDirectory = useCallback(() => {
        setLobbyTimedOut(false);
        setIsLobbyLoading(true);
        setActiveLobbyRooms([]);
        startLobbyLoadTimer();
        onlineClientRef.current?.joinLobby({
            onLobbyPresenceChange: (rooms) => {
                finishLobbyLoad();
                setActiveLobbyRooms(rooms || []);
            },
            onLobbyMemberJoin: (room) => {
                finishLobbyLoad();
                setActiveLobbyRooms((prev) => {
                    if (prev.some((r) => r.game_id === room.game_id)) {
                        return prev.map((r) => (r.game_id === room.game_id ? room : r));
                    }
                    return [...prev, room];
                });
            },
            onLobbyMemberLeave: (room) => {
                setActiveLobbyRooms((prev) => prev.filter((r) => r.game_id !== room.game_id && r.id !== room.id));
            },
            onLobbyUpdate: (update) => {
                finishLobbyLoad();
                setActiveLobbyRooms((prev) => {
                    if (update.status === 'solved' || update.status === 'finished') {
                        return prev.filter((r) => r.game_id !== update.game_id);
                    }
                    const exists = prev.some((r) => r.game_id === update.game_id);
                    if (!exists) return [...prev, update];
                    return prev.map((r) => (r.game_id === update.game_id ? { ...r, ...update } : r));
                });
            },
        });
    }, [finishLobbyLoad, onlineClientRef, setActiveLobbyRooms, startLobbyLoadTimer]);

    const handleRespondJoinRequest = useCallback((accepted) => {
        const queue = stateRef.current.incomingJoinRequests;
        if (!queue || queue.length === 0) return;

        joinRequests.respondNext(accepted);
    }, [joinRequests, stateRef]);

    useEffect(() => {
        const cur = stateRef.current;
        if (cur.myRole === 'host' && !cur.isSpectating && cur.isPlayingGame) {
            onlineClientRef.current?.updateGameJoinPolicy(joinPolicy);
            syncLobbyProgress();

            if (cur.incomingJoinRequests.length > 0 && (joinPolicy === 'disabled' || joinPolicy === 'auto')) {
                respondToQueuedJoinRequests({
                    stateRef,
                    onlineClientRef,
                    setIncomingJoinRequests,
                    accepted: joinPolicy === 'auto',
                    reason: 'disabled',
                });
            }
        }
    }, [joinPolicy, onlineClientRef, setIncomingJoinRequests, stateRef, syncLobbyProgress]);

    const clearHintsForCell = useCallback((index) => {
        setHintsMap((prev) => {
            let changed = false;
            const next = new Map(prev);
            for (const [senderId, hint] of next.entries()) {
                if (hint.index === index) {
                    next.delete(senderId);
                    changed = true;
                }
            }
            return changed ? next : prev;
        });
    }, [setHintsMap]);

    const routeRemoteGameEvent = useMemo(() => createRemoteEventRouter({
        stateRef,
        onlineClientRef,
        joinRequests,
        joinActionsRef,
        setGameState,
        setSelectedIndex,
        setActiveDigit,
        setBoardBackground,
        updateSession,
        setHintsMap,
        setHostCursorIndex,
        setGuestCursors,
        setRemoteActiveDigit,
        setHostJoinPolicy,
        setRemoteRetroMode,
        clearBoardInteraction,
        triggerHintHighlight,
        clearHintHighlight,
        clearUnitCelebration,
        clearPendingHint,
        clearHintsForCell,
        triggerUnitCelebration,
        playMoveSoundFeedback,
        triggerFloatingReaction,
        showNightGhost,
        triggerFistBumpEffect,
        handleRemoteCellSolveForFistBump,
        persistSnapshotIfNeeded,
        syncLobbyProgress,
        announce,
        showFeedback,
    }), [
        joinRequests,
        announce,
        clearBoardInteraction,
        clearHintHighlight,
        clearHintsForCell,
        clearPendingHint,
        clearUnitCelebration,
        onlineClientRef,
        persistSnapshotIfNeeded,
        playMoveSoundFeedback,
        setActiveDigit,
        setBoardBackground,
        setGameState,
        setGuestCursors,
        setHintsMap,
        setHostCursorIndex,
        setHostJoinPolicy,
        updateSession,
        setRemoteActiveDigit,
        setRemoteRetroMode,
        setSelectedIndex,
        showFeedback,
        stateRef,
        syncLobbyProgress,
        triggerFloatingReaction,
        showNightGhost,
        triggerFistBumpEffect,
        handleRemoteCellSolveForFistBump,
        triggerHintHighlight,
        triggerUnitCelebration,
    ]);

    const handleRemoteGameEvent = useCallback((type, data) => {
        const totalCells = stateRef.current.gameState?.board?.length || 81;
        const maxDigit = totalCells === 36 ? 6 : 9;
        if (!validateIncomingGameMessage(type, data, totalCells, maxDigit)) return;
        if (type.startsWith('tic-tac-toe-')) {
            ticTacToe?.onEvent(type, data);
            return;
        }
        if (type === 'new-puzzle-accept') ticTacToe?.reset();
        if ((type === 'sync' || type === 'init' || type === 'ping') && data?.ticTacToe && stateRef.current.myRole !== 'host') {
            ticTacToe?.update(data.ticTacToe);
        }
        routeRemoteGameEvent(type, data);
    }, [routeRemoteGameEvent, stateRef, ticTacToe]);

    const buildSyncPayload = useCallback(() => {
        const cur = stateRef.current;
        return {
            gameState: serializeGameState(cur.gameState),
            ticTacToe: cur.myRole === 'host' ? ticTacToe?.challengeRef.current : undefined,
            isRetroMode: Boolean(cur.isRetroMode),
            boardBackgroundId: cur.boardBackground?.id || null,
            rematchRequestedBy: cur.rematchRequestedBy,
            hints: Array.from(cur.hintsMap.entries()),
            hostCursorIndex: cur.myRole === 'host' ? cur.selectedIndex : undefined,
            hostActiveDigit: cur.myRole === 'host' ? cur.activeDigit : undefined,
            hintPreview: cur.myRole === 'host' ? buildHintPreviewPayload(cur.pendingHint) : null,
        };
    }, [stateRef, ticTacToe]);

    const recordRoomParticipants = useCallback((members) => {
        const cur = stateRef.current;
        const next = rememberCoopPlayers(cur.gameState, members);
        if (next === cur.gameState) return;
        setGameState(next);
        persistSnapshotIfNeeded(next);
    }, [persistSnapshotIfNeeded, setGameState, stateRef]);

    const clearRematchWithoutPartner = useCallback(() => {
        const cur = stateRef.current;
        if (!cur.rematchRequestedBy || cur.isSpectating || hasRematchPartner(cur.myRole, cur.currentMembers)) return;
        updateSession({ rematchRequestedBy: null });
        saveOnlineGameSnapshot(cur.onlineGameId, cur.gameState, null, cur.boardBackground?.id);
    }, [updateSession, stateRef]);

    const handleGamePresenceChange = useCallback((members) => {
        const resolved = onlineClientRef.current?.getGameMembers() || members || [];
        setCurrentMembers(resolved);
        ticTacToe?.onMembersChange(resolved);
        clearRematchWithoutPartner();

        const cur = stateRef.current;
        if (cur.isSpectating) {
            const host = resolved.find((m) => m.role === 'host');
            if (host?.join_policy) {
                setHostJoinPolicy(normalizeJoinPolicy(host.join_policy));
            }
        }
        if (cur.myRole === 'host' && resolved.length > 1) {
            recordRoomParticipants(resolved);
            onlineClientRef.current?.broadcastGameEvent(cur.onlineGameId, 'sync', buildSyncPayload());
            syncLobbyProgress();
        }
    }, [buildSyncPayload, clearRematchWithoutPartner, onlineClientRef, recordRoomParticipants, setCurrentMembers, setHostJoinPolicy, stateRef, syncLobbyProgress, ticTacToe]);

    const handleGameMemberJoin = useCallback((member) => {
        const prevMembers = stateRef.current.currentMembers;
        const authoritative = onlineClientRef.current?.getGameMembers();
        const nextMembers = authoritative || (prevMembers.some((m) => m.id === member.id) ? prevMembers : [...prevMembers, member]);
        setCurrentMembers(nextMembers);
        ticTacToe?.onMembersChange(nextMembers);

        const cur = stateRef.current;
        if (cur.isSpectating && member?.role === 'host' && member.join_policy) {
            setHostJoinPolicy(normalizeJoinPolicy(member.join_policy));
        }
        if (member?.role === 'guest' && cur.myRole === 'host') {
            if (member?.id && cur.incomingJoinRequests.some((r) => r.requesterId === member.id)) {
                joinRequests.remove(request => request.requesterId === member.id);
            }
            showFeedback('A partner joined your game!');
        }
        if (cur.myRole === 'host') {
            recordRoomParticipants(nextMembers);
            onlineClientRef.current?.broadcastGameEvent(cur.onlineGameId, 'sync', buildSyncPayload());
            syncLobbyProgress();
        }
    }, [
        joinRequests,
        buildSyncPayload,
        onlineClientRef,
        recordRoomParticipants,
        setCurrentMembers,
        setHostJoinPolicy,
        showFeedback,
        stateRef,
        syncLobbyProgress,
        ticTacToe,
    ]);

    const handleGameMemberLeave = useCallback((member) => {
        const remaining = onlineClientRef.current?.getGameMembers()
            || stateRef.current.currentMembers.filter((m) => m.id !== member.id);
        setCurrentMembers(remaining);
        ticTacToe?.onMembersChange(remaining);

        clearRematchWithoutPartner();

        if (member?.role === 'host') {
            ticTacToe?.onHostLeave();
            setHostCursorIndex(null);
            setRemoteActiveDigit(null);
        } else if (member?.role === 'guest') {
            const senderKey = member.id || 'guest';
            setGuestCursors((prev) => {
                if (!prev.has(senderKey)) return prev;
                const next = new Map(prev);
                next.delete(senderKey);
                return next;
            });
        }

        const cur = stateRef.current;
        if (member?.id && cur.incomingJoinRequests.some((r) => r.requesterId === member.id)) {
            joinRequests.remove(request => request.requesterId === member.id);
        }

        if (member?.id) {
            setHintsMap((prev) => {
                if (!prev.has(member.id)) return prev;
                const next = new Map(prev);
                next.delete(member.id);
                return next;
            });
        }

        if (cur.myRole === 'host') {
            syncLobbyProgress();
        }
    }, [
        clearRematchWithoutPartner,
        joinRequests,
        onlineClientRef,
        setCurrentMembers,
        setGuestCursors,
        setHintsMap,
        setHostCursorIndex,
        setRemoteActiveDigit,
        stateRef,
        syncLobbyProgress,
        ticTacToe,
    ]);

    const handleIncompatibleClient = useCallback((compat) => {
        const m = stateRef.current.messages;
        if (compat?.requiresUpdate === 'local') {
            showFeedback(m?.protocolUpdateRequired || 'A newer version of Sudoku Shift is required for this match. Please update the app.');
        } else if (compat?.requiresUpdate === 'remote') {
            showFeedback(m?.protocolPartnerOutdated || 'Another player is using an older app version. Some features may be unavailable.');
        }
    }, [showFeedback, stateRef]);

    const requiresLobbyUpgrade = useCallback((room) => {
        if (!room) return false;
        const compatibility = checkProtocolCompatibility(room);
        if (compatibility.compatible || compatibility.requiresUpdate !== 'local') return false;
        handleIncompatibleClient(compatibility);
        return true;
    }, [handleIncompatibleClient]);

    const enterSpectatorView = useCallback((gameId, announcementText = null) => {
        updateSession({
            navTab: 'watch', mode: 'watch', isSpectating: true, onlineGameId: gameId, myRole: 'spectator',
        });
        setSpectatedGameMode(null);
        setSelectedIndex(null);

        if (announcementText) announce(announcementText);
    }, [announce, updateSession, setSelectedIndex, setSpectatedGameMode]);

    const joinAsOnlinePlayer = useCallback((gameId, role, initialGameState = null) => {
        updateSession({
            navTab: 'play',
            isPlayingGame: true,
            mode: 'online',
            myRole: role,
            isSpectating: false,
            onlineGameId: gameId,
        });

        const targetState = initialGameState || stateRef.current.gameState;
        const resolvedVariant = targetState.variant || inferVariantFromBoardLength(targetState.board?.length);
        const specInfo = getVariantSpec(resolvedVariant);

        onlineClientRef.current?.joinGameChannel(gameId, {
            role,
            gameMode: 'online',
            joinPolicy: stateRef.current.joinPolicy,
            onEvent: handleRemoteGameEvent,
            onPresenceChange: handleGamePresenceChange,
            onMemberJoin: handleGameMemberJoin,
            onMemberLeave: handleGameMemberLeave,
            onIncompatibleClient: handleIncompatibleClient,
        });

        if (role === 'host') {
            onlineClientRef.current?.joinLobby({
                gameId,
                status: targetState.status === 'solved' ? 'solved' : 'in_progress',
                gameMode: 'online',
                difficulty: targetState.difficulty,
                variant: specInfo.id,
                totalCells: specInfo.totalCells,
                hasGuest: false,
                filledCount: targetState.filledCount,
                joinPolicy: stateRef.current.joinPolicy,
                hostName: stateRef.current.playerName,
                elapsedSeconds: targetState.elapsedSeconds || 0,
            });
        }
    }, [
        handleGameMemberJoin,
        handleGameMemberLeave,
        handleGamePresenceChange,
        handleIncompatibleClient,
        handleRemoteGameEvent,
        onlineClientRef,
        updateSession,
        stateRef,
    ]);

    const resetBoardInteraction = useCallback(() => {
        clearBoardInteraction();
        setNotesMode(false);
        setRemoteRetroMode?.(false);
    }, [clearBoardInteraction, setNotesMode, setRemoteRetroMode]);

    const completeApprovedJoin = useCallback((gameId, initialGameState = null) => {
        clearUnitCelebration();
        onlineClientRef.current?.leaveLobby();
        resetBoardInteraction();

        if (initialGameState) setGameState(initialGameState);

        saveParticipantSession(gameId, 'guest');
        updateBrowserUrl(`/games/${gameId}`);
        joinAsOnlinePlayer(gameId, 'guest', initialGameState);
        showFeedback(stateRef.current.messages?.joinApprovedFeedback || 'Joined live match as co-op partner!');
    }, [
        clearUnitCelebration,
        joinAsOnlinePlayer,
        onlineClientRef,
        setGameState,
        showFeedback,
        stateRef,
        resetBoardInteraction,
    ]);

    joinActionsRef.current.approveJoin = (pending) => {
        completeApprovedJoin(pending.gameId, pending.gameStateSnapshot);
    };
    joinActionsRef.current.rejectJoin = (pending, reason) => {
        if (!pending.fromSpectating) {
            onlineClientRef.current?.leaveGameChannel();
            openWatchDirectory();
        }
        const m = stateRef.current.messages;
        if (reason === 'disabled') {
            showFeedback(m?.joinDisabledFeedback || 'The host does not allow joins right now.');
        } else if (reason === 'solved') {
            showFeedback('Puzzle is already solved.');
        } else {
            showFeedback(m?.joinDeclinedFeedback || 'Host declined your join request.');
        }
    };

    const cancelPendingJoinRequest = useCallback(() => {
        const pending = clearPendingJoinState({
            pendingJoinTimerRef,
            stateRef,
            onlineClientRef,
            setPendingJoinRequest,
        });
        if (!pending) return;

        if (!pending.fromSpectating) {
            onlineClientRef.current?.leaveGameChannel();
            openWatchDirectory();
        }
    }, [onlineClientRef, openWatchDirectory, pendingJoinTimerRef, setPendingJoinRequest, stateRef]);

    const joinWatchGame = useCallback((gameId, knownJoinPolicy = null) => {
        if (!isValidGameId(gameId)) return;

        const cur = stateRef.current;
        const fromSpectatingSameRoom = cur.isSpectating && cur.onlineGameId === gameId;
        const lobbyRoom = cur.activeLobbyRooms.find((r) => r.game_id === gameId);
        if (requiresLobbyUpgrade(lobbyRoom)) return;
        const effectivePolicy = fromSpectatingSameRoom
            ? hostJoinPolicy
            : normalizeJoinPolicy(knownJoinPolicy || lobbyRoom?.join_policy);

        if (effectivePolicy === 'disabled') {
            showFeedback(cur.messages?.joinDisabledFeedback || 'The host does not allow joins right now.');
            return;
        }

        const snapshot = !fromSpectatingSameRoom ? loadOnlineGameSnapshot(gameId) : null;
        if (snapshot?.rematchRequestedBy !== undefined) {
            updateSession({ rematchRequestedBy: snapshot.rematchRequestedBy });
        }
        const initialSnapshot = fromSpectatingSameRoom ? cur.gameState : snapshot?.gameState;

        if (effectivePolicy === 'auto') {
            completeApprovedJoin(gameId, initialSnapshot);
            return;
        }

        if (cur.pendingJoinRequest) return;

        const requestId = generateEventId();
        const req = {
            gameId,
            requestId,
            fromSpectating: fromSpectatingSameRoom,
            gameStateSnapshot: initialSnapshot,
        };
        joinRequests.begin(req);

        if (pendingJoinTimerRef.current) {
            clearTimeout(pendingJoinTimerRef.current);
        }
        pendingJoinTimerRef.current = setTimeout(() => {
            pendingJoinTimerRef.current = null;
            const activeReq = stateRef.current.pendingJoinRequest;
            if (!activeReq || activeReq.requestId !== requestId) return;
            joinRequests.cancel();
            if (!activeReq.fromSpectating) {
                onlineClientRef.current?.leaveGameChannel();
                openWatchDirectory();
            }
            showFeedback(stateRef.current.messages?.joinTimeoutFeedback || 'No response from the host. Try again later.');
        }, 30000);

        const sendJoinRequest = () => {
            onlineClientRef.current?.broadcastGameEvent(gameId, 'join-request', {
                requestId,
                requesterId: onlineClientRef.current?.clientId,
                requesterName: stateRef.current.playerName,
            });
        };

        showFeedback(cur.messages?.joinPendingLabel || 'Waiting for host approval...');

        if (fromSpectatingSameRoom && onlineClientRef.current?.currentGameId === gameId && onlineClientRef.current?.gameChannel) {
            sendJoinRequest();
        } else {
            onlineClientRef.current?.leaveLobby();
            onlineClientRef.current?.joinGameChannel(gameId, {
                role: 'spectator',
                gameMode: 'online',
                joinPolicy: cur.joinPolicy,
                onEvent: handleRemoteGameEvent,
                onPresenceChange: handleGamePresenceChange,
                onMemberJoin: handleGameMemberJoin,
                onMemberLeave: handleGameMemberLeave,
                onSubscribed: sendJoinRequest,
            });
        }
    }, [
        joinRequests,
        completeApprovedJoin,
        handleGameMemberJoin,
        handleGameMemberLeave,
        handleGamePresenceChange,
        handleRemoteGameEvent,
        hostJoinPolicy,
        onlineClientRef,
        openWatchDirectory,
        pendingJoinTimerRef,
        updateSession,
        showFeedback,
        stateRef,
        requiresLobbyUpgrade,
    ]);

    const ensureHostOnlineSession = useCallback((targetState, roomId, targetMode = stateRef.current.mode) => {
        if (!targetState || !roomId || !onlineClientRef.current) return;
        const resolvedMode = targetMode === 'online' ? 'online' : 'solo';
        const resolvedVar = normalizeVariant(targetState.variant || inferVariantFromBoardLength(targetState.board?.length));
        const specInfo = getVariantSpec(resolvedVar);
        const client = onlineClientRef.current;
        const guestOnline = stateRef.current.currentMembers.some((m) => m.role === 'guest');

        if (client.currentGameId !== roomId || !client.gameChannel) {
            client.joinGameChannel(roomId, {
                role: 'host',
                gameMode: resolvedMode,
                joinPolicy: stateRef.current.joinPolicy,
                onEvent: handleRemoteGameEvent,
                onPresenceChange: handleGamePresenceChange,
                onMemberJoin: handleGameMemberJoin,
                onMemberLeave: handleGameMemberLeave,
            });
        }

        if (!client.lobbyChannel || client.hostedLobbyMeta?.game_id !== roomId) {
            client.joinLobby({
                gameId: roomId,
                status: targetState.status === 'solved' ? 'solved' : 'in_progress',
                gameMode: guestOnline ? 'online' : resolvedMode,
                difficulty: targetState.difficulty,
                variant: specInfo.id,
                totalCells: specInfo.totalCells,
                hasGuest: guestOnline,
                filledCount: targetState.filledCount,
                joinPolicy: stateRef.current.joinPolicy,
                hostName: stateRef.current.playerName,
                elapsedSeconds: targetState.elapsedSeconds || 0,
            });
        } else {
            syncLobbyProgress(targetState, resolvedMode);
        }
    }, [
        handleGameMemberJoin,
        handleGameMemberLeave,
        handleGamePresenceChange,
        handleRemoteGameEvent,
        onlineClientRef,
        stateRef,
        syncLobbyProgress,
    ]);

    const startNewSoloGame = useCallback((
        overrideDifficulty = null,
        overrideVariant = null,
        { restoreSaved = false, startSession = true } = {},
    ) => {
        clearUnitCelebration();
        if (!restoreSaved) ticTacToe?.reset();
        const saved = restoreSaved ? loadSoloGameSnapshot() : null;
        const isRestoringSaved = Boolean(saved && saved.gameState.status !== 'solved');
        const diff = isRestoringSaved
            ? (saved.gameState.requestedDifficulty || saved.gameState.difficulty)
            : (overrideDifficulty || stateRef.current.difficulty);
        const varId = isRestoringSaved
            ? normalizeVariant(saved.gameState.variant || inferVariantFromBoardLength(saved.gameState.board?.length))
            : normalizeVariant(overrideVariant || stateRef.current.variant);

        const client = onlineClientRef.current;
        const hasRemoteMembers = Boolean(
            client
            && stateRef.current.onlineGameId
            && client.currentGameId === stateRef.current.onlineGameId
            && client.gameChannel
            && stateRef.current.currentMembers.some((m) => m.id && m.id !== client.clientId),
        );
        const keepActiveRoom = !isRestoringSaved && startSession && hasRemoteMembers;
        const roomId = resolveSoloRoomId(saved, isRestoringSaved, keepActiveRoom, stateRef.current.onlineGameId);

        const nextState = isRestoringSaved
            ? saved.gameState
            : createSudokuGame({ difficulty: diff, variant: varId });
        const nextBg = isRestoringSaved
            ? (getBoardBackgroundById(saved?.boardBackgroundId) || stateRef.current.boardBackground || selectBoardBackground({ seed: roomId }))
            : selectBoardBackground({ previousId: stateRef.current.boardBackground?.id });

        if (isRestoringSaved) {
            setDifficulty(diff);
            setStorageItem('sudoku_difficulty', diff);
            const restoredVar = normalizeVariant(nextState.variant || inferVariantFromBoardLength(nextState.board?.length));
            setVariant(restoredVar);
            setStorageItem('sudoku_variant', restoredVar);
        }

        const resolvedVar = normalizeVariant(nextState.variant || inferVariantFromBoardLength(nextState.board?.length));
        const specInfo = getVariantSpec(resolvedVar);

        updateSession({
            mode: 'solo', isSpectating: false, onlineGameId: roomId, myRole: 'host',
            hasStartedPuzzle: startSession || isRestoringSaved,
        });
        resetBoardInteraction();
        joinRequests.clearQueue();
        setGameState(nextState);
        setBoardBackground(nextBg);
        if (!keepActiveRoom) setCurrentMembers([]);

        if (startSession || isRestoringSaved) {
            saveSoloGameSnapshot(nextState, roomId, nextBg?.id || null);
        }

        if (startSession) {
            const isExistingChannel = Boolean(client && client.currentGameId === roomId && client.gameChannel);
            if (isExistingChannel) {
                client.broadcastGameEvent(roomId, 'new-puzzle-accept', {
                    gameState: serializeGameState(nextState),
                    boardBackgroundId: nextBg?.id || null,
                });
            }
            ensureHostOnlineSession(nextState, roomId, 'solo');
        }

        announce(isRestoringSaved
            ? `Resumed ${specInfo.shortLabel} ${nextState.difficulty} Solo puzzle.`
            : `New ${specInfo.shortLabel} ${diff} Sudoku puzzle ready.`);
    }, [
        joinRequests,
        announce,
        clearUnitCelebration,
        ensureHostOnlineSession,
        onlineClientRef,
        setBoardBackground,
        setCurrentMembers,
        setDifficulty,
        setGameState,
        updateSession,
        setVariant,
        stateRef,
        ticTacToe,
        resetBoardInteraction,
    ]);

    const resumeOnlineGame = useCallback((gameId, { forceSpectate = false } = {}) => {
        clearGameLinkTimer();
        verifyingGameIdRef.current = null;
        joinRequests.cancel();
        respondToQueuedJoinRequests({ stateRef, onlineClientRef, setIncomingJoinRequests, accepted: false, reason: 'declined' });
        clearUnitCelebration();
        onlineClientRef.current?.leaveLobby();
        resetBoardInteraction();
        setCurrentMembers([]);

        if (!isValidGameId(gameId)) {
            markGameLinkEnded();
            return;
        }

        const snapshot = loadOnlineGameSnapshot(gameId);
        const stored = loadParticipantSession(gameId);
        // The original host can reopen their own saved room. Remote guests and
        // spectators must establish current host presence and receive a live board.
        if (!forceSpectate && stored?.role === 'host' && snapshot?.gameState) {
            setGameLinkStatus('idle');
            setGameState(snapshot.gameState);
            updateSession({ rematchRequestedBy: snapshot.rematchRequestedBy });
            setBoardBackground(getBoardBackgroundById(snapshot.boardBackgroundId) || selectBoardBackground({ seed: gameId }));
            joinAsOnlinePlayer(gameId, stored.role, snapshot.gameState);
            return;
        }

        verifyingGameIdRef.current = gameId;
        setGameLinkStatus('verifying');
        updateSession({ isPlayingGame: false, isSpectating: false, myRole: 'spectator', onlineGameId: gameId });
        setBoardBackground(selectBoardBackground({ seed: gameId }));

        const deadline = Date.now() + REMOTE_GAME_VERIFY_TIMEOUT_MS;
        let verified = false;
        let liveSnapshot = null;
        let members = [];
        const isVerifying = () => verifyingGameIdRef.current === gameId && !verified;
        const scheduleTimeout = (delay) => {
            clearGameLinkTimer();
            gameLinkTimerRef.current = setTimeout(() => {
                if (isVerifying()) markGameLinkEnded();
            }, delay);
        };
        scheduleTimeout(REMOTE_GAME_VERIFY_TIMEOUT_MS);

        const confirmActiveRoom = () => {
            if (!isVerifying() || !liveSnapshot) return;
            const host = members.find((member) => member.role === 'host'
                && member.serverClientId === liveSnapshot.serverClientId);
            if (!host) return;

            verified = true;
            clearGameLinkTimer();
            verifyingGameIdRef.current = null;
            const policy = normalizeJoinPolicy(host.join_policy);
            setHostJoinPolicy(policy);
            enterSpectatorView(gameId, 'Joined live match as spectator. Tap Join Game to request co-op.');
            setSpectatedGameMode(host.game_mode || null);
            // Apply the validated full board before exposing spectator controls or
            // joining as a guest. Recovered history alone can never confirm a room.
            handleRemoteGameEvent('sync', liveSnapshot.data);
            const board = stateRef.current.gameState;
            if (!forceSpectate && (stored?.role === 'guest' || (policy === 'auto' && board.status !== 'solved'))) {
                saveParticipantSession(gameId, 'guest');
                replaceBrowserUrl(`/games/${gameId}`);
                joinAsOnlinePlayer(gameId, 'guest', board);
            } else {
                replaceBrowserUrl(`/games/${gameId}?watch=1`);
            }
            setGameLinkStatus('idle');
        };

        const updatePresence = (nextMembers) => {
            members = nextMembers;
            if (verified) {
                handleGamePresenceChange(members);
                const host = members.find((member) => member.role === 'host');
                setSpectatedGameMode(host?.game_mode || null);
                return;
            }
            if (!isVerifying()) return;
            setCurrentMembers(members);
            const host = members.find((member) => member.role === 'host');
            const remaining = Math.max(0, deadline - Date.now());
            scheduleTimeout(host ? remaining : Math.min(remaining, REMOTE_GAME_NO_HOST_GRACE_MS));
            confirmActiveRoom();
        };

        onlineClientRef.current?.joinGameChannel(gameId, {
            role: 'spectator',
            onEvent: (type, data, source) => {
                if (verified) {
                    handleRemoteGameEvent(type, data);
                    return;
                }
                if (!isVerifying() || source?.replayed !== false || source.role !== 'host' || !source.serverClientId) return;
                if (!['sync', 'init', 'ping', 'new-puzzle-accept'].includes(type) || !hydrateGameState(data?.gameState)) return;
                liveSnapshot = { data, serverClientId: source.serverClientId };
                confirmActiveRoom();
            },
            onPresenceChange: (nextMembers) => updatePresence(nextMembers || onlineClientRef.current?.getGameMembers() || []),
            onMemberJoin: (member) => {
                if (verified) handleGameMemberJoin(member);
                else updatePresence(onlineClientRef.current?.getGameMembers() || [...members, member]);
            },
            onMemberLeave: (member) => {
                if (verified) handleGameMemberLeave(member);
                else updatePresence(onlineClientRef.current?.getGameMembers() || members.filter((existing) => existing.id !== member.id));
            },
            onIncompatibleClient: handleIncompatibleClient,
        });
    }, [
        clearGameLinkTimer,
        clearUnitCelebration,
        enterSpectatorView,
        handleGameMemberJoin,
        handleGameMemberLeave,
        handleGamePresenceChange,
        handleIncompatibleClient,
        handleRemoteGameEvent,
        joinAsOnlinePlayer,
        joinRequests,
        markGameLinkEnded,
        onlineClientRef,
        resetBoardInteraction,
        setBoardBackground,
        setCurrentMembers,
        setGameState,
        setHostJoinPolicy,
        setIncomingJoinRequests,
        setSpectatedGameMode,
        stateRef,
        updateSession,
    ]);

    const spectateGame = useCallback((gameId) => {
        if (!isValidGameId(gameId)) return;
        const room = stateRef.current.activeLobbyRooms.find((entry) => entry.game_id === gameId);
        if (requiresLobbyUpgrade(room)) return;
        updateBrowserUrl(`/games/${gameId}?watch=1`);
        resumeOnlineGame(gameId, { forceSpectate: true });
    }, [requiresLobbyUpgrade, resumeOnlineGame, stateRef]);

    const dismissEndedGameLink = useCallback((targetTab = 'play') => {
        clearGameLinkTimer();
        verifyingGameIdRef.current = null;
        onlineClientRef.current?.leaveGameChannel();
        onlineClientRef.current?.leaveLobby();
        setCurrentMembers([]);
        setGameLinkStatus('idle');
        if (targetTab === 'watch') {
            replaceBrowserUrl('/watch');
            updateSession({ navTab: 'watch', mode: 'watch', isPlayingGame: false, isSpectating: false, onlineGameId: null, myRole: null });
            openWatchDirectory();
            return;
        }
        replaceBrowserUrl('/');
        updateSession({ navTab: targetTab, isPlayingGame: false, isSpectating: false, onlineGameId: null, myRole: 'host' });
        startNewSoloGame(null, null, { restoreSaved: true, startSession: false });
    }, [clearGameLinkTimer, onlineClientRef, openWatchDirectory, setCurrentMembers, startNewSoloGame, updateSession]);

    const handleReconnect = useCallback(() => {
        if (stateRef.current.navTab === 'watch' && !stateRef.current.isSpectating) {
            setLobbyTimedOut(false);
            setIsLobbyLoading(true);
            startLobbyLoadTimer();
        }
        onlineClientRef.current?.client?.connect();
        showFeedback('Reconnecting to live server...');
    }, [onlineClientRef, showFeedback, startLobbyLoadTimer, stateRef]);

    useEffect(() => {
        if (playerName) {
            onlineClientRef.current?.updatePlayerName?.(playerName);
            syncLobbyProgress();
        }
    }, [onlineClientRef, playerName, syncLobbyProgress]);

    useEffect(() => {
        const client = new OnlineGameClient({
            playerName,
            onConnectionChange: (status) => {
                setConnectionStatus(status);
                if (status === 'failed' || status === 'disconnected' || status === 'unavailable') {
                    clearLobbyLoadTimer();
                    setIsLobbyLoading(false);
                }
                if ((status === 'failed' || status === 'unavailable') && verifyingGameIdRef.current) {
                    markGameLinkEnded();
                }
            },
        });
        onlineClientRef.current = client;

        if (initialRoute.initialInvalidGameLink) {
            resumeOnlineGame(null);
        } else if (initialRoute.initialGameId) {
            resumeOnlineGame(initialRoute.initialGameId, { forceSpectate: initialRoute.initialWatch });
        } else if (initialRoute.initialMode === 'watch') {
            openWatchDirectory();
        } else {
            startNewSoloGame(null, null, { restoreSaved: true, startSession: false });
        }

        const stopDeepLinks = registerAppDeepLinkListener((url) => {
            const parsed = parseGameDeepLink(url);
            if (!parsed) return;
            if (parsed.invalidGameLink || !parsed.gameId) {
                resumeOnlineGame(null);
                return;
            }
            resumeOnlineGame(parsed.gameId, { forceSpectate: parsed.watch });
        });

        const cleanup = () => {
            stopDeepLinks();
            client.disconnect();
        };
        const handlePageHide = (event) => {
            if (event.persisted) client.suspend();
            else cleanup();
        };
        const handlePageShow = (event) => {
            if (event.persisted) client.resume();
        };
        window.addEventListener('pagehide', handlePageHide);
        window.addEventListener('pageshow', handlePageShow);

        return () => {
            clearLobbyLoadTimer();
            clearGameLinkTimer();
            window.removeEventListener('pagehide', handlePageHide);
            window.removeEventListener('pageshow', handlePageShow);
            cleanup();
        };
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    return {
        persistSnapshotIfNeeded,
        syncLobbyProgress,
        openWatchDirectory,
        handleRespondJoinRequest,
        clearHintsForCell,
        buildSyncPayload,
        spectateGame,
        cancelPendingJoinRequest,
        joinWatchGame,
        ensureHostOnlineSession,
        startNewSoloGame,
        resumeOnlineGame,
        handleReconnect,
        isLobbyLoading,
        lobbyTimedOut,
        gameLinkStatus,
        dismissEndedGameLink,
    };
}
