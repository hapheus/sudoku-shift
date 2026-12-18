import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CORE_LESSON_IDS } from '../services/tutorial-progress.js';
import {
    HERO_STAMP_ID,
    evaluateBackgroundSeen,
    evaluatePuzzleSolved,
    evaluateStampEvent,
    formatLocalDateKey,
    getNextUnseenCelebration,
    markStampCelebrationSeen,
} from '../domain/stamps.js';
import { loadStampsState, saveStampsState, STAMPS_STORAGE_KEY } from '../services/stamps-storage.js';
import { getDefaultStorage, getStorageItem, loadJson, saveJson } from '../utils/storage.js';

const CELEBRATION_DELAY_MS = 450;
const TAB_REVEAL_NAVIGATE_MS = 1150;
const TAB_REVEAL_HIGHLIGHT_MS = 3800;

function createEmptyMetrics({ isCoopRematch = false } = {}) {
    return {
        shiftCount: 0,
        shiftDirections: new Set(),
        hadConflict: false,
        usedUndo: false,
        usedNotes: false,
        usedHint: false,
        hadNightGhost: false,
        isCoopRematch: Boolean(isCoopRematch),
        spectatorSentHint: false,
        wasAudible: false,
        resumedAfterWeek: false,
        joinedAsGuest: false,
        lastPlayedAt: null,
    };
}

function getShiftDirectionKey(axis, direction) {
    if (axis === 'row') return direction < 0 ? 'up' : 'down';
    return direction < 0 ? 'left' : 'right';
}

