import { useCallback } from 'react';
import { hasRematchPartner } from '../domain/coop-rematch.js';
import { rememberCoopPlayers } from '../domain/game-contributions.js';
import {
    getVariantSpec,
    inferVariantFromBoardLength,
    normalizeVariant,
} from '../domain/sudoku-variants.js';
import {
    createSudokuGame,
    serializeGameState,
} from '../domain/sudoku-engine.js';
import { selectBoardBackground } from '../services/board-backgrounds.js';
import {
    clearOnlineGameSnapshot,
    clearParticipantSession,
    clearSoloGameSnapshot,
    loadSoloGameSnapshot,
    saveOnlineGameSnapshot,
    saveSoloGameSnapshot,
} from '../services/online-state-storage.js';
import { hasUnsavedProgress, normalizePathname, updateBrowserUrl } from '../utils/app-routing.js';
import { setStorageItem } from '../utils/storage.js';
import { clearPendingJoinState, respondToQueuedJoinRequests } from '../services/join-transitions.js';

function hasPartnerOnline(cur) {
    return cur.currentMembers.some(
        (m) => m.role !== cur.myRole && (m.role === 'host' || m.role === 'guest'),
    );
}

/**
 * Manages navigation tabs, mode switching, legal pages, setup actions, and new puzzle/rematch flows.
 */
