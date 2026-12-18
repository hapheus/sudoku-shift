import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    advanceDigitSequence,
    advanceRubikSquare,
    advanceShiftCircle,
    advanceShiftQuake,
    hasFullNotesInCell,
} from '../domain/easter-eggs.js';

const SLEEPY_CELL_IDLE_MS = 60_000;
const FINAL_SPOTLIGHT_DELAY_MS = 5_000;

function getShiftDirKey(axis, direction) {
    if (axis === 'row') return direction < 0 ? 'up' : 'down';
    return direction < 0 ? 'left' : 'right';
}

function pickSolveFxKind(newlyUnlocked) {
    if (!Array.isArray(newlyUnlocked) || newlyUnlocked.length === 0) return null;
    if (newlyUnlocked.includes('friday_13th')) return 'black-cat';
    if (newlyUnlocked.includes('wish_time')) return 'shooting-star';
    if (newlyUnlocked.includes('perfect_diagonal')) return 'diagonal-ray';
    if (newlyUnlocked.some((id) => ['leet_time', 'new_year', 'mirror_time', 'golden_assist'].includes(id))) {
        return 'sparkle';
    }
    return null;
}

export function useEasterEggs({
    stamps,
    soundEffectsRef,
    showFeedback,
    messagesRef,
    gameState,
    selectedIndex,
    isPlayingGame,
    isSpectating,
    boardBackgroundId,
    playPartnerCursorIndices,
    isCoopSession,
}) {
    const [effect, setEffect] = useState(null);
    const [isQuaking, setIsQuaking] = useState(false);
    const [isTitleShifted, setIsTitleShifted] = useState(false);
    const [settingsCatOpen, setSettingsCatOpen] = useState(false);

    const fxSeqRef = useRef(0);
    const fxTimerRef = useRef(null);
    const quakeTimerRef = useRef(null);
    const titleTimerRef = useRef(null);

    const stateRefs = useRef({
        undoStreak: 0,
        givenTapCell: null,
        givenTapCount: 0,
        digitScaleProgress: 0,
        shiftCircle: null,
        shiftQuakeTimes: [],
        rubikHistory: [],
        randomizeCount: 0,
        themeFlipTimes: [],
        titleTapCount: 0,
        sentReactions: new Set(),
        cursorTagCells: new Set(),
    });

    const playFx = useCallback((kind, { label = null, durationMs = 1500 } = {}) => {
        clearTimeout(fxTimerRef.current);
        fxSeqRef.current += 1;
        setEffect({ id: fxSeqRef.current, kind, label });
        fxTimerRef.current = setTimeout(() => setEffect(null), durationMs);
    }, []);

    useEffect(() => () => {
        clearTimeout(fxTimerRef.current);
        clearTimeout(quakeTimerRef.current);
        clearTimeout(titleTimerRef.current);
    }, []);

    const { recordBackgroundSeen, recordConflict, recordHint, recordNote, recordShift, recordSpectatorHintSent, recordUndo, recordWatchInteraction, triggerEvent } = stamps;

    // #16 Vernissage: track unique board artworks seen
    useEffect(() => {
        if (boardBackgroundId) {
            recordBackgroundSeen(boardBackgroundId);
        }
    }, [boardBackgroundId, recordBackgroundSeen]);

    // #9 Sleepy cell: 60s idle while playing with a cell selected -> Zzz
    useEffect(() => {
        if (!isPlayingGame || isSpectating || gameState?.status !== 'in_progress' || selectedIndex === null) {
            return undefined;
        }
        if (stateRefs.current.sleepyFired) return undefined;
        const timer = setTimeout(() => {
            stateRefs.current.sleepyFired = true;
            triggerEvent('sleepy_cell');
            playFx('sleepy', { label: messagesRef?.current?.eeSleepyZzz || 'Zzz', durationMs: 1600 });
        }, SLEEPY_CELL_IDLE_MS);
        return () => clearTimeout(timer);
    }, [gameState?.board, gameState?.status, isPlayingGame, isSpectating, messagesRef, playFx, selectedIndex, triggerEvent]);

    // #5 Final spotlight: 5s pause when exactly 1 empty cell remains
    const emptyCount = gameState?.board ? gameState.board.length - (gameState.filledCount || 0) : 0;
    useEffect(() => {
        if (!isPlayingGame || isSpectating || gameState?.status !== 'in_progress' || emptyCount !== 1) {
            return undefined;
        }
        if (stateRefs.current.spotlightFired) return undefined;
        const timer = setTimeout(() => {
            stateRefs.current.spotlightFired = true;
            triggerEvent('final_spotlight');
            playFx('sparkle', { durationMs: 1100 });
        }, FINAL_SPOTLIGHT_DELAY_MS);
        return () => clearTimeout(timer);
    }, [emptyCount, gameState?.status, isPlayingGame, isSpectating, playFx, triggerEvent]);

    // #20 Cursor tag: co-op cursors land on the same cell across 5 distinct cells
    useEffect(() => {
        if (!isCoopSession || isSpectating || selectedIndex === null) return;
        if (Array.isArray(playPartnerCursorIndices) && playPartnerCursorIndices.includes(selectedIndex)) {
            const seen = stateRefs.current.cursorTagCells;
            seen.add(selectedIndex);
            if (seen.size >= 5) {
                triggerEvent('cursor_tag');
                playFx('sparkle', { durationMs: 1000 });
                seen.clear();
            }
        }
    }, [isCoopSession, isSpectating, playFx, playPartnerCursorIndices, selectedIndex, triggerEvent]);

    const handleShiftEgg = useCallback(({ axis, direction, groupSize = 3 }) => {
        const s = stateRefs.current;
        s.undoStreak = 0;

        // #10 Full circle
        const circle = advanceShiftCircle(s.shiftCircle, { axis, direction, groupSize });
        s.shiftCircle = { key: circle.key, count: circle.count };
        if (circle.completed) {
            triggerEvent('full_circle');
            showFeedback?.(messagesRef?.current?.eeFullCircle || 'Full circle — welcome back!');
        }

        // #11 Shift quake
        const quake = advanceShiftQuake(s.shiftQuakeTimes, Date.now());
        s.shiftQuakeTimes = quake.timestamps;
        if (quake.triggered) {
            triggerEvent('shift_quake');
            setIsQuaking(true);
            clearTimeout(quakeTimerRef.current);
            quakeTimerRef.current = setTimeout(() => setIsQuaking(false), 600);
        }

        // #12 Rubik square
        const rubik = advanceRubikSquare(s.rubikHistory, getShiftDirKey(axis, direction));
        s.rubikHistory = rubik.history;
        if (rubik.completed) {
            triggerEvent('rubik_square');
            playFx('sparkle', { durationMs: 1000 });
        }
    }, [messagesRef, playFx, showFeedback, triggerEvent]);

    const handleCorrectDigitEgg = useCallback(({ digit, maxDigit, usedDigitLock, isFirstCompletedDigit, fixedPartnerMistake }) => {
        const s = stateRefs.current;
        s.undoStreak = 0;

        // #4 Musical scale (1..maxDigit in ascending order)
        const scale = advanceDigitSequence(s.digitScaleProgress, digit, maxDigit);
        s.digitScaleProgress = scale.progress;
        if (scale.completed) {
            triggerEvent('number_scale');
            soundEffectsRef?.current?.playUnitCompleted?.();
            playFx('sparkle', { durationMs: 1100 });
        }

        // #7 Favorite digit (first completed digit while using Digit Lock)
        if (usedDigitLock && isFirstCompletedDigit) {
            triggerEvent('favorite_digit');
            playFx('sparkle', { durationMs: 1000 });
        }

        // #21 Guardian angel (fixed partner's mistake in Co-op)
        if (fixedPartnerMistake) {
            triggerEvent('guardian_angel');
            playFx('sparkle', { durationMs: 1000 });
        }
    }, [playFx, soundEffectsRef, triggerEvent]);

    const handleBoardStampAction = useCallback((action, payload = {}) => {
        const s = stateRefs.current;
        if (action === 'shift') {
            recordShift(payload.axis, payload.direction);
            handleShiftEgg(payload);
            return;
        }
        if (action === 'conflict') {
            s.undoStreak = 0;
            s.digitScaleProgress = 0;
            recordConflict();
            return;
        }
        if (action === 'undo') {
            recordUndo();
            s.undoStreak += 1;
            if (s.undoStreak >= 10) {
                s.undoStreak = 0;
                triggerEvent('rewind_tape');
                playFx('rewind', { label: messagesRef?.current?.eeRewind || 'REW ⏪', durationMs: 1400 });
            }
            return;
        }
        if (action === 'note') {
            recordNote();
            if (payload.notesForCell && hasFullNotesInCell(payload.notesForCell, payload.variant)) {
                triggerEvent('pencil_snap');
                playFx('sparkle', { durationMs: 1000 });
            }
            return;
        }
        if (action === 'hint') {
            recordHint();
            return;
        }
        if (action === 'spectator_hint') {
            recordWatchInteraction();
            recordSpectatorHintSent();
            return;
        }
        if (action === 'given_tap') {
            if (s.givenTapCell === payload.index) {
                s.givenTapCount += 1;
            } else {
                s.givenTapCell = payload.index;
                s.givenTapCount = 1;
            }
            if (s.givenTapCount >= 7) {
                s.givenTapCount = 0;
                triggerEvent('stubborn_clue');
                showFeedback?.(messagesRef?.current?.eeStubbornClue || "I'm not budging an inch!");
            }
            return;
        }
        if (action === 'correct_digit') {
            handleCorrectDigitEgg(payload);
            return;
        }
        if (action === 'golden_assist') {
            triggerEvent('golden_assist');
            playFx('sparkle', { durationMs: 1200 });
        }
    }, [handleCorrectDigitEgg, handleShiftEgg, messagesRef, playFx, recordConflict, recordHint, recordNote, recordShift, recordSpectatorHintSent, recordUndo, recordWatchInteraction, showFeedback, triggerEvent]);

    const handleReactionSent = useCallback((emoji) => {
        recordWatchInteraction();
        const set = stateRefs.current.sentReactions;
        set.add(emoji);
        if (set.size >= 5) {
            triggerEvent('party_starter');
            playFx('sparkle', { durationMs: 1200 });
            set.clear();
        }
    }, [playFx, recordWatchInteraction, triggerEvent]);

    const handleRandomizeName = useCallback(() => {
        stateRefs.current.randomizeCount += 1;
        if (stateRefs.current.randomizeCount >= 10) {
            stateRefs.current.randomizeCount = 0;
            triggerEvent('indecisive_name');
            playFx('sparkle', { durationMs: 1000 });
        }
    }, [playFx, triggerEvent]);

    const handleThemeFlip = useCallback(() => {
        const now = Date.now();
        const recent = [...stateRefs.current.themeFlipTimes, now].filter((ts) => now - ts <= 6000);
        if (recent.length >= 6) {
            stateRefs.current.themeFlipTimes = [];
            triggerEvent('light_switch');
            showFeedback?.(messagesRef?.current?.eeLightSwitch || 'Lights on, lights off — mind the power bill!');
        } else {
            stateRefs.current.themeFlipTimes = recent;
        }
    }, [messagesRef, showFeedback, triggerEvent]);

    const handleTitleTap = useCallback(() => {
        stateRefs.current.titleTapCount += 1;
        if (stateRefs.current.titleTapCount >= 5) {
            stateRefs.current.titleTapCount = 0;
            triggerEvent('title_shift');
            soundEffectsRef?.current?.playShift?.();
            setIsTitleShifted(true);
            clearTimeout(titleTimerRef.current);
            titleTimerRef.current = setTimeout(() => setIsTitleShifted(false), 600);
        }
    }, [soundEffectsRef, triggerEvent]);

    const openSettingsCat = useCallback(() => {
        setSettingsCatOpen(true);
        triggerEvent('settings_cat');
        soundEffectsRef?.current?.playSpectatorCheer?.();
    }, [soundEffectsRef, triggerEvent]);

    const closeSettingsCat = useCallback(() => {
        setSettingsCatOpen(false);
    }, []);

    const triggerSolveFx = useCallback((newlyUnlocked) => {
        const kind = pickSolveFxKind(newlyUnlocked);
        if (kind) {
            playFx(kind, { durationMs: kind === 'black-cat' ? 2300 : 1400 });
        }
    }, [playFx]);

    return useMemo(() => ({
        effect,
        isQuaking,
        isTitleShifted,
        settingsCatOpen,
        openSettingsCat,
        closeSettingsCat,
        handleBoardStampAction,
        handleReactionSent,
        handleRandomizeName,
        handleThemeFlip,
        handleTitleTap,
        triggerSolveFx,
    }), [
        effect,
        isQuaking,
        isTitleShifted,
        settingsCatOpen,
        openSettingsCat,
        closeSettingsCat,
        handleBoardStampAction,
        handleReactionSent,
        handleRandomizeName,
        handleThemeFlip,
        handleTitleTap,
        triggerSolveFx,
    ]);
}