export function useStamps({
    soundEffectsRef,
    isOnSetupWithNav = true,
    onNavigateToStamps = null,
    canCelebrate = isOnSetupWithNav,
} = {}) {
    const [stampsState, setStampsState] = useState(() => loadStampsState());
    const [activeCelebration, setActiveCelebration] = useState(null);
    const [tabJustUnlocked, setTabJustUnlocked] = useState(false);

    const stampsStateRef = useRef(stampsState);
    const activeCelebrationRef = useRef(activeCelebration);
    const onNavigateToStampsRef = useRef(onNavigateToStamps);
    const metricsRef = useRef(createEmptyMetrics());
    const lastSolvedKeyRef = useRef(null);
    const scopeRef = useRef(null);
    const pendingWritesRef = useRef(0);
    const setupRef = useRef(isOnSetupWithNav);
    useEffect(() => {
        setupRef.current = isOnSetupWithNav;
        if (!isOnSetupWithNav) clearTimeout(tabNavigateTimerRef.current);
    }, [isOnSetupWithNav]);
    const celebrationTimerRef = useRef(null);
    const tabNavigateTimerRef = useRef(null);
    const tabRevealTimerRef = useRef(null);

    useEffect(() => {
        onNavigateToStampsRef.current = onNavigateToStamps;
    }, [onNavigateToStamps]);

    const showCelebration = useCallback((next) => {
        activeCelebrationRef.current = next;
        setActiveCelebration(next);
    }, []);

    const latestState = useCallback(() => {
        if (pendingWritesRef.current || !getStorageItem(STAMPS_STORAGE_KEY)) return stampsStateRef.current;
        return loadStampsState();
    }, []);

    useEffect(() => {
        const refresh = (event) => {
            if (event.key !== STAMPS_STORAGE_KEY || pendingWritesRef.current) return;
            const next = loadStampsState();
            stampsStateRef.current = next;
            setStampsState(next);
        };
        window.addEventListener("storage", refresh);
        return () => window.removeEventListener("storage", refresh);
    }, []);

    const publishState = useCallback((nextState) => {
        if (JSON.stringify(nextState) === JSON.stringify(stampsStateRef.current)) return;
        stampsStateRef.current = nextState;
        setStampsState(nextState);
    }, []);

    const applyMutation = useCallback((mutate) => {
        const previous = latestState();
        const result = mutate(previous);
        if (JSON.stringify(result.nextState) === JSON.stringify(previous)) {
            publishState(previous);
            return result;
        }
        if (!navigator.locks?.request || !getDefaultStorage()) {
            publishState(saveStampsState(result.nextState));
            return result;
        }
        // Update the UI optimistically, then serialize storage writes across tabs.
        // Re-evaluate the operation against the newest saved state inside the lock.
        publishState(result.nextState);
        pendingWritesRef.current += 1;
        const persist = () => {
            const previousSaved = loadStampsState();
            const saved = saveStampsState(mutate(previousSaved).nextState);
            pendingWritesRef.current -= 1;
            if (!pendingWritesRef.current) publishState(saved);
        };
        navigator.locks.request(STAMPS_STORAGE_KEY, persist).catch(persist);
        return result;
    }, [latestState, publishState]);

    useEffect(() => () => {
        clearTimeout(celebrationTimerRef.current);
        clearTimeout(tabNavigateTimerRef.current);
        clearTimeout(tabRevealTimerRef.current);
    }, []);

    // Queue next unseen celebration:
    // - Before the Stamp Book is unlocked: wait until back on Setup with navigation visible
    //   so the first solve isn't interrupted and the tab reveal lands on the visible BottomNav.
    // - Once unlocked: defer the modal until no active puzzle or other panel needs attention.
    const canShowCelebration = stampsState.tabUnlocked ? canCelebrate : isOnSetupWithNav;
    useEffect(() => {
        if (!canShowCelebration || activeCelebration) return undefined;
        const nextId = getNextUnseenCelebration(stampsState);
        if (!nextId) return undefined;

        clearTimeout(celebrationTimerRef.current);
        celebrationTimerRef.current = setTimeout(() => {
            const latest = latestState();
            const queuedId = getNextUnseenCelebration(latest);
            if (!queuedId) return;
            const unlocksTab = queuedId === HERO_STAMP_ID && !latest.tabUnlocked;
            soundEffectsRef?.current?.playStampPress?.();
            showCelebration({ id: queuedId, isReplay: false, unlocksTab });
        }, CELEBRATION_DELAY_MS);

        return () => clearTimeout(celebrationTimerRef.current);
    }, [activeCelebration, canShowCelebration, latestState, showCelebration, soundEffectsRef, stampsState]);

    const dismissCelebration = useCallback(() => {
        const current = activeCelebrationRef.current;
        if (!current) return;
        showCelebration(null);
        if (current.isReplay) return;
        const prev = latestState();
        const { nextState: next } = applyMutation((state) => ({ nextState: markStampCelebrationSeen(state, current.id) }));
        if (!prev.tabUnlocked && next.tabUnlocked) {
            setTabJustUnlocked(true);
            soundEffectsRef?.current?.playUnitCompleted?.();
            clearTimeout(tabNavigateTimerRef.current);
            tabNavigateTimerRef.current = setTimeout(() => {
                if (setupRef.current) onNavigateToStampsRef.current?.();
            }, TAB_REVEAL_NAVIGATE_MS);
            clearTimeout(tabRevealTimerRef.current);
            tabRevealTimerRef.current = setTimeout(() => {
                setTabJustUnlocked(false);
            }, TAB_REVEAL_HIGHLIGHT_MS);
        }
    }, [applyMutation, latestState, showCelebration, soundEffectsRef]);

    const replayCelebration = useCallback((stampId) => {
        if (!stampId || !stampsStateRef.current.unlocked[stampId]) return;
        soundEffectsRef?.current?.playStampPress?.();
        showCelebration({ id: stampId, isReplay: true, unlocksTab: false });
    }, [showCelebration, soundEffectsRef]);

    const persistMetrics = useCallback(() => {
        if (!scopeRef.current) return;
        const m = metricsRef.current;
        saveJson(`sudoku_stamp_metrics:${scopeRef.current}`, { ...m, shiftDirections: [...m.shiftDirections] });
    }, []);

    const setPuzzleScope = useCallback((scope, { isCoopRematch = false, playing = false, joinedAsGuest = false } = {}) => {
        if (scopeRef.current !== scope) {
            scopeRef.current = scope;
            const saved = scope ? loadJson(`sudoku_stamp_metrics:${scope}`, null) : null;
            metricsRef.current = saved ? { ...createEmptyMetrics(), ...saved, shiftDirections: new Set(saved.shiftDirections || []) }
                : createEmptyMetrics({ isCoopRematch });
        }
        if (joinedAsGuest) {
            metricsRef.current.joinedAsGuest = true;
            persistMetrics();
        }
        if (playing) {
            const m = metricsRef.current;
            const now = Date.now();
            if (m.lastPlayedAt && now - m.lastPlayedAt >= 7 * 86400000) m.resumedAfterWeek = true;
            m.lastPlayedAt = now;
            persistMetrics();
        }
    }, [persistMetrics]);

    const resetGameMetrics = useCallback((options = {}) => {
        metricsRef.current = createEmptyMetrics(options);
        persistMetrics();
    }, [persistMetrics]);

    const triggerEvent = useCallback((eventType) => {
        const now = new Date().toISOString();
        return applyMutation((state) => evaluateStampEvent(state, eventType, now)).newlyUnlocked;
    }, [applyMutation]);

    const recordShift = useCallback((axis, direction) => {
        metricsRef.current.shiftCount += 1;
        metricsRef.current.shiftDirections.add(getShiftDirectionKey(axis, direction));
        persistMetrics();
        triggerEvent('shift_performed');
    }, [persistMetrics, triggerEvent]);

    const setMetric = useCallback((key) => {
        metricsRef.current[key] = true;
        persistMetrics();
    }, [persistMetrics]);
    const recordConflict = useCallback(() => setMetric('hadConflict'), [setMetric]);
    const recordUndo = useCallback(() => setMetric('usedUndo'), [setMetric]);
    const recordNote = useCallback(() => setMetric('usedNotes'), [setMetric]);
    const recordHint = useCallback(() => setMetric('usedHint'), [setMetric]);
    const recordNightGhost = useCallback(() => setMetric('hadNightGhost'), [setMetric]);
    const recordAudible = useCallback(() => setMetric('wasAudible'), [setMetric]);
    const recordSpectatorHintSent = useCallback(() => setMetric('spectatorSentHint'), [setMetric]);
    const recordCompletedUnit = useCallback(() => {
        if (metricsRef.current.shiftCount > 0) triggerEvent('turning_point');
    }, [triggerEvent]);

    const recordBackgroundSeen = useCallback((backgroundId) => {
        const now = new Date().toISOString();
        return applyMutation((state) => evaluateBackgroundSeen(state, backgroundId, now)).newlyUnlocked;
    }, [applyMutation]);

    const recordTutorialLessons = useCallback((completedIds) => {
        if (!Array.isArray(completedIds)) return;
        const done = CORE_LESSON_IDS.every((id) => completedIds.includes(id));
        if (done) triggerEvent('tutorial_completed');
    }, [triggerEvent]);

    const recordKonami = useCallback(() => triggerEvent('konami'), [triggerEvent]);
    const recordFistBump = useCallback(() => triggerEvent('fist_bump'), [triggerEvent]);
    const recordTicTacToeTriggered = useCallback(() => triggerEvent('tic_tac_toe_triggered'), [triggerEvent]);
    const recordTicTacToeWon = useCallback(() => triggerEvent('tic_tac_toe_won'), [triggerEvent]);
    const recordWatchInteraction = useCallback(() => triggerEvent('watch_interaction'), [triggerEvent]);
    const discoverCrookedStamp = useCallback(() => triggerEvent('crooked_stamp'), [triggerEvent]);

    const recordSpectatedGameSolved = useCallback(() => {
        if (metricsRef.current.spectatorSentHint) {
            triggerEvent('watch_hint_solved');
            metricsRef.current.spectatorSentHint = false;
            persistMetrics();
        }
    }, [persistMetrics, triggerEvent]);

    const recordPuzzleSolved = useCallback(({
        puzzleKey,
        variant,
        difficulty,
        elapsedSeconds,
        hintsUsed = 0,
        isCoop = false,
        playerResults = [],
        board = null,
        isSilent = false,
    }) => {
        if (puzzleKey && lastSolvedKeyRef.current === puzzleKey) return [];
        lastSolvedKeyRef.current = puzzleKey || String(Date.now());

        const m = metricsRef.current;
        const now = new Date();
        const totalHints = Math.max(hintsUsed, m.usedHint ? 1 : 0);
        const context = {
            puzzleKey,
            variant,
            difficulty,
            elapsedSeconds,
            shiftCount: m.shiftCount,
            shiftDirections: Array.from(m.shiftDirections),
            hintsUsed: totalHints,
            usedNotes: m.usedNotes,
            usedUndo: m.usedUndo,
            hadConflict: m.hadConflict,
            hadNightGhost: m.hadNightGhost,
            isCoop,
            isCoopRematch: m.isCoopRematch,
            playerResults,
            board,
            isSilent: isSilent && !m.wasAudible,
            resumedAfterWeek: m.resumedAfterWeek,
            joinedAsGuest: m.joinedAsGuest,
            localHour: now.getHours(),
            localMinute: now.getMinutes(),
            localDateKey: formatLocalDateKey(now),
        };
        return applyMutation((state) => evaluatePuzzleSolved(state, context, now.toISOString())).newlyUnlocked;
    }, [applyMutation]);

    return useMemo(() => ({
        stampsState,
        tabUnlocked: stampsState.tabUnlocked,
        tabJustUnlocked,
        activeCelebration,
        dismissCelebration,
        replayCelebration,
        resetGameMetrics,
        setPuzzleScope,
        recordAudible,
        recordCompletedUnit,
        recordShift,
        recordConflict,
        recordUndo,
        recordNote,
        recordHint,
        recordNightGhost,
        recordSpectatorHintSent,
        recordSpectatedGameSolved,
        recordTutorialLessons,
        recordKonami,
        recordFistBump,
        recordTicTacToeTriggered,
        recordTicTacToeWon,
        recordWatchInteraction,
        discoverCrookedStamp,
        recordBackgroundSeen,
        triggerEvent,
        recordPuzzleSolved,
    }), [
        stampsState,
        tabJustUnlocked,
        activeCelebration,
        dismissCelebration,
        replayCelebration,
        resetGameMetrics,
        setPuzzleScope,
        recordAudible,
        recordCompletedUnit,
        recordShift,
        recordConflict,
        recordUndo,
        recordNote,
        recordHint,
        recordNightGhost,
        recordSpectatorHintSent,
        recordSpectatedGameSolved,
        recordTutorialLessons,
        recordKonami,
        recordFistBump,
        recordTicTacToeTriggered,
        recordTicTacToeWon,
        recordWatchInteraction,
        discoverCrookedStamp,
        recordBackgroundSeen,
        triggerEvent,
        recordPuzzleSolved,
    ]);
}
