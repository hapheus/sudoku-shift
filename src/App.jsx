import './f7-init.js';
import { App as F7App } from 'framework7-react';
import { useLandscapeLayout } from './hooks/useLandscapeLayout.js';
import { LandscapeArtwork, NightGhostArtwork } from './components/LandscapeArtwork.jsx';
import { selectLandscapeArtwork } from './services/landscape-artwork.js';
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createCoopFistBumpTracker } from './domain/coop-fist-bump.js';
import { COMPLETED_COOP_GRACE_MS, hasRematchPartner } from './domain/coop-rematch.js';
import { advanceKonamiState, createKonamiState } from './domain/konami-code.js';
import {
    formatCellCoord,
    inferVariantFromBoardLength,
    normalizeVariant,
} from './domain/sudoku-variants.js';
import { createSudokuGame, detectNewlyCompletedUnits } from './domain/sudoku-engine.js';
import { formatPlayerTag } from './services/player-name.js';
import { getOrCreateClientId } from './services/ws-config.js';
import { ALLOWED_REACTIONS, aggregateHintsByCell } from './utils/watcher-helpers.js';
import {
    hasUnsavedProgress,
    isEmbeddedSubpathApp,
    isNativeCapacitorApp,
    parseInitialRoute,
} from './utils/app-routing.js';
import { getStorageItem } from './utils/storage.js';
import { useAppPreferences } from './hooks/useAppPreferences.js';
import { useAudioPlayers } from './hooks/useAudioPlayers.js';
import { useBoardActions } from './hooks/useBoardActions.js';
import { useBoardState } from './hooks/useBoardState.js';
import { useFeedbackTimers } from './hooks/useFeedbackTimers.js';
import { useGameTimersAndModals } from './hooks/useGameTimersAndModals.js';
import { useKeyboardNavigation } from './hooks/useKeyboardNavigation.js';
import { useNavigationAndSetup } from './hooks/useNavigationAndSetup.js';
import { canScheduleNightGhost, isNightGhostScene, useNightGhost, useScheduledNightGhost } from './hooks/useNightGhost.js';
import { useOnlineSession } from './hooks/useOnlineSession.js';
import { useStamps } from './hooks/useStamps.js';
import { useStampGameTracking } from './hooks/useStampGameTracking.js';
import { useEasterEggs } from './hooks/useEasterEggs.js';
import { useTicTacToe } from './hooks/useTicTacToe.js';
import { SessionNotices } from './components/SessionNotices.jsx';
import { GamePlayView } from './components/GamePlayView.jsx';
import { GameToolbar } from './components/GameToolbar.jsx';
import { SetupView } from './components/SetupView.jsx';
import { StampsView } from './components/StampsView.jsx';
import { StampCelebration, StampTabRevealEffect } from './components/StampCelebration.jsx';
import { EasterEggEffects } from './components/EasterEggEffects.jsx';
import { SettingsCatPeek } from './components/SettingsCatPeek.jsx';
import { WatchDirectory } from './components/WatchDirectory.jsx';
import { EndedGameView } from './components/EndedGameView.jsx';
import { InviteDialog } from './components/InviteDialog.jsx';
import { JoinLinkWelcomeDialog } from './components/JoinLinkWelcomeDialog.jsx';
import {
    getNextJoinPolicy,
} from './services/join-settings.js';
import {
    buildInviteSharePayload,
    buildInviteUrl,
} from './services/invite-share.js';
import { generateGameId } from './services/online-game-client.js';
import { PlayerControls } from './components/PlayerControls.jsx';
import { WatcherInteractions } from './components/WatcherInteractions.jsx';
import { HelpDialog } from './components/HelpDialog.jsx';
import { TutorialDialog } from './components/TutorialDialog.jsx';
import { BottomNav } from './components/BottomNav.jsx';
import { SettingsPanel } from './components/SettingsPanel.jsx';
import { LegalPage } from './components/LegalPage.jsx';
import {
    loadCompletedTutorialLessons,
    loadTutorialHintDismissed,
    saveCompletedTutorialLessons,
    saveTutorialHintDismissed,
} from './services/tutorial-progress.js';

function getRestartState(messages, partnerOnline, rematchRequestedBy, myRole) {
    if (!partnerOnline || !rematchRequestedBy) {
        return { restartLabel: messages.newPuzzle, restartDisabled: false, isWaitingForRematch: false };
    }
    const isWaitingForRematch = rematchRequestedBy === myRole;
    const restartLabel = isWaitingForRematch ? messages.waitingPartner : messages.acceptNewPuzzle;
    return { restartLabel, restartDisabled: isWaitingForRematch, isWaitingForRematch };
}

function resolveEffectiveJoinPolicy(override, onlineGameId, globalPolicy) {
    if (override && onlineGameId && override.gameId === onlineGameId) {
        return override.policy;
    }
    return globalPolicy;
}

function isTempJoinsEnabled(override, onlineGameId, globalPolicy) {
    return Boolean(override && onlineGameId && override.gameId === onlineGameId && globalPolicy === 'disabled');
}

function shouldUnlockOpenInvitation(currentMembers, onlineGameId, invitedGameId, myRole) {
    return Boolean(
        onlineGameId
        && invitedGameId === onlineGameId
        && myRole === 'host'
        && currentMembers.some((m) => m.role === 'guest'),
    );
}

function buildResumableGame(canResumeGame, gameState, fallbackDifficulty) {
    if (!canResumeGame) return null;
    return {
        variant: gameState.variant || inferVariantFromBoardLength(gameState.board?.length),
        difficulty: gameState.requestedDifficulty || gameState.difficulty || fallbackDifficulty,
    };
}

function isInitialWebJoinLink(isNativeApp, initialRoute) {
    return Boolean(
        !isNativeApp
        && initialRoute.initialMode === 'online'
        && initialRoute.initialGameId
        && !initialRoute.initialWatch,
    );
}

function shouldShowJoinLinkWelcome({ isNativeApp, dismissed, showGame, gameLinkStatus, myRole }) {
    return Boolean(!isNativeApp && !dismissed && showGame && gameLinkStatus === 'idle' && myRole !== 'host');
}

function getScreenVisibility({
    isNativeApp, legalPage, navTab, isPlayingGame, isSpectating, isRetroMode,
    landscapeLayout, isHelpOpen, isTutorialOpen, stampsTabUnlocked, gameLinkStatus = 'idle',
}) {
    const showLegalPage = !isNativeApp && Boolean(legalPage);
    const showGameLinkState = !showLegalPage && gameLinkStatus !== 'idle';
    const showGame = !showLegalPage && !showGameLinkState && ((navTab === 'play' && isPlayingGame) || (navTab === 'watch' && isSpectating));
    const showBottomNav = !showGame;
    const showGlobalRetroBar = isRetroMode && (showLegalPage || navTab !== 'play' || !isPlayingGame);
    const showStampsView = !showGameLinkState && navTab === 'stamps' && stampsTabUnlocked;

    const inlineGuide = landscapeLayout && !showBottomNav && isHelpOpen;
    const settingsGuide = landscapeLayout && !showGameLinkState && navTab === 'settings' && !showLegalPage && isHelpOpen;
    const setupTutorial = landscapeLayout && !showGameLinkState && navTab === 'play' && !isPlayingGame && !showLegalPage && isTutorialOpen;
    const settingsTutorial = landscapeLayout && !showGameLinkState && navTab === 'settings' && !showLegalPage && isTutorialOpen;

    return {
        showLegalPage, showGameLinkState, showGame, showBottomNav, showGlobalRetroBar, showStampsView,
        inlineGuide, settingsGuide, setupTutorial, settingsTutorial,
    };
}

