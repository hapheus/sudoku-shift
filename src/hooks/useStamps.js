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
import { loadStampsState, saveStampsState } from '../services/stamps-storage.js';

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
} = {}) {
    const [stampsState, setStampsState] = useState(() => loadStampsState());
    const [activeCelebration, setActiveCelebration] = useState(null);
    const [tabJustUnlocked, setTabJustUnlocked] = useState(false);

    const stampsStateRef = useRef(stampsState);
    const activeCelebrationRef = useRef(activeCelebration);
    const onNavigateToStampsRef = useRef(onNavigateToStamps);
    const metricsRef = useRef(createEmptyMetrics());
    const lastSolvedKeyRef = useRef(null);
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

    const commitState = useCallback((nextState) => {
        if (nextState === stampsStateRef.current) return nextState;
        if (JSON.stringify(nextState) === JSON.stringify(stampsStateRef.current)) {
            return stampsStateRef.current;
        }
        const saved = saveStampsState(nextState);
        stampsStateRef.current = saved;
        setStampsState(saved);
        return saved;
    }, []);

    useEffect(() => () => {
        clearTimeout(celebrationTimerRef.current);
        clearTimeout(tabNavigateTimerRef.current);
        clearTimeout(tabRevealTimerRef.current);
    }, []);

    // Queue next unseen celebration:
    // - Before the Stamp Book is unlocked: wait until back on Setup with navigation visible
    //   so the first solve isn't interrupted and the tab reveal lands on the visible BottomNav.
    // - Once unlocked: pop up immediately whenever a new stamp is earned (including during gameplay).
    const canShowCelebration = stampsState.tabUnlocked ? true : isOnSetupWithNav;
    useEffect(() => {
        if (!canShowCelebration || activeCelebration) return undefined;
        const nextId = getNextUnseenCelebration(stampsState);
        if (!nextId) return undefined;

        clearTimeout(celebrationTimerRef.current);
        celebrationTimerRef.current = setTimeout(() => {
            const latest = stampsStateRef.current;
            const queuedId = getNextUnseenCelebration(latest);
            if (!queuedId) return;
            const unlocksTab = queuedId === HERO_STAMP_ID && !latest.tabUnlocked;
            soundEffectsRef?.current?.playStampPress?.();
            showCelebration({ id: queuedId, isReplay: false, unlocksTab });
        }, CELEBRATION_DELAY_MS);

        return () => clearTimeout(celebrationTimerRef.current);
    }, [activeCelebration, canShowCelebration, showCelebration, soundEffectsRef, stampsState]);

    const dismissCelebration = useCallback(() => {
        const current = activeCelebrationRef.current;
        if (!current) return;
        showCelebration(null);
        if (current.isReplay) return;
        const prev = stampsStateRef.current;
        const next = markStampCelebrationSeen(prev, current.id);
        commitState(next);
        if (!prev.tabUnlocked && next.tabUnlocked) {
            setTabJustUnlocked(true);
            soundEffectsRef?.current?.playUnitCompleted?.();
            clearTimeout(tabNavigateTimerRef.current);
            tabNavigateTimerRef.current = setTimeout(() => {
                onNavigateToStampsRef.current?.();
            }, TAB_REVEAL_NAVIGATE_MS);
            clearTimeout(tabRevealTimerRef.current);
            tabRevealTimerRef.current = setTimeout(() => {
                setTabJustUnlocked(false);
            }, TAB_REVEAL_HIGHLIGHT_MS);
        }
    }, [commitState, showCelebration, soundEffectsRef]);

    const replayCelebration = useCallback((stampId) => {
        if (!stampId || !stampsStateRef.current.unlocked[stampId]) return;
        soundEffectsRef?.current?.playStampPress?.();
        showCelebration({ id: stampId, isReplay: true, unlocksTab: false });
    }, [showCelebration, soundEffectsRef]);

    const resetGameMetrics = useCallback((options = {}) => {
        metricsRef.current = createEmptyMetrics(options);
    }, []);

    const recordShift = useCallback((axis, direction) => {
        metricsRef.current.shiftCount += 1;
        metricsRef.current.shiftDirections.add(getShiftDirectionKey(axis, direction));
    }, []);

    const recordConflict = useCallback(() => {
        metricsRef.current.hadConflict = true;
    }, []);

    const recordUndo = useCallback(() => {
        metricsRef.current.usedUndo = true;
    }, []);

    const recordNote = useCallback(() => {
        metricsRef.current.usedNotes = true;
    }, []);

    const recordHint = useCallback(() => {
        metricsRef.current.usedHint = true;
    }, []);

    const recordNightGhost = useCallback(() => {
        metricsRef.current.hadNightGhost = true;
    }, []);

    const recordSpectatorHintSent = useCallback(() => {
        metricsRef.current.spectatorSentHint = true;
    }, []);

    const triggerEvent = useCallback((eventType) => {
        const { nextState, newlyUnlocked } = evaluateStampEvent(stampsStateRef.current, eventType, new Date().toISOString());
        commitState(nextState);
        return newlyUnlocked;
    }, [commitState]);

    const recordBackgroundSeen = useCallback((backgroundId) => {
        const { nextState, newlyUnlocked } = evaluateBackgroundSeen(stampsStateRef.current, backgroundId, new Date().toISOString());
        commitState(nextState);
        return newlyUnlocked;
    }, [commitState]);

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
        }
    }, [triggerEvent]);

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
        const { nextState, newlyUnlocked } = evaluatePuzzleSolved(
            stampsStateRef.current,
            {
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
                isSilent,
                localHour: now.getHours(),
                localMinute: now.getMinutes(),
                localDateKey: formatLocalDateKey(now),
            },
            now.toISOString(),
        );
        commitState(nextState);
        return newlyUnlocked;
    }, [commitState]);

    return useMemo(() => ({
        stampsState,
        tabUnlocked: stampsState.tabUnlocked,
        tabJustUnlocked,
        activeCelebration,
        dismissCelebration,
        replayCelebration,
        resetGameMetrics,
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