export function useNavigationAndSetup({
    isNativeApp,
    stateRef,
    updateSession,
    onlineClientRef,
    pendingJoinTimerRef,
    cellRefs,
    setDifficulty,
    setVariant,
    setGameState,
    setBoardBackground,
    setCurrentMembers,
    setHintsMap,
    setSelectedIndex,
    setActiveDigit,
    setNotesMode,
    setHostJoinPolicy,
    setIncomingJoinRequests,
    setPendingJoinRequest,
    setPendingConfirm,
    setLegalPage,
    clearRemoteCursors,
    clearBoardInteraction,
    clearUnitCelebration,
    persistSnapshotIfNeeded,
    syncLobbyProgress,
    openWatchDirectory,
    ensureHostOnlineSession,
    startNewSoloGame,
    broadcastCursor,
    broadcastActiveDigit,
    resetTicTacToe = () => {},
    announce,
    showFeedback,
}) {
    const executeSwitchMode = useCallback((newMode) => {
        clearUnitCelebration();
        clearPendingJoinState({
            pendingJoinTimerRef,
            stateRef,
            onlineClientRef,
            setPendingJoinRequest,
        });
        respondToQueuedJoinRequests({
            stateRef,
            onlineClientRef,
            setIncomingJoinRequests,
            accepted: false,
            reason: 'declined',
        });

        onlineClientRef.current?.disconnect();
        clearRemoteCursors();
        setActiveDigit(null);
        setHostJoinPolicy('confirm');

        if (newMode === 'watch') {
            updateSession({
                navTab: 'watch',
                mode: 'watch',
                isSpectating: false,
                onlineGameId: null,
                myRole: null,
            });
            setCurrentMembers([]);
            setHintsMap(new Map());
            updateBrowserUrl('/');
            openWatchDirectory();
            return;
        }

        updateSession({
            navTab: 'play', isPlayingGame: false, isSpectating: false, onlineGameId: null, myRole: null,
        });
        setHintsMap(new Map());
        setCurrentMembers([]);
        updateBrowserUrl('/');
        startNewSoloGame(null, null, { restoreSaved: true, startSession: false });
    }, [
        clearRemoteCursors,
        clearUnitCelebration,
        onlineClientRef,
        openWatchDirectory,
        pendingJoinTimerRef,
        setActiveDigit,
        setCurrentMembers,
        setHintsMap,
        setHostJoinPolicy,
        setIncomingJoinRequests,
        updateSession,
        setPendingJoinRequest,
        startNewSoloGame,
        stateRef,
    ]);

    const switchMode = useCallback((newMode) => {
        const cur = stateRef.current;
        if (cur.mode === newMode && !cur.isSpectating) {
            updateSession({ navTab: newMode === 'watch' ? 'watch' : 'play' });
            return;
        }

        const hasPartner = hasPartnerOnline(cur);
        if (!cur.isSpectating && (cur.mode === 'online' || hasPartner) && hasUnsavedProgress(cur.gameState)) {
            const targetNames = {
                solo: 'Solo',
                watch: 'Watch Live',
            };
            setPendingConfirm({
                title: `Switch to ${targetNames[newMode] || newMode}?`,
                message: 'Leaving this co-op room will disconnect you from the current match.',
                confirmLabel: `Switch to ${targetNames[newMode] || newMode}`,
                cancelLabel: 'Stay in Co-op',
                onConfirm: () => executeSwitchMode(newMode),
            });
            return;
        }

        executeSwitchMode(newMode);
    }, [executeSwitchMode, updateSession, setPendingConfirm, stateRef]);

    const openLegalPage = useCallback((page) => {
        if (isNativeApp) return;
        setLegalPage(page);
        updateBrowserUrl(page === 'privacy' ? '/privacy' : '/impressum');
    }, [isNativeApp, setLegalPage]);

    const closeLegalPage = useCallback(() => {
        setLegalPage(null);
        updateBrowserUrl('/');
    }, [setLegalPage]);

    const handleSelectNavTab = useCallback((targetTab) => {
        setLegalPage(null);
        if (!isNativeApp && typeof window !== 'undefined') {
            const path = normalizePathname(window.location.pathname);
            if (path === '/privacy' || path === '/impressum') {
                updateBrowserUrl('/');
            }
        }
        if (targetTab === 'settings') {
            updateSession({ navTab: 'settings' });
            return;
        }
        if (targetTab === 'stamps') {
            updateSession({ navTab: 'stamps' });
            return;
        }
        if (targetTab === 'watch') {
            if (stateRef.current.mode === 'watch') {
                updateSession({ navTab: 'watch' });
            } else {
                switchMode('watch');
            }
            return;
        }
        if (stateRef.current.mode === 'watch') {
            switchMode('solo');
        } else {
            updateSession({ navTab: 'play' });
        }
    }, [isNativeApp, setLegalPage, updateSession, stateRef, switchMode]);

    const exitSpectating = useCallback(() => {
        clearPendingJoinState({
            pendingJoinTimerRef,
            stateRef,
            onlineClientRef,
            setPendingJoinRequest,
        });
        onlineClientRef.current?.leaveGameChannel();
        updateSession({ navTab: 'watch', mode: 'watch', onlineGameId: null, isSpectating: false, myRole: null });
        setHostJoinPolicy('confirm');
        clearRemoteCursors();
        setCurrentMembers([]);
        setHintsMap(new Map());
        updateBrowserUrl('/');
        openWatchDirectory();
    }, [
        clearRemoteCursors,
        onlineClientRef,
        openWatchDirectory,
        pendingJoinTimerRef,
        setCurrentMembers,
        setHintsMap,
        setHostJoinPolicy,
        updateSession,
        setPendingJoinRequest,
        stateRef,
    ]);

    const detachCoopToSolo = useCallback((cur, roomId = null) => {
        onlineClientRef.current?.leaveGameChannel();
        onlineClientRef.current?.leaveLobby();
        updateSession({
            mode: 'solo', myRole: 'host', onlineGameId: roomId, hasStartedPuzzle: cur.gameState?.status !== 'solved',
        });
        setCurrentMembers([]);
        clearRemoteCursors();
        updateSession({ rematchRequestedBy: null });
        setHintsMap(new Map());
        updateBrowserUrl('/');
        if (cur.gameState && cur.gameState.status !== 'solved') {
            saveSoloGameSnapshot(cur.gameState, roomId, cur.boardBackground?.id || null);
        }
    }, [
        clearRemoteCursors,
        onlineClientRef,
        setCurrentMembers,
        setHintsMap,
        updateSession,
    ]);

    const closeCompletedCoop = useCallback(() => {
        const cur = stateRef.current;
        if (cur.isSpectating || !cur.onlineGameId || cur.gameState.status !== 'solved') return;
        saveOnlineGameSnapshot(cur.onlineGameId, cur.gameState, null, cur.boardBackground?.id);
        clearParticipantSession(cur.onlineGameId);
        detachCoopToSolo(cur);
    }, [detachCoopToSolo, stateRef]);

    const handleCancelRematch = useCallback(() => {
        const cur = stateRef.current;
        if (!cur.onlineGameId) return;
        updateSession({ rematchRequestedBy: null });
        persistSnapshotIfNeeded(cur.gameState, null);
        onlineClientRef.current?.broadcastGameEvent(cur.onlineGameId, 'new-puzzle-cancel', { role: cur.myRole });
        showFeedback('New puzzle request cancelled.');
    }, [onlineClientRef, persistSnapshotIfNeeded, updateSession, showFeedback, stateRef]);

    const startNewPuzzleConfirmed = useCallback(() => {
        const cur = stateRef.current;
        const partnerOnline = hasRematchPartner(cur.myRole, cur.currentMembers);
        const isCoopSession = cur.mode === 'online' || partnerOnline;

        if (!partnerOnline && cur.gameState.status === 'solved' && (isCoopSession || cur.gameState.wasMultiplayer)) {
            closeCompletedCoop();
            startNewSoloGame();
            return;
        }
        if (!isCoopSession) {
            startNewSoloGame();
            return;
        }

        if (!partnerOnline || (cur.rematchRequestedBy && cur.rematchRequestedBy !== cur.myRole)) {
            const targetVariant = normalizeVariant(
                cur.gameState.variant || inferVariantFromBoardLength(cur.gameState.board?.length),
            );
            resetTicTacToe();
            const nextState = rememberCoopPlayers(
                createSudokuGame({ difficulty: cur.difficulty, variant: targetVariant }), cur.currentMembers,
            );
            const nextBg = selectBoardBackground({ previousId: cur.boardBackground?.id });
            setGameState(nextState);
            setBoardBackground(nextBg);
            clearBoardInteraction();
            setNotesMode(false);
            persistSnapshotIfNeeded(nextState, null, nextBg?.id || null);
            onlineClientRef.current?.broadcastGameEvent(cur.onlineGameId, 'new-puzzle-accept', {
                gameState: serializeGameState(nextState),
                boardBackgroundId: nextBg?.id || null,
            });
            syncLobbyProgress(nextState);
            announce('New co-op puzzle started.');
        } else {
            updateSession({ rematchRequestedBy: cur.myRole });
            persistSnapshotIfNeeded(cur.gameState, cur.myRole);
            onlineClientRef.current?.broadcastGameEvent(cur.onlineGameId, 'new-puzzle-request', { role: cur.myRole });
            showFeedback('New puzzle requested. Waiting for your partner.');
        }
    }, [
        announce,
        clearBoardInteraction,
        closeCompletedCoop,
        onlineClientRef,
        persistSnapshotIfNeeded,
        setBoardBackground,
        setGameState,
        setNotesMode,
        updateSession,
        showFeedback,
        startNewSoloGame,
        resetTicTacToe,
        stateRef,
        syncLobbyProgress,
    ]);

    const handleNewPuzzleAction = useCallback(() => {
        const cur = stateRef.current;
        const partnerOnline = hasRematchPartner(cur.myRole, cur.currentMembers);

        if ((cur.mode === 'online' || partnerOnline) && partnerOnline) {
            startNewPuzzleConfirmed();
            return;
        }

        if (hasUnsavedProgress(cur.gameState)) {
            setPendingConfirm({
                title: 'Start a new puzzle?',
                message: 'Your current puzzle progress will be replaced by a new board.',
                confirmLabel: 'Start New Puzzle',
                cancelLabel: 'Keep Current Puzzle',
                onConfirm: () => startNewPuzzleConfirmed(),
            });
            return;
        }

        startNewPuzzleConfirmed();
    }, [setPendingConfirm, startNewPuzzleConfirmed, stateRef]);

    const handleDifficultyChange = useCallback((nextDiff) => {
        const cur = stateRef.current;
        if (nextDiff === cur.difficulty) return;

        const partnerOnline = hasPartnerOnline(cur);
        const applyDifficulty = () => {
            setDifficulty(nextDiff);
            setStorageItem('sudoku_difficulty', nextDiff);
            if (cur.isPlayingGame && cur.mode === 'solo' && !cur.isSpectating) {
                startNewSoloGame(nextDiff, cur.variant);
            }
        };

        if (cur.isPlayingGame && cur.mode === 'solo' && (hasUnsavedProgress(cur.gameState) || partnerOnline)) {
            const label = nextDiff.charAt(0).toUpperCase() + nextDiff.slice(1);
            setPendingConfirm({
                title: `Switch to ${label}?`,
                message: partnerOnline
                    ? 'Changing difficulty starts a new board for you and your partner.'
                    : 'Changing difficulty starts a new board and clears your current progress.',
                confirmLabel: `Start ${label} Puzzle`,
                cancelLabel: 'Keep Current Puzzle',
                onConfirm: applyDifficulty,
            });
            return;
        }

        applyDifficulty();
    }, [setDifficulty, setPendingConfirm, startNewSoloGame, stateRef]);

    const handleVariantChange = useCallback((nextVariantRaw) => {
        const cur = stateRef.current;
        const nextVariant = normalizeVariant(nextVariantRaw);
        if (nextVariant === cur.variant) return;

        const partnerOnline = hasPartnerOnline(cur);
        const applyVariant = () => {
            setVariant(nextVariant);
            setStorageItem('sudoku_variant', nextVariant);
            if (cur.isPlayingGame && cur.mode === 'solo' && !cur.isSpectating) {
                startNewSoloGame(cur.difficulty, nextVariant);
            }
        };

        if (cur.isPlayingGame && cur.mode === 'solo' && (hasUnsavedProgress(cur.gameState) || partnerOnline)) {
            const specInfo = getVariantSpec(nextVariant);
            setPendingConfirm({
                title: `Switch to ${specInfo.label}?`,
                message: partnerOnline
                    ? 'Changing grid size starts a new board for you and your partner.'
                    : 'Changing grid size starts a new board and clears your current progress.',
                confirmLabel: `Play ${specInfo.shortLabel}`,
                cancelLabel: 'Keep Current Puzzle',
                onConfirm: applyVariant,
            });
            return;
        }

        applyVariant();
    }, [setPendingConfirm, setVariant, startNewSoloGame, stateRef]);

    const handlePlayFromSetup = useCallback(() => {
        const cur = stateRef.current;
        const partnerOnline = hasPartnerOnline(cur);
        const isCoop = cur.mode === 'online' || partnerOnline;

        const launchGame = () => {
            const curState = stateRef.current.gameState;
            const curVar = normalizeVariant(curState.variant || inferVariantFromBoardLength(curState.board?.length));
            const matchesSelection = curVar === cur.variant && (curState.requestedDifficulty || curState.difficulty) === cur.difficulty;

            if (!hasUnsavedProgress(curState) && !isCoop && matchesSelection && curState.status !== 'solved') {
                updateSession({ navTab: 'play', isPlayingGame: true, hasStartedPuzzle: true });
                setSelectedIndex(0);
                saveSoloGameSnapshot(curState, stateRef.current.onlineGameId, stateRef.current.boardBackground?.id || null);
                ensureHostOnlineSession(curState, stateRef.current.onlineGameId, 'solo');
                broadcastCursor(0);
                broadcastActiveDigit(null);
                requestAnimationFrame(() => cellRefs.current[0]?.focus());
                return;
            }

            if (isCoop) {
                onlineClientRef.current?.disconnect();
                updateSession({ onlineGameId: null, myRole: null });
                setCurrentMembers([]);
                updateBrowserUrl('/');
            }

            updateSession({ navTab: 'play', isPlayingGame: true });
            startNewSoloGame(cur.difficulty, cur.variant, { startSession: true });
            setSelectedIndex(0);
            broadcastCursor(0);
            broadcastActiveDigit(null);
            requestAnimationFrame(() => cellRefs.current[0]?.focus());
        };

        if (isCoop && partnerOnline && hasUnsavedProgress(cur.gameState)) {
            setPendingConfirm({
                title: 'Start a new solo puzzle?',
                message: 'Leaving this co-op room will disconnect you from your partner.',
                confirmLabel: 'Start New Puzzle',
                cancelLabel: 'Stay in Co-op',
                onConfirm: launchGame,
            });
            return;
        }

        if (hasUnsavedProgress(cur.gameState) && cur.gameState?.status !== 'solved') {
            const curVar = normalizeVariant(
                cur.gameState.variant || inferVariantFromBoardLength(cur.gameState.board?.length),
            );
            const curSpec = getVariantSpec(curVar);
            const diffKey = cur.gameState.requestedDifficulty || cur.gameState.difficulty || 'medium';
            const m = cur.messages || {};
            const diffLabels = {
                easy: m.diffEasy || 'Easy',
                medium: m.diffMedium || 'Medium',
                hard: m.diffHard || 'Hard',
                expert: m.diffExpert || 'Expert',
            };
            const activeDiffLabel = diffLabels[diffKey] || diffLabels.medium;
            setPendingConfirm({
                title: m.confirmOverwriteSoloTitle || 'Start a new puzzle?',
                message: (m.confirmOverwriteSoloMessage || 'Your current {variant} {difficulty} puzzle will be lost.')
                    .replace('{variant}', curSpec.shortLabel)
                    .replace('{difficulty}', activeDiffLabel),
                confirmLabel: m.confirmOverwriteSoloConfirm || 'Start New Puzzle',
                cancelLabel: m.confirmOverwriteSoloCancel || 'Keep Current',
                onConfirm: launchGame,
            });
            return;
        }

        launchGame();
    }, [
        broadcastActiveDigit,
        broadcastCursor,
        cellRefs,
        ensureHostOnlineSession,
        onlineClientRef,
        setCurrentMembers,
        updateSession,
        setPendingConfirm,
        setSelectedIndex,
        startNewSoloGame,
        stateRef,
    ]);

    const handleResumeFromSetup = useCallback(() => {
        const curState = stateRef.current.gameState;
        const resumedVar = normalizeVariant(curState.variant || inferVariantFromBoardLength(curState.board?.length));
        setVariant(resumedVar);
        setStorageItem('sudoku_variant', resumedVar);
        const resumedDifficulty = curState.requestedDifficulty || curState.difficulty;
        if (resumedDifficulty) {
            setDifficulty(resumedDifficulty);
            setStorageItem('sudoku_difficulty', resumedDifficulty);
        }
        updateSession({ navTab: 'play', isPlayingGame: true });
        setSelectedIndex(0);
        if (stateRef.current.myRole === 'host' && !stateRef.current.isSpectating && stateRef.current.onlineGameId) {
            ensureHostOnlineSession(curState, stateRef.current.onlineGameId, stateRef.current.mode);
            broadcastCursor(0);
            broadcastActiveDigit(null);
        }
        requestAnimationFrame(() => cellRefs.current[0]?.focus());
    }, [
        broadcastActiveDigit,
        broadcastCursor,
        cellRefs,
        ensureHostOnlineSession,
        setDifficulty,
        updateSession,
        setSelectedIndex,
        setVariant,
        stateRef,
    ]);

    const handleContinueSolo = useCallback(() => {
        const cur = stateRef.current;
        if (cur.isSpectating) return;
        const roomId = cur.onlineGameId;
        detachCoopToSolo(cur, roomId);
        if (roomId) ensureHostOnlineSession(cur.gameState, roomId, 'solo');
        showFeedback('Continuing as a solo game.');
        announce('Continuing current board as a solo game.');
    }, [announce, detachCoopToSolo, ensureHostOnlineSession, showFeedback, stateRef]);

    const handleBackToSetup = useCallback(() => {
        updateSession({ isPlayingGame: false });
        const cur = stateRef.current;
        const hasPartner = hasPartnerOnline(cur);
        respondToQueuedJoinRequests({
            stateRef,
            onlineClientRef,
            setIncomingJoinRequests,
            accepted: false,
            reason: 'declined',
        });
        if (cur.gameState.status === 'solved' && (cur.mode === 'online' || hasPartner || cur.gameState.wasMultiplayer)) {
            closeCompletedCoop();
            return;
        }
        if (cur.myRole === 'guest' || (!hasPartner && cur.mode === 'online')) {
            detachCoopToSolo(cur);
            return;
        }
        if (!hasPartner && cur.myRole === 'host') {
            onlineClientRef.current?.leaveLobby();
        }
    }, [closeCompletedCoop, detachCoopToSolo, onlineClientRef, setIncomingJoinRequests, updateSession, stateRef]);

    const handleAbortGame = useCallback(() => {
        const { isPlayingGame, isSpectating, mode, myRole, onlineGameId } = stateRef.current;
        if (!isPlayingGame || isSpectating) return;
        const isSavedHostGame = myRole === 'host' && onlineGameId && loadSoloGameSnapshot()?.roomId === onlineGameId;
        if (mode === 'solo' || isSavedHostGame) clearSoloGameSnapshot();
        clearParticipantSession(onlineGameId);
        clearOnlineGameSnapshot(onlineGameId);
        resetTicTacToe();
        executeSwitchMode('solo');
    }, [executeSwitchMode, resetTicTacToe, stateRef]);

    return {
        switchMode,
        openLegalPage,
        closeLegalPage,
        handleSelectNavTab,
        exitSpectating,
        handleCancelRematch,
        handleNewPuzzleAction,
        handleDifficultyChange,
        handleVariantChange,
        handlePlayFromSetup,
        handleResumeFromSetup,
        handleContinueSolo,
        handleBackToSetup,
        handleAbortGame,
        closeCompletedCoop,
    };
}