function getCoopStatus({ session, currentMembers, gameState, clientId }) {
    const { myRole, mode, isPlayingGame, isSpectating, onlineGameId } = session;
    const partnerOnline = currentMembers.some(
        (m) => (m.role === 'host' || m.role === 'guest') && (clientId && m.id ? m.id !== clientId : m.role !== myRole),
    );
    const isCoopSession = !isSpectating && (mode === 'online' || partnerOnline || myRole === 'guest');
    const rematchPartnerOnline = hasRematchPartner(myRole, currentMembers);
    const completedCoop = isPlayingGame && !isSpectating && Boolean(onlineGameId)
        && gameState.status === 'solved' && (isCoopSession || gameState.wasMultiplayer);
    const completedCoopWithoutPartner = completedCoop && currentMembers.length > 0 && !rematchPartnerOnline;

    return { isCoopSession, rematchPartnerOnline, completedCoop, completedCoopWithoutPartner };
}

function canShowNavStamps({ isNativeApp, legalPage, navTab, isPlayingGame, isSpectating, openPanel }) {
    if (!isNativeApp && legalPage) return false;
    if ((navTab === 'play' && isPlayingGame) || (navTab === 'watch' && isSpectating)) return false;
    return openPanel === null;
}

function isSetupStampScene(isNavVisible, navTab) {
    return isNavVisible && navTab === 'play';
}

function getStampCelebrationAvailability({ pendingConfirm, openPanel, settingsCatOpen, isNativeApp, legalPage, isNavVisibleForStamps, gameState }) {
    return !pendingConfirm && !settingsCatOpen && openPanel === null && (isNativeApp || !legalPage)
        && (isNavVisibleForStamps || gameState.status === 'solved');
}

function getGameActionsVisibility({ mode, isSpectating, selectedIndex, activeDigit, gameState, hostOnline, hostJoinPolicy, ticTacToeActive, onlineGameId, isCoopSession, hasStartedPuzzle }) {
    return {
        showHints: mode === 'solo' || mode === 'online' || isSpectating,
        highlightedDigit: selectedIndex !== null && gameState.board[selectedIndex] > 0 ? gameState.board[selectedIndex] : activeDigit,
        canShift: selectedIndex !== null && !isSpectating,
        canUndo: Boolean(gameState.history?.length) && gameState.status !== "solved",
        canJoinSpectated: isSpectating && hostOnline && hostJoinPolicy !== 'disabled' && gameState.status !== 'solved' && !ticTacToeActive && Boolean(onlineGameId),
        canResumeGame: !isSpectating && mode !== 'watch' && gameState.status !== 'solved'
            && (hasStartedPuzzle || hasUnsavedProgress(gameState) || isCoopSession),
    };
}

function getPlayerEasterEggHandlers(isSpectating, easterEggs) {
    if (isSpectating) return {};
    return { onArtworkTap: easterEggs.handleArtworkTap, onGhostTap: easterEggs.handleGhostTap };
}

export function App() {
    const isNativeApp = isNativeCapacitorApp();
    const landscapeLayout = useLandscapeLayout();
    const [landscapeArtwork] = useState(() => selectLandscapeArtwork());
    const guideOpenerRef = useRef(null);
    const gameInfoOpenerRef = useRef(null);
    const tutorialOpenerRef = useRef(null);
    const [tutorialHintDismissed, setTutorialHintDismissed] = useState(() => loadTutorialHintDismissed());
    const [completedTutorialLessons, setCompletedTutorialLessons] = useState(() => loadCompletedTutorialLessons());
    const closePanel = useCallback(() => setOpenPanel(null), []);
    const openGuide = useCallback((event) => {
        guideOpenerRef.current = event?.currentTarget || document.activeElement;
        setOpenPanel('guide');
    }, []);
    const dismissTutorialHint = useCallback(() => {
        setTutorialHintDismissed(true);
        saveTutorialHintDismissed(true);
    }, []);
    const openTutorial = useCallback((event) => {
        tutorialOpenerRef.current = event?.currentTarget || document.activeElement;
        if (!tutorialHintDismissed) {
            setTutorialHintDismissed(true);
            saveTutorialHintDismissed(true);
        }
        setOpenPanel('tutorial');
    }, [tutorialHintDismissed]);
    const handleCompleteTutorialLesson = useCallback((lessonId) => {
        setCompletedTutorialLessons((prev) => {
            if (prev.includes(lessonId)) return prev;
            return saveCompletedTutorialLessons([...prev, lessonId]);
        });
    }, []);
    const initialRoute = useMemo(() => parseInitialRoute(), []);

    const [legalPage, setLegalPage] = useState(() => (
        isNativeApp ? null : (initialRoute.initialLegalPage || null)
    ));
    const [session, setSession] = useState(() => ({
        navTab: initialRoute.initialMode === 'watch' || initialRoute.initialWatch ? 'watch' : 'play',
        isPlayingGame: false,
        hasStartedPuzzle: false,
        mode: initialRoute.initialMode,
        isSpectating: false,
        onlineGameId: initialRoute.initialGameId,
        myRole: null,
        rematchRequestedBy: null,
    }));
    const { navTab, isPlayingGame, mode, isSpectating, onlineGameId, myRole, rematchRequestedBy } = session;
    const stateRef = useRef(null);
    if (stateRef.current === null) stateRef.current = { ...session };
    const updateSession = useCallback((patch) => {
        // Transport callbacks can run again before React commits the transition.
        Object.assign(stateRef.current, patch);
        setSession(current => ({ ...current, ...patch }));
    }, []);
    const {
        theme,
        setTheme,
        language,
        setLanguage,
        playerName,
        setPlayerName,
        randomizePlayerName,
        joinsAllowed,
        setJoinsAllowed,
        joinsAutoAccept,
        setJoinsAutoAccept,
        joinPolicy,
        messages,
    } = useAppPreferences();
    const {
        musicEnabled,
        musicVolume,
        soundEnabled,
        soundVolume,
        soundEffectsRef,
        handleMusicEnabledChange,
        handleMusicVolumeChange,
        handleSoundEnabledChange,
        handleSoundVolumeChange,
    } = useAudioPlayers();

    const [openPanel, setOpenPanel] = useState(null);
    const [inviteDialogOpen, setInviteDialogOpen] = useState(false);
    const closeInviteDialog = useCallback(() => setInviteDialogOpen(false), []);
    const [joinLinkWelcomeDismissed, setJoinLinkWelcomeDismissed] = useState(
        () => !isInitialWebJoinLink(isNativeApp, initialRoute),
    );
    const closeJoinLinkWelcome = useCallback(() => setJoinLinkWelcomeDismissed(true), []);
    const [sessionJoinPolicyOverride, setSessionJoinPolicyOverride] = useState(null);
    const invitedGameIdRef = useRef(null);
    const inviteFriendOpenerRef = useRef(null);
    const [settingsCatOpen, setSettingsCatOpen] = useState(false);
    const [pendingConfirm, setPendingConfirm] = useState(null);
    const isNavVisibleForStamps = canShowNavStamps({
        isNativeApp, legalPage, navTab, isPlayingGame, isSpectating, openPanel,
    });
    const isOnSetupWithNav = isSetupStampScene(isNavVisibleForStamps, navTab);
    const handleNavigateToStamps = useCallback(() => {
        if (stateRef.current.navTab !== "play" || stateRef.current.isPlayingGame || stateRef.current.isSpectating) return;
        setOpenPanel(null);
        updateSession({ navTab: 'stamps' });
    }, [updateSession]);

    const [difficulty, setDifficulty] = useState(() => getStorageItem('sudoku_difficulty', 'medium') || 'medium');
    const [variant, setVariant] = useState(() => normalizeVariant(getStorageItem('sudoku_variant', '3x3') || '3x3'));
    const [spectatedGameMode, setSpectatedGameMode] = useState(null);
    const [hostJoinPolicy, setHostJoinPolicy] = useState('confirm');
    const {
        gameState, setGameState,
        boardBackground, setBoardBackground,
        currentMembers, setCurrentMembers,
        selectedIndex, setSelectedIndex,
        activeDigit, setActiveDigit,
        hostCursorIndex, setHostCursorIndex,
        guestCursors, setGuestCursors,
        remoteActiveDigit, setRemoteActiveDigit,
        notesMode, setNotesMode,
        hintsMap, setHintsMap,
        clearRemoteCursors,
        clearBoardInteraction,
    } = useBoardState({
        stateRef,
        updateSession,
        createInitialGame: () => createSudokuGame({
            difficulty: getStorageItem('sudoku_difficulty', 'medium') || 'medium',
            variant: normalizeVariant(getStorageItem('sudoku_variant', '3x3') || '3x3'),
        }),
    });
    const stamps = useStamps({
        soundEffectsRef,
        isOnSetupWithNav,
        canCelebrate: getStampCelebrationAvailability({pendingConfirm, openPanel, settingsCatOpen, isNativeApp, legalPage, isNavVisibleForStamps, gameState}),
        onNavigateToStamps: handleNavigateToStamps,
    });

    const recordTutorialLessons = stamps.recordTutorialLessons;
    useEffect(() => {
        recordTutorialLessons(completedTutorialLessons);
    }, [completedTutorialLessons, recordTutorialLessons]);

    const [elapsedSeconds, setElapsedSeconds] = useState(() => gameState.elapsedSeconds || 0);
    const [activeLobbyRooms, setActiveLobbyRooms] = useState([]);
    const [connectionStatus, setConnectionStatus] = useState('disconnected');
    const isHelpOpen = openPanel === 'guide';
    const isGameInfoOpen = openPanel === 'info';
    const isTutorialOpen = openPanel === 'tutorial';
    useEffect(() => {
        setElapsedSeconds(stateRef.current.gameState?.elapsedSeconds || 0);
    }, [gameState, isGameInfoOpen]);
    const handleTickElapsed = useCallback((nextElapsed) => {
        if (stateRef.current.isGameInfoOpen || stateRef.current.gameState?.status === 'solved') {
            setElapsedSeconds(nextElapsed);
        }
    }, []);
    const [incomingJoinRequests, setIncomingJoinRequests] = useState([]);
    const incomingJoinRequest = incomingJoinRequests[0] || null;
    const [pendingJoinRequest, setPendingJoinRequest] = useState(null);
    const [floatingReactions, setFloatingReactions] = useState([]);

    const cellRefs = useRef([]);
    const reactionSeq = useRef(0);
    const pendingJoinTimerRef = useRef(null);
    const [konamiState, setKonamiState] = useState(() => createKonamiState());
    const [isRetroMode, setIsRetroMode] = useState(false);
    const [remoteRetroMode, setRemoteRetroMode] = useState(false);
    const effectiveRetroMode = isSpectating ? remoteRetroMode : isRetroMode;
    const retroYear = useMemo(() => new Date().getFullYear(), []);
    const coopFistBumpTrackerRef = useRef(createCoopFistBumpTracker({ windowMs: 500, dedupeMs: 1200 }));

    const confirmCancelRef = useRef(null);
    const onlineClientRef = useRef(null);
    const messagesRef = useRef(messages);
    useLayoutEffect(() => {
        messagesRef.current = messages;
    }, [messages]);

    const handleBroadcastHintClear = useCallback(() => {
        const cur = stateRef.current;
        if (!cur.isSpectating && (cur.myRole === 'host' || cur.myRole === 'guest') && cur.onlineGameId) {
            onlineClientRef.current?.broadcastGameEvent(cur.onlineGameId, 'hint-highlight', { mode: 'clear' });
        }
    }, []);

    const {
        announcement,
        actionFeedback,
        unitCelebration,
        hintHighlight,
        pendingHint,
        setPendingHint,
        fistBump,
        announce,
        showFeedback,
        clearHintHighlight,
        clearUnitCelebration,
        clearPendingHint,
        triggerHintHighlight,
        triggerUnitCelebration,
        triggerFistBump,
    } = useFeedbackTimers({
        stateRef,
        messagesRef,
        onBroadcastHintClear: handleBroadcastHintClear,
    });

    const ticTacToe = useTicTacToe({ stateRef, onlineClientRef });
    const ticTacToeActive = Boolean(ticTacToe.challenge.game);
    // Publish committed UI data to callbacks that outlive a render. Session and live board
    const effectiveJoinPolicy = resolveEffectiveJoinPolicy(sessionJoinPolicyOverride, onlineGameId, joinPolicy);
    const joinsTemporarilyEnabled = isTempJoinsEnabled(sessionJoinPolicyOverride, onlineGameId, joinPolicy);

    // fields are written by their own commands and are carried over unchanged.
    useLayoutEffect(() => {
        stateRef.current = {
            ...stateRef.current,
            difficulty,
            variant,
            playerName,
            joinPolicy: effectiveJoinPolicy,
            isHelpOpen,
            isGameInfoOpen,
            pendingConfirm,
            incomingJoinRequests,
            pendingJoinRequest,
            activeLobbyRooms,
            messages,
            ticTacToeActive,
            stampCelebrationActive: Boolean(stamps.activeCelebration),
            ticTacToeChallenge: ticTacToe.challenge,
            isRetroMode,
        };
    });

    const setTicTacToeRoom = ticTacToe.setRoom;

    useEffect(() => {
        setTicTacToeRoom(onlineGameId);
    }, [onlineGameId, setTicTacToeRoom]);

    useEffect(() => () => {
        if (pendingJoinTimerRef.current) {
            clearTimeout(pendingJoinTimerRef.current);
        }
    }, []);

    const playMoveSoundFeedback = useCallback((nextState, index, digit, unitCompleted) => {
        const sfx = soundEffectsRef.current;
        if (!sfx || !nextState || !Number.isInteger(digit) || digit <= 0) return;

        const expected = nextState.solution?.[index];
        const isCorrect = expected > 0 ? digit === expected : !nextState.conflicts?.includes(index);

        if (nextState.status === 'solved' && isCorrect) {
            sfx.playGameSolved();
        } else if (!isCorrect) {
            sfx.playWrongDigit();
        } else if (unitCompleted) {
            sfx.playUnitCompleted();
        } else {
            sfx.playCorrectDigit();
        }
    }, [soundEffectsRef]);

    useEffect(() => {
        soundEffectsRef.current?.setRetroMode?.(effectiveRetroMode);
        if (typeof document !== 'undefined') {
            if (effectiveRetroMode) {
                document.documentElement.dataset.retro = 'true';
            } else {
                delete document.documentElement.dataset.retro;
            }
        }
        return () => {
            if (typeof document !== 'undefined') {
                delete document.documentElement.dataset.retro;
            }
        };
    }, [effectiveRetroMode, soundEffectsRef]);

    const triggerFistBumpEffect = useCallback(({ index, phraseKey = 'fistBumpAwesome', value = null }) => {
        const dedupeVal = Number.isInteger(value) ? value : 0;
        if (!coopFistBumpTrackerRef.current.claimEffect(index, dedupeVal)) {
            return;
        }
        soundEffectsRef.current?.playFistBump?.();
        stamps.recordFistBump();
        triggerFistBump({ index, phraseKey });
        const cur = stateRef.current;
        const activeVariant = cur.gameState.variant || inferVariantFromBoardLength(cur.gameState.board?.length);
        const cellCoord = formatCellCoord(index, activeVariant);
        const phrase = cur.messages?.[phraseKey] || 'Awesome!';
        const template = cur.messages?.fistBumpAnnouncement || 'Fist bump! Both players solved {cell} at the same time — {phrase}';
        announce(template.replace('{cell}', cellCoord).replace('{phrase}', phrase));
    }, [announce, soundEffectsRef, stamps, triggerFistBump]);

    const broadcastAndTriggerFistBump = useCallback((index, value) => {
        const cur = stateRef.current;
        if (!cur.onlineGameId || cur.isSpectating || (cur.myRole !== 'host' && cur.myRole !== 'guest')) {
            return;
        }
        const phraseKey = index % 2 === 0 ? 'fistBumpAwesome' : 'fistBumpAmazing';
        triggerFistBumpEffect({ index, phraseKey, value });
        onlineClientRef.current?.broadcastGameEvent(cur.onlineGameId, 'fist-bump', {
            index,
            value,
            phraseKey,
            senderId: onlineClientRef.current?.clientId,
        });
    }, [triggerFistBumpEffect]);

    const handleLocalCellSolveForFistBump = useCallback((index, value) => {
        const cur = stateRef.current;
        if (!cur.onlineGameId || cur.isSpectating || (cur.myRole !== 'host' && cur.myRole !== 'guest')) {
            return;
        }
        const match = coopFistBumpTrackerRef.current.recordLocalSolve(index, value);
        if (match.matched) {
            broadcastAndTriggerFistBump(index, value);
        }
    }, [broadcastAndTriggerFistBump]);

    const handleRemoteCellSolveForFistBump = useCallback((data, patchedState, previousBoard) => {
        const cur = stateRef.current;
        if (!cur.onlineGameId || cur.isSpectating || (cur.myRole !== 'host' && cur.myRole !== 'guest')) {
            return;
        }
        if (!data || !Number.isInteger(data.index) || !Number.isInteger(data.value) || data.value <= 0) {
            return;
        }
        const expected = patchedState?.solution?.[data.index];
        const isCorrect = expected > 0 ? data.value === expected : !patchedState?.conflicts?.includes(data.index);
        if (!isCorrect) return;
        easterEggActionRef.current?.('remote_units', { units: detectNewlyCompletedUnits(previousBoard, patchedState.board, patchedState.variant, data.index) });
        const match = coopFistBumpTrackerRef.current.recordRemoteSolve(data.index, data.value);
        if (match.matched) {
            broadcastAndTriggerFistBump(data.index, data.value);
        }
    }, [broadcastAndTriggerFistBump]);

    const triggerFloatingReaction = useCallback((emoji) => {
        if (!ALLOWED_REACTIONS.has(emoji)) return;
        soundEffectsRef.current?.playSpectatorCheer();
        const id = ++reactionSeq.current;
        const left = 15 + Math.floor(Math.random() * 68);
        setFloatingReactions((prev) => [...prev, { id, emoji, left }]);
        setTimeout(() => {
            setFloatingReactions((prev) => prev.filter((item) => item.id !== id));
        }, 1850);
    }, [soundEffectsRef]);

    const ghostBoardVisible = isNightGhostScene({
        navTab, isPlayingGame, isSpectating, gameState, ticTacToeActive,
    }, legalPage);
    const { nightGhost, showNightGhost, dismissNightGhost } = useNightGhost({
        stateRef,
        soundEffectsRef,
        announce,
        scene: JSON.stringify([navTab, onlineGameId, gameState.variant]),
        solution: gameState.solution,
        visible: ghostBoardVisible,
    });

    const {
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
        handleReconnect,
        isLobbyLoading,
        lobbyTimedOut,
        gameLinkStatus,
        dismissEndedGameLink,
    } = useOnlineSession({
        initialRoute,
        playerName,
        joinPolicy: effectiveJoinPolicy,
        hostJoinPolicy,
        stateRef,
        onlineClientRef,
        pendingJoinTimerRef,
        setConnectionStatus,
        updateSession,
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
        setRemoteRetroMode,
        clearBoardInteraction,
        triggerHintHighlight,
        clearHintHighlight,
        clearUnitCelebration,
        clearPendingHint,
        triggerUnitCelebration,
        playMoveSoundFeedback,
        triggerFloatingReaction,
        showNightGhost,
        triggerFistBumpEffect,
        handleRemoteCellSolveForFistBump,
        ticTacToe,
        announce,
        showFeedback,
    });

    useScheduledNightGhost({
        active: canScheduleNightGhost(ghostBoardVisible, isSpectating, mode, myRole),
        stateRef,
        onlineClientRef,
        setGameState,
        setHintsMap,
        clearPendingHint,
        clearHintHighlight,
        clearUnitCelebration,
        showNightGhost,
        persistSnapshotIfNeeded,
        buildSyncPayload,
    });

    useEffect(() => {
        syncLobbyProgress();
    }, [ticTacToe.challenge.game, syncLobbyProgress]);

    useGameTimersAndModals({
        navTab,
        isPlayingGame,
        isNativeApp,
        pendingConfirm,
        confirmCancelRef,
        stateRef,
        onlineClientRef,
        setGameState,
        onTickElapsed: handleTickElapsed,
        setPendingConfirm,
        setLegalPage,
        syncLobbyProgress,
    });

    const easterEggActionRef = useRef(null);
    const handleStampActionStable = useCallback(
        (action, payload) => easterEggActionRef.current?.(action, payload),
        [],
    );

    const {
        broadcastCursor,
        broadcastActiveDigit,
        applyPlayerDigit,
        focusCell,
        handleCellSelect,
        handleFillCandidates,
        handleClearNotes,
        handleUndo,
        handleShift,
        handleLocalHint,
        applySpectatorHint,
        sendSpectatorHint,
    } = useBoardActions({
        stateRef,
        onlineClientRef,
        soundEffectsRef,
        selectedIndex,
        notesMode,
        setGameState,
        setSelectedIndex,
        setActiveDigit,
        setPendingHint,
        setHintsMap,
        clearPendingHint,
        clearHintsForCell,
        triggerHintHighlight,
        triggerUnitCelebration,
        playMoveSoundFeedback,
        persistSnapshotIfNeeded,
        syncLobbyProgress,
        buildSyncPayload,
        announce,
        showFeedback,
        onLocalCellSolveForFistBump: handleLocalCellSolveForFistBump,
        onTicTacToeShift: ticTacToe.onShift,
        onStampAction: handleStampActionStable,
        isRetroMode,
    });

    const handleKonamiInput = useCallback((input) => {
        if (isRetroMode) return;
        setKonamiState((prev) => {
            const next = advanceKonamiState(prev, input);
            if (next.completed) {
                setIsRetroMode(true);
                stamps.recordKonami();
                soundEffectsRef.current?.setRetroMode?.(true);
                soundEffectsRef.current?.playRetroActivate?.();
                const cur = stateRef.current;
                if (cur.onlineGameId && !cur.isSpectating) {
                    onlineClientRef.current?.broadcastGameEvent(cur.onlineGameId, 'retro-mode', {
                        enabled: true,
                        senderId: onlineClientRef.current?.clientId,
                    });
                }
                const msg = messagesRef.current?.retroModeActivated || '1981 Retro Mode activated! No shifting back then.';
                showFeedback(msg);
            }
            return { phase: next.phase, progress: next.progress };
        });
    }, [isRetroMode, showFeedback, soundEffectsRef, stamps]);

    const handleShiftWithKonami = useCallback((axis, dir) => {
        if (isRetroMode) return;
        const rowDirection = dir < 0 ? 'up' : 'down';
        const colDirection = dir < 0 ? 'left' : 'right';
        const directionKey = axis === 'row' ? rowDirection : colDirection;
        handleShift(axis, dir);
        handleKonamiInput(directionKey);
    }, [handleKonamiInput, handleShift, isRetroMode]);

    const handleEraseDigit = useCallback(() => applyPlayerDigit(0), [applyPlayerDigit]);
    const handleToggleNotesMode = useCallback(() => setNotesMode((prev) => !prev), [setNotesMode]);
    const handleShiftRowAction = useCallback((dir) => handleShiftWithKonami('row', dir), [handleShiftWithKonami]);
    const handleShiftColAction = useCallback((dir) => handleShiftWithKonami('col', dir), [handleShiftWithKonami]);

    const handleExitRetro = useCallback(() => {
        setIsRetroMode(false);
        setKonamiState(createKonamiState());
        soundEffectsRef.current?.setRetroMode?.(false);
        soundEffectsRef.current?.playRetroExit?.();
        const cur = stateRef.current;
        if (cur.onlineGameId && !cur.isSpectating) {
            onlineClientRef.current?.broadcastGameEvent(cur.onlineGameId, 'retro-mode', {
                enabled: false,
                senderId: onlineClientRef.current?.clientId,
            });
        }
        const template = messagesRef.current?.retroModeDeactivated || 'Welcome back to {year}!';
        showFeedback(template.replace('{year}', String(retroYear)));
    }, [retroYear, showFeedback, soundEffectsRef]);

    const {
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
    } = useNavigationAndSetup({
        isNativeApp,
        stateRef,
        onlineClientRef,
        pendingJoinTimerRef,
        cellRefs,
        updateSession,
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
        resetTicTacToe: ticTacToe.reset,
        announce,
        showFeedback,
    });

    useKeyboardNavigation({
        isHelpOpen: isHelpOpen || isGameInfoOpen || isTutorialOpen || Boolean(stamps.activeCelebration),
        pendingConfirm,
        navTab,
        isPlayingGame: isPlayingGame && !ticTacToe.challenge.game,
        isSpectating,
        selectedIndex,
        stateRef,
        cellRefs,
        setSelectedIndex,
        setActiveDigit,
        onOpenGuide: openGuide,
        setNotesMode,
        broadcastCursor,
        broadcastActiveDigit,
        sendSpectatorHint,
        applyPlayerDigit,
        handleUndo,
        handleShift,
        focusCell,
    });

    const { isCoopSession, rematchPartnerOnline, completedCoop, completedCoopWithoutPartner } = getCoopStatus({
        session, currentMembers, gameState, clientId: onlineClientRef.current?.clientId,
    });
    const hostOnline = currentMembers.some((m) => m.role === 'host');
    const { showHints, highlightedDigit, canJoinSpectated, canResumeGame, canShift, canUndo } = getGameActionsVisibility({
        mode, isSpectating, selectedIndex, activeDigit, gameState, hostOnline, hostJoinPolicy, ticTacToeActive, onlineGameId, isCoopSession,
        hasStartedPuzzle: session.hasStartedPuzzle,
    });
    const hintsByCell = useMemo(
        () => (showHints ? aggregateHintsByCell(hintsMap) : new Map()),
        [hintsMap, showHints],
    );

    const playPartnerCursorIndices = useMemo(() => {
        const indices = Array.from(guestCursors.values());
        if (myRole !== 'host' && hostCursorIndex !== null) {
            indices.push(hostCursorIndex);
        }
        return indices;
    }, [guestCursors, hostCursorIndex, myRole]);

    const easterEggs = useEasterEggs({
        stamps,
        soundEffectsRef,
        showFeedback,
        messagesRef,
        gameState,
        selectedIndex,
        isPlayingGame: isPlayingGame && navTab === "play",
        isSpectating,
        isRetroMode,
        settingsCatOpen,
        onSettingsCatOpenChange: setSettingsCatOpen,
        boardBackgroundId: boardBackground?.id || null,
        playPartnerCursorIndices,
        isCoopSession,
    });

    useLayoutEffect(() => {
        easterEggActionRef.current = easterEggs.handleBoardStampAction;
    }, [easterEggs.handleBoardStampAction]);

    useStampGameTracking({ gameState, navTab, isPlayingGame, isSpectating, isCoopSession, onlineGameId,
        currentMembers, onlineClientRef, myRole, musicEnabled, soundEnabled, stamps, easterEggs,
        nightGhost, ticTacToeGame: ticTacToe.challenge.game });

    useEffect(() => {
        if (navTab === 'stamps' && !stamps.tabUnlocked) {
            updateSession({ navTab: 'play' });
        }
    }, [navTab, stamps.tabUnlocked, updateSession]);

    useEffect(() => {
        if (!completedCoop) return undefined;
        const timeout = setTimeout(closeCompletedCoop, COMPLETED_COOP_GRACE_MS);
        return () => clearTimeout(timeout);
    }, [closeCompletedCoop, completedCoop, onlineGameId]);
    useEffect(() => {
        if (completedCoopWithoutPartner) closeCompletedCoop();
    }, [closeCompletedCoop, completedCoopWithoutPartner]);

    const watchPartnerCursorIndices = useMemo(
        () => Array.from(guestCursors.values()),
        [guestCursors],
    );

    const activeBoardVariant = gameState.variant || inferVariantFromBoardLength(gameState.board?.length);

    const { restartLabel, restartDisabled, isWaitingForRematch } = getRestartState(
        messages, rematchPartnerOnline, rematchRequestedBy, myRole,
    );

    const {
        showLegalPage, showGameLinkState, showGame, showBottomNav, showGlobalRetroBar, showStampsView,
        inlineGuide, settingsGuide, setupTutorial, settingsTutorial,
    } = getScreenVisibility({
        isNativeApp, legalPage, navTab, isPlayingGame, isSpectating, isRetroMode,
        landscapeLayout, isHelpOpen, isTutorialOpen, stampsTabUnlocked: stamps.tabUnlocked, gameLinkStatus,
    });
    const sessionNotices = (
        <SessionNotices
            pendingConfirm={pendingConfirm}
            incomingJoinRequest={incomingJoinRequest}
            myRole={myRole}
            isSpectating={isSpectating}
            confirmCancelRef={confirmCancelRef}
            onClearConfirmation={() => setPendingConfirm(null)}
            onRespondJoinRequest={handleRespondJoinRequest}
            messages={messages}
        />
    );
    const handleCycleJoinPolicy = useCallback((requestedPolicy) => {
        setSessionJoinPolicyOverride(null);
        const nextPolicy = requestedPolicy || getNextJoinPolicy(effectiveJoinPolicy);
        if (nextPolicy === 'disabled') {
            setJoinsAllowed(false);
            setJoinsAutoAccept(false);
        } else if (nextPolicy === 'auto') {
            setJoinsAllowed(true);
            setJoinsAutoAccept(true);
        } else {
            setJoinsAllowed(true);
            setJoinsAutoAccept(false);
        }
        const labels = {
            confirm: messages.boardJoinsAsk || messages.boardJoinsAllow || 'Joins: Ask me',
            auto: messages.boardJoinsAuto || 'Joins: Auto',
            disabled: messages.boardJoinsOff || 'Joins: Off',
        };
        const label = labels[nextPolicy] || labels.confirm;
        const announcementMsg = (messages.boardJoinsChanged || 'Joins policy changed to {label}.').replace('{label}', label);
        announce(announcementMsg);
    }, [announce, effectiveJoinPolicy, messages.boardJoinsAllow, messages.boardJoinsAsk, messages.boardJoinsAuto, messages.boardJoinsChanged, messages.boardJoinsOff, setJoinsAllowed, setJoinsAutoAccept]);

    const handleInviteFriend = useCallback(() => {
        const activeGameId = stateRef.current.onlineGameId || generateGameId();
        if (!stateRef.current.onlineGameId) {
            updateSession({ onlineGameId: activeGameId, myRole: 'host' });
        }
        if (effectiveJoinPolicy === 'disabled') {
            stateRef.current.joinPolicy = 'confirm';
            setSessionJoinPolicyOverride({ gameId: activeGameId, policy: 'confirm' });
        }
        ensureHostOnlineSession(stateRef.current.gameState, activeGameId, stateRef.current.mode || 'solo');
        invitedGameIdRef.current = activeGameId;
        setInviteDialogOpen(true);
    }, [effectiveJoinPolicy, ensureHostOnlineSession, updateSession]);

    useEffect(() => {
        if (shouldUnlockOpenInvitation(currentMembers, onlineGameId, invitedGameIdRef.current, myRole)) {
            invitedGameIdRef.current = null;
            stamps.triggerEvent('open_invitation');
        }
    }, [currentMembers, myRole, onlineGameId, stamps]);

    const handleChangePlayerName = useCallback((nextName) => {
        const saved = setPlayerName(nextName);
        if (saved && saved !== playerName) {
            stamps.triggerEvent('name_tag');
        }
        return saved;
    }, [playerName, setPlayerName, stamps]);

    const handleRandomizePlayerName = useCallback(() => {
        const next = randomizePlayerName();
        easterEggs.handleRandomizeName();
        return next;
    }, [easterEggs, randomizePlayerName]);

    const gameViewProps = {
        landscapeLayout,
        notices: sessionNotices,
        guide: inlineGuide ? (
            <HelpDialog isOpen panel onClose={closePanel} returnFocusRef={guideOpenerRef} messages={messages} />
        ) : null,
        connectionStatus: connectionStatus,
        mode: mode,
        myRole: myRole,
        myClientId: onlineClientRef.current?.clientId || null,
        currentMembers: currentMembers,
        spectatedGameMode: spectatedGameMode,
        gameState: gameState,
        elapsedSeconds: elapsedSeconds,
        ticTacToeGame: ticTacToe.challenge.game,
        onTicTacToeMove: ticTacToe.onMove,
        onReconnect: handleReconnect,
        onContinueSolo: () => {
            closePanel();
            handleContinueSolo();
        },
        joinPolicy: effectiveJoinPolicy,
        onCycleJoinPolicy: handleCycleJoinPolicy,
        playerName,
        onChangePlayerName: handleChangePlayerName,
        onRandomizePlayerName: handleRandomizePlayerName,
        selectedIndex: selectedIndex,
        hintsByCell: hintsByCell,
        floatingReactions: floatingReactions,
        cellRefs: cellRefs,
        onCellSelect: handleCellSelect,
        ...getPlayerEasterEggHandlers(isSpectating, easterEggs),
        artworkGlowing: easterEggs.effect?.kind === "art-glow",
        unitCelebration: unitCelebration,
        hintHighlight: hintHighlight,
        fistBump: fistBump,
        nightGhost,
        dismissNightGhost,
        boardBackground: boardBackground,
        actionFeedback: actionFeedback,
        isCoopSession: isCoopSession,
        restartLabel: restartLabel,
        restartDisabled: restartDisabled,
        onPlayAgain: handleNewPuzzleAction,
        onBackToSetup: () => {
            closePanel();
            handleBackToSetup();
        },
        activeBoardVariant: activeBoardVariant,
        onSelectHint: (idx) => {
                            focusCell(idx);
                            cellRefs.current[idx]?.focus();
                        },
        messages: messages,
    };

    const handleDismissGameLink = (tab) => {
        closeJoinLinkWelcome();
        dismissEndedGameLink(tab);
    };
    const primaryNavigation = showBottomNav && (
        <BottomNav
            activeTab={showLegalPage ? null : navTab}
            isWatchActive={mode === 'watch' || isSpectating}
            showStampsTab={stamps.tabUnlocked}
            stampsJustUnlocked={stamps.tabJustUnlocked}
            onSelectTab={(tab) => {
                closePanel();
                if (gameLinkStatus !== 'idle') handleDismissGameLink(tab);
                else handleSelectNavTab(tab);
            }}
            messages={messages}
        />
    );
    const menuLayout = `app-container--with-nav landscape-screen${landscapeLayout ? ' split-panes' : ''}`;

    const appShellClass = `app-container ${showBottomNav ? menuLayout : 'app-container--gameplay'}${easterEggs.isQuaking ? ' app-container--quake' : ''}`;

    return (
        <F7App name="Sudoku Shift" theme="auto" darkMode={false} className="f7-shell">
            <div
                id="sudoku-app"
                className={appShellClass}
                data-embedded={isEmbeddedSubpathApp()}
            >
                {showBottomNav && landscapeLayout && <LandscapeArtwork artwork={landscapeArtwork} />}
                <div className="landscape-screen__pane">
                {landscapeLayout && primaryNavigation}
                <div className="landscape-screen__content">
                <div id="game-announcements" className="sr-only" aria-live="polite" aria-atomic="true">
                    {announcement}
                </div>

                {showGlobalRetroBar && (
                    <div id="retro-global-bar" className="retro-global-bar" role="region" aria-label={messages.retroLabel || '1981'}>
                        <span className="retro-global-bar__badge" aria-hidden="true">
                            {messages.retroLabel || '1981'}
                        </span>
                        <button
                            type="button"
                            id="retro-global-exit-btn"
                            className="shift-btn shift-btn--retro-exit"
                            onClick={handleExitRetro}
                        >
                            {(messages.retroBackToYear || 'Back to {year}').replace('{year}', String(retroYear))}
                        </button>
                    </div>
                )}

                {showLegalPage && (
                    <LegalPage
                        page={legalPage}
                        language={language}
                        onBack={closeLegalPage}
                        onSwitchPage={openLegalPage}
                        messages={messages}
                    />
                )}

                {showBottomNav && sessionNotices}

                {!showLegalPage && !showGame && (
                    <main className="landscape-screen__main">
                        {showGameLinkState && (
                            <EndedGameView
                                status={gameLinkStatus}
                                onBrowseLiveGames={() => handleDismissGameLink('watch')}
                                onStartNewPuzzle={() => handleDismissGameLink('play')}
                                onCancelVerification={() => handleDismissGameLink('play')}
                                messages={messages}
                            />
                        )}

                        {!showGameLinkState && navTab === 'play' && !isPlayingGame && (
                            <>
                                <SetupView
                                    hidden={setupTutorial}
                                    variant={variant}
                                    difficulty={difficulty}
                                    canResumeGame={canResumeGame}
                                    resumableGame={buildResumableGame(canResumeGame, gameState, difficulty)}
                                    isNativeApp={isNativeApp}
                                    landscapeArtwork={landscapeArtwork}
                                    showTutorialHint={!tutorialHintDismissed}
                                    onVariantChange={handleVariantChange}
                                    onDifficultyChange={handleDifficultyChange}
                                    onPlay={handlePlayFromSetup}
                                    onResume={handleResumeFromSetup}
                                    onOpenTutorial={openTutorial}
                                    onDismissTutorialHint={dismissTutorialHint}
                                    onOpenLegalPage={openLegalPage}
                                    isTitleShifted={easterEggs.isTitleShifted}
                                    onTitleTap={easterEggs.handleTitleTap}
                                    playerName={playerName}
                                    onChangePlayerName={handleChangePlayerName}
                                    onRandomizePlayerName={handleRandomizePlayerName}
                                    messages={messages}
                                />
                                {setupTutorial && (
                                    <TutorialDialog
                                        isOpen
                                        panel
                                        completedLessons={completedTutorialLessons}
                                        onCompleteLesson={handleCompleteTutorialLesson}
                                        returnFocusRef={tutorialOpenerRef}
                                        onClose={closePanel}
                                        messages={messages}
                                    />
                                )}
                            </>
                        )}

                        {!showGameLinkState && navTab === 'watch' && !isSpectating && (
                            <WatchDirectory
                                rooms={activeLobbyRooms}
                                connectionStatus={connectionStatus}
                                isLoading={isLobbyLoading}
                                lobbyTimedOut={lobbyTimedOut}
                                onReconnect={handleReconnect}
                                onWatchGame={spectateGame}
                                onJoinGame={joinWatchGame}
                                pendingJoinGameId={pendingJoinRequest?.gameId || null}
                                onCancelJoinRequest={cancelPendingJoinRequest}
                                messages={messages}
                            />
                        )}

                        {showStampsView && (
                            <StampsView
                                stampsState={stamps.stampsState}
                                language={language}
                                onReplayStamp={stamps.replayCelebration}
                                onDiscoverCrookedStamp={stamps.discoverCrookedStamp}
                                onInkRefill={() => {
                                    stamps.triggerEvent('ink_refill');
                                    showFeedback(messages.stampInkRefillNotice || 'Ink pad ran dry — refilled!');
                                }}
                                onFinePrint={() => stamps.triggerEvent('fine_print')}
                                onPawPrint={easterEggs.handlePawPrint}
                                messages={messages}
                            />
                        )}

                        {!showGameLinkState && navTab === 'settings' && (
                            <>
                                <SettingsPanel
                                    hidden={settingsGuide || settingsTutorial}
                                    theme={theme}
                                    language={language}
                                    playerName={playerName}
                                    playerTag={formatPlayerTag(playerName, onlineClientRef.current?.clientId || getOrCreateClientId())}
                                    joinsAllowed={joinsAllowed}
                                    joinsAutoAccept={joinsAutoAccept}
                                    musicEnabled={musicEnabled}
                                    musicVolume={musicVolume}
                                    soundEnabled={soundEnabled}
                                    soundVolume={soundVolume}
                                    onChangeTheme={(nextTheme) => {
                                        setTheme(nextTheme);
                                        easterEggs.handleThemeFlip(theme, nextTheme);
                                    }}
                                    onChangeLanguage={setLanguage}
                                    onChangePlayerName={handleChangePlayerName}
                                    onRandomizePlayerName={handleRandomizePlayerName}
                                    onChangeJoinsAllowed={setJoinsAllowed}
                                    onChangeJoinsAutoAccept={setJoinsAutoAccept}
                                    onChangeMusicEnabled={handleMusicEnabledChange}
                                    onChangeMusicVolume={handleMusicVolumeChange}
                                    onChangeSoundEnabled={handleSoundEnabledChange}
                                    onChangeSoundVolume={handleSoundVolumeChange}
                                    onOpenGuide={openGuide}
                                    onOpenTutorial={openTutorial}
                                    onOverscrollCat={easterEggs.openSettingsCat}
                                    showCatTracks={Boolean(stamps.stampsState.unlocked.settings_cat && !stamps.stampsState.unlocked.cat_tracks)}
                                    onCatTracks={easterEggs.handleCatTracks}
                                    messages={messages}
                                />
                                {settingsGuide && (
                                    <HelpDialog isOpen panel onClose={closePanel} returnFocusRef={guideOpenerRef} messages={messages} />
                                )}
                                {settingsTutorial && (
                                    <TutorialDialog
                                        isOpen
                                        panel
                                        completedLessons={completedTutorialLessons}
                                        onCompleteLesson={handleCompleteTutorialLesson}
                                        returnFocusRef={tutorialOpenerRef}
                                        onClose={closePanel}
                                        messages={messages}
                                    />
                                )}
                            </>
                        )}
                    </main>
                )}

                {showGame && (
                    <GamePlayView
                        {...gameViewProps}
                        mainAriaLabel={isSpectating ? messages.navWatch : messages.gameTitle}
                        isSpectating={isSpectating}
                        topBar={(
                            <GameToolbar
                                isSpectating={isSpectating}
                                showSpectatorStatus={hostJoinPolicy !== 'disabled'}
                                canBackToSetup={myRole !== 'guest'}
                                canJoinSpectated={canJoinSpectated}
                                onlineGameId={onlineGameId}
                                pendingJoinRequest={pendingJoinRequest}
                                showPuzzleActions={gameState.status !== 'solved'}
                                restartLabel={restartLabel}
                                restartDisabled={restartDisabled}
                                isWaitingForRematch={isWaitingForRematch}
                                onBackToSetup={gameViewProps.onBackToSetup}
                                onJoin={() => {
                                    closePanel();
                                    joinWatchGame(onlineGameId);
                                }}
                                onCancelJoin={cancelPendingJoinRequest}
                                onExitSpectating={() => {
                                    closePanel();
                                    exitSpectating();
                                }}
                                onNewPuzzle={() => {
                                    closePanel();
                                    handleNewPuzzleAction();
                                }}
                                onAbort={() => {
                                    closePanel();
                                    handleAbortGame();
                                }}
                                onCancelRematch={handleCancelRematch}
                                isGameInfoOpen={isGameInfoOpen}
                                gameInfoOpenerRef={gameInfoOpenerRef}
                                onToggleInfo={() => setOpenPanel(panel => panel === 'info' ? null : 'info')}
                                isHelpOpen={isHelpOpen}
                                onToggleGuide={isHelpOpen ? closePanel : openGuide}
                                canInviteFriend={!isSpectating && myRole === 'host' && !isCoopSession}
                                onInviteFriend={handleInviteFriend}
                                inviteFriendOpenerRef={inviteFriendOpenerRef}
                                messages={messages}
                            />
                        )}
                        showGameInfo={isGameInfoOpen}
                        onCloseGameInfo={closePanel}
                        gameInfoOpenerRef={gameInfoOpenerRef}
                        activeDigit={isSpectating && selectedIndex === null ? remoteActiveDigit : activeDigit}
                        playerCursorIndex={isSpectating ? hostCursorIndex : null}
                        partnerCursorIndices={isSpectating ? watchPartnerCursorIndices : playPartnerCursorIndices}
                        onApplyHint={isSpectating ? undefined : applySpectatorHint}
                        bottomControls={isSpectating ? (
                            <WatcherInteractions
                                selectedIndex={selectedIndex}
                                board={gameState.board}
                                variant={activeBoardVariant}
                                onSendHint={sendSpectatorHint}
                                onSendReaction={(emoji) => {
                                    if (!onlineGameId) return;
                                    triggerFloatingReaction(emoji);
                                    easterEggs.handleReactionSent(emoji);
                                    onlineClientRef.current?.sendWhisperEvent('reaction', {
                                        emoji,
                                        senderId: onlineClientRef.current?.clientId,
                                    });
                                    announce(`Sent ${emoji} reaction.`);
                                }}
                                messages={messages}
                            />
                        ) : (
                            <PlayerControls
                                board={gameState.board}
                                variant={activeBoardVariant}
                                notesMode={notesMode}
                                canUndo={canUndo}
                                activeDigit={activeDigit}
                                highlightedDigit={highlightedDigit}
                                isSolved={gameState.status === 'solved'}
                                isHintArmed={Boolean(pendingHint)}
                                canShift={canShift}
                                konamiPhase={konamiState.phase}
                                isRetroMode={isRetroMode}
                                retroYear={retroYear}
                                onUndo={handleUndo}
                                onErase={handleEraseDigit}
                                onToggleNotes={handleToggleNotesMode}
                                onFillCandidates={handleFillCandidates}
                                onClearNotes={handleClearNotes}
                                onLocalHint={handleLocalHint}
                                onShiftRow={handleShiftRowAction}
                                onShiftCol={handleShiftColAction}
                                onKonamiButton={handleKonamiInput}
                                onExitRetro={handleExitRetro}
                                onDigit={applyPlayerDigit}
                                messages={messages}
                            />
                        )}
                    />
                )}

                </div>
                {!landscapeLayout && primaryNavigation}
                </div>
                <HelpDialog
                    isOpen={isHelpOpen && !inlineGuide && !settingsGuide}
                    returnFocusRef={guideOpenerRef}
                    onClose={closePanel}
                    messages={messages}
                />
                <TutorialDialog
                    isOpen={isTutorialOpen && !setupTutorial && !settingsTutorial}
                    completedLessons={completedTutorialLessons}
                    onCompleteLesson={handleCompleteTutorialLesson}
                    returnFocusRef={tutorialOpenerRef}
                    onClose={closePanel}
                    messages={messages}
                />
                <StampCelebration
                    celebration={easterEggs.settingsCatOpen ? null : stamps.activeCelebration}
                    onDismiss={stamps.dismissCelebration}
                    messages={messages}
                />
                <InviteDialog
                    isOpen={inviteDialogOpen}
                    inviteUrl={buildInviteUrl(onlineGameId)}
                    sharePayload={buildInviteSharePayload(onlineGameId, { playerName, messages })}
                    playerName={playerName}
                    joinsTemporarilyEnabled={joinsTemporarilyEnabled}
                    onClose={closeInviteDialog}
                    returnFocusRef={inviteFriendOpenerRef}
                    messages={messages}
                />
                <JoinLinkWelcomeDialog
                    isOpen={shouldShowJoinLinkWelcome({
                        isNativeApp,
                        dismissed: joinLinkWelcomeDismissed,
                        showGame,
                        gameLinkStatus,
                        myRole,
                    })}
                    playerName={playerName}
                    onChangePlayerName={handleChangePlayerName}
                    onRandomizePlayerName={handleRandomizePlayerName}
                    onClose={closeJoinLinkWelcome}
                    messages={messages}
                />
                <StampTabRevealEffect active={stamps.tabJustUnlocked} />
                <EasterEggEffects effect={easterEggs.effect} />
                <SettingsCatPeek
                    isOpen={easterEggs.settingsCatOpen}
                    onClose={easterEggs.closeSettingsCat}
                    messages={messages}
                />
            </div>

            {!showBottomNav && landscapeLayout && <NightGhostArtwork nightGhost={nightGhost} />}
        </F7App>
    );
}
