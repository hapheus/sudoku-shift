import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { App } from '../src/App.jsx';
import { SettingsPanel } from '../src/components/SettingsPanel.jsx';
import { SetupView } from '../src/components/SetupView.jsx';
import { TutorialDialog } from '../src/components/TutorialDialog.jsx';
import {
    SOLVING_STRATEGIES,
    STRATEGY_TIERS,
    TUTORIAL_SOL_6,
    TUTORIAL_SOL_9,
    applyTutorialShift,
    computeTutorialAutoHint,
    createTutorialShiftState,
} from '../src/domain/tutorial-data.js';
import { findConflicts } from '../src/domain/sudoku-board-metrics.js';
import deMessages from '../src/locales/de.json';
import enMessages from '../src/locales/en.json';
import {
    CORE_LESSON_IDS,
    loadCompletedTutorialLessons,
    loadTutorialHintDismissed,
    normalizeCompletedLessons,
    saveCompletedTutorialLessons,
    saveTutorialHintDismissed,
} from '../src/services/tutorial-progress.js';

describe('tutorial persistence & domain data', () => {
    beforeEach(() => {
        localStorage.clear();
    });

    it('persists first-launch hint dismissal and normalized core lesson progress', () => {
        expect(loadTutorialHintDismissed()).toBe(false);
        saveTutorialHintDismissed(true);
        expect(loadTutorialHintDismissed()).toBe(true);

        expect(loadCompletedTutorialLessons()).toEqual([]);
        expect(normalizeCompletedLessons('invalid')).toEqual([]);
        expect(normalizeCompletedLessons(['s6', 'strategies', 's6', 'multi', 'unknown'])).toEqual(['s6', 'multi']);

        saveCompletedTutorialLessons(['s6', 's9', 'strategies']);
        expect(loadCompletedTutorialLessons()).toEqual(['s6', 's9']);
    });

    it('uses mathematically valid 6x6/9x9 boards, valid shifts, and a real logical automatic hint', () => {
        expect(findConflicts(TUTORIAL_SOL_6, '2x3')).toEqual([]);
        expect(findConflicts(TUTORIAL_SOL_9, '3x3')).toEqual([]);

        const initial = createTutorialShiftState();
        const colShifted = applyTutorialShift(initial, 8, 'col', -1);
        expect(colShifted.nextSelected).toBe(7);
        expect(findConflicts(colShifted.nextState.board, '2x3')).toEqual([]);
        expect(colShifted.flashIndices.size).toBe(12);

        const rowShifted = applyTutorialShift(colShifted.nextState, 7, 'row', 1);
        expect(rowShifted.nextSelected).toBe(1);
        expect(findConflicts(rowShifted.nextState.board, '2x3')).toEqual([]);

        const hint = computeTutorialAutoHint();
        expect(hint).toMatchObject({ index: 2, digit: 4, technique: 'full_house', unitType: 'box' });
    });

    it('provides localized DE and EN strings for every tutorial and optional strategy key', () => {
        const enKeys = Object.keys(enMessages).sort();
        const deKeys = Object.keys(deMessages).sort();
        expect(deKeys).toEqual(enKeys);

        for (const tier of STRATEGY_TIERS) {
            expect(SOLVING_STRATEGIES.some((s) => s.tier === tier)).toBe(true);
        }
        for (const strategy of SOLVING_STRATEGIES) {
            expect(enMessages[`strat_${strategy.id}_title`]).toBeTruthy();
            expect(enMessages[`strat_${strategy.id}_body`]).toBeTruthy();
            expect(enMessages[`strat_${strategy.id}_example`]).toBeTruthy();
            expect(deMessages[`strat_${strategy.id}_title`]).toBeTruthy();
            expect(deMessages[`strat_${strategy.id}_body`]).toBeTruthy();
            expect(deMessages[`strat_${strategy.id}_example`]).toBeTruthy();

            const { board } = strategy;
            const givenIndices = Object.keys(board.givens || {}).map(Number);
            const noteIndices = Object.keys(board.notes || {}).map(Number);
            for (const idx of [...givenIndices, ...noteIndices]) {
                expect(idx).toBeGreaterThanOrEqual(0);
                expect(idx).toBeLessThan(81);
            }
            // No cell should have both a given and candidate notes
            for (const idx of givenIndices) {
                expect(board.notes?.[idx]).toBeUndefined();
                expect(board.givens[idx]).toBeGreaterThanOrEqual(1);
                expect(board.givens[idx]).toBeLessThanOrEqual(9);
            }
            // Every keepNote / elimNote must exist in the cell's notes
            for (const [idx, digits] of Object.entries(board.keepNotes || {})) {
                for (const d of digits) expect(board.notes[idx]).toContain(d);
            }
            for (const [idx, digits] of Object.entries(board.elimNotes || {})) {
                for (const d of digits) expect(board.notes[idx]).toContain(d);
            }
            // Every strategy demonstrates either an elimination or a forced digit placement
            const hasEffect = Object.keys(board.elimNotes || {}).length > 0
                || Object.keys(board.placeDigit || {}).length > 0;
            expect(hasEffect).toBe(true);
        }
    });
});

describe('TutorialDialog interactive lessons & optional strategies', () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('walks through all 4 core lessons including automatic hints without forcing strategies into the track', () => {
        const onCompleteLesson = vi.fn();
        const onClose = vi.fn();

        render(
            <TutorialDialog
                isOpen
                completedLessons={[]}
                onCompleteLesson={onCompleteLesson}
                onClose={onClose}
                messages={deMessages}
            />,
        );

        expect(screen.getByRole('dialog', { name: deMessages.tutorialTitle })).toBeInTheDocument();
        expect(document.querySelectorAll('.tut-lesson-card[data-lesson-id]')).toHaveLength(CORE_LESSON_IDS.length);

        // Lesson 1: Sudoku 6x6
        fireEvent.click(document.querySelector('[data-lesson-id="s6"]'));
        fireEvent.click(screen.getByRole('tab', { name: deMessages.tutorialS6UnitCol }));
        expect(screen.getByText(deMessages.tutorialS6UnitColFb)).toBeInTheDocument();
        fireEvent.click(screen.getByRole('tab', { name: deMessages.tutorialS6UnitBox }));
        expect(screen.getByText(deMessages.tutorialS6UnitBoxFb)).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: deMessages.tutorialNextStep }));
        fireEvent.click(screen.getByRole('button', { name: '4' }));
        expect(screen.getByText(deMessages.tutorialS6Step2Err.replace('{digit}', '4'))).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: '6' }));
        expect(screen.getByText(deMessages.tutorialS6Step2Ok)).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: deMessages.tutorialNextStep }));
        expect(onCompleteLesson).not.toHaveBeenCalled();

        // Advance to Lesson 2: Sudoku 9x9 (completes s6 on advancing from final step)
        fireEvent.click(screen.getByRole('button', { name: /Weiter: Sudoku 9×9/ }));
        expect(onCompleteLesson).toHaveBeenCalledWith('s6');
        expect(screen.getByText(deMessages.tutorialS9Step1Heading)).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: deMessages.tutorialNextStep }));
        fireEvent.click(screen.getByRole('button', { name: '5' }));
        expect(screen.getByText(deMessages.tutorialS9Step2Err.replace('{digit}', '5'))).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: '7' }));
        expect(screen.getByText(deMessages.tutorialS9Step2Ok)).toBeInTheDocument();

        // Step 3: Pencil Notes (toggling OFF shows explicit hint instead of silent override)
        fireEvent.click(screen.getByRole('button', { name: deMessages.tutorialNextStep }));
        fireEvent.click(screen.getByRole('button', { name: deMessages.tutorialS9NotesOn }));
        expect(screen.getByRole('button', { name: deMessages.tutorialS9NotesOff })).toBeInTheDocument();
        expect(screen.getByText(deMessages.tutorialS9NotesTurnOnHint)).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: deMessages.tutorialS9NotesOff }));
        fireEvent.click(screen.getByRole('button', { name: '2' }));
        fireEvent.click(screen.getByRole('button', { name: '4' }));
        expect(screen.getByText(deMessages.tutorialS9Step3Ok)).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: '2' }));

        // Step 4: Automatic Hints (2-step interactive demo)
        fireEvent.click(screen.getByRole('button', { name: deMessages.tutorialNextStep }));
        expect(screen.getByText(deMessages.tutorialS9Step4Heading)).toBeInTheDocument();
        const hintBtn = document.getElementById('tut-auto-hint-btn');
        fireEvent.click(hintBtn);
        expect(hintBtn).toHaveTextContent(deMessages.tutorialS9HintBtnArmed);
        fireEvent.click(hintBtn);
        expect(hintBtn).toBeDisabled();
        expect(hintBtn).toHaveTextContent(deMessages.tutorialS9HintBtnDone);
        fireEvent.click(screen.getByRole('button', { name: deMessages.tutorialS9HintReset }));
        expect(hintBtn).not.toBeDisabled();

        // Advance to Lesson 3: Shift (short label prevents clipping, marks s9 complete)
        fireEvent.click(screen.getByRole('button', { name: 'Weiter: Shift' }));
        expect(onCompleteLesson).toHaveBeenCalledWith('s9');
        expect(screen.getByText(deMessages.tutorialShiftStep1Heading)).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: deMessages.tutorialNextStep }));

        fireEvent.click(screen.getByRole('button', { name: deMessages.shiftColLeft }));
        expect(screen.getByText(deMessages.tutorialShiftStep2Ok.replace('{count}', '1'))).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: deMessages.shiftRowUp }));
        fireEvent.click(screen.getByRole('button', { name: deMessages.shiftRowDown }));
        fireEvent.click(screen.getByRole('button', { name: deMessages.shiftColRight }));
        fireEvent.keyDown(document, { key: 'ArrowLeft', shiftKey: true });
        // Clickable cell aria-label includes visible digit (WCAG 2.5.3)
        fireEvent.click(screen.getByRole('button', { name: /A1, \d/ }));
        fireEvent.click(screen.getByRole('button', { name: deMessages.tutorialShiftReset }));
        expect(screen.getByText(deMessages.tutorialShiftStep2Idle)).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: deMessages.tutorialNextStep }));

        // Advance to Lesson 4: Multiplayer
        fireEvent.click(screen.getByRole('button', { name: 'Weiter: Multiplayer' }));
        expect(onCompleteLesson).toHaveBeenCalledWith('shift');
        expect(screen.getByText(deMessages.tutorialMultiPartnerWait)).toBeInTheDocument();
        act(() => {
            vi.advanceTimersByTime(1200);
        });
        expect(screen.getByText(deMessages.tutorialMultiPartnerDone)).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: deMessages.tutorialMultiReplay }));
        act(() => {
            vi.advanceTimersByTime(1200);
        });

        fireEvent.click(screen.getByRole('button', { name: deMessages.tutorialNextStep }));
        fireEvent.click(document.getElementById('tut-mp-hint-btn'));
        expect(screen.getByText(deMessages.tutorialMultiHintApplied)).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: deMessages.spectatorReactionFallback.replace('{emoji}', '🔥') }));
        act(() => {
            vi.advanceTimersByTime(1600);
        });

        fireEvent.click(screen.getByRole('button', { name: deMessages.tutorialNextStep }));

        // Final button completes multi and returns to Hub (does NOT auto-enter optional strategies!)
        fireEvent.click(screen.getByRole('button', { name: deMessages.tutorialFinishTrack }));
        expect(onCompleteLesson).toHaveBeenCalledWith('multi');
        expect(document.getElementById('tut-open-strategies-btn')).toBeInTheDocument();
    });

    it('opens optional Sudoku solving strategies separately, switches tiers, and shows interactive 9x9 board examples on click', () => {
        const onCompleteLesson = vi.fn();
        render(
            <TutorialDialog
                isOpen
                completedLessons={['s6']}
                onCompleteLesson={onCompleteLesson}
                onClose={vi.fn()}
                messages={enMessages}
            />,
        );

        fireEvent.click(document.getElementById('tut-open-strategies-btn'));
        expect(screen.getByRole('dialog', { name: enMessages.tutorialStrategiesTitle })).toBeInTheDocument();
        expect(screen.getByText(enMessages.strat_nakedPair_title)).toBeInTheDocument();

        // Click a placement strategy (Hidden Single) -> opens 9x9 board example & Before/After toggle
        fireEvent.click(document.querySelector('[data-strategy-id="hiddenSingle"]'));
        expect(screen.getByRole('dialog', { name: enMessages.strat_hiddenSingle_title })).toBeInTheDocument();
        expect(screen.getByText(enMessages.strat_hiddenSingle_example)).toBeInTheDocument();
        // Single contextual back button and accurate legend (no phantom Link/Wing on Hidden Single)
        expect(document.querySelectorAll('.tut-subbar__back')).toHaveLength(1);
        expect(screen.queryByText(enMessages.tutorialStratLegendLink)).not.toBeInTheDocument();
        expect(screen.getByText(enMessages.tutorialStratLegendFocus)).toBeInTheDocument();
        expect(document.querySelector('.tut-board--9')).toBeInTheDocument();
        fireEvent.click(document.getElementById('tut-strat-after-btn'));
        expect(document.querySelector('.tut-cell--solved')).toBeInTheDocument();
        fireEvent.click(document.getElementById('tut-strat-before-btn'));

        // Navigate to next strategy inside tier and back to list
        fireEvent.click(screen.getByRole('button', { name: enMessages.tutorialStratNext }));
        expect(screen.getByText(enMessages.strat_nakedSingle_example)).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: enMessages.tutorialStratPrev }));
        expect(screen.getByText(enMessages.strat_hiddenSingle_example)).toBeInTheDocument();
        fireEvent.click(document.getElementById('tut-strat-back-list'));

        // Switch to Tier 2 via arrow key & open X-Wing elimination example
        const tier1Tab = screen.getByRole('tab', { name: enMessages.tutorialStratTier1 });
        fireEvent.keyDown(tier1Tab, { key: 'ArrowRight' });
        expect(screen.getByText(enMessages.strat_xWing_title)).toBeInTheDocument();
        fireEvent.click(document.querySelector('[data-strategy-id="xWing"]'));
        expect(document.querySelectorAll('.tut-note--elim').length).toBeGreaterThan(0);
        fireEvent.click(document.getElementById('tut-strat-after-btn'));
        expect(document.querySelectorAll('.tut-note--elim')).toHaveLength(0);
        fireEvent.click(document.getElementById('tut-strat-back-list'));

        // Switch to Tier 3 & open XY-Wing (uses dedicated strategy-link class, never Royal Iris partner cursor)
        fireEvent.click(screen.getByRole('tab', { name: enMessages.tutorialStratTier3 }));
        expect(screen.getByText(enMessages.strat_xyWing_title)).toBeInTheDocument();
        fireEvent.click(document.querySelector('[data-strategy-id="xyWing"]'));
        expect(screen.getByText(enMessages.strat_xyWing_example)).toBeInTheDocument();
        expect(document.querySelectorAll('.tut-cell--partner-cursor')).toHaveLength(0);
        expect(document.querySelectorAll('.tut-cell--strategy-link').length).toBeGreaterThan(0);

        expect(onCompleteLesson).not.toHaveBeenCalled();

        // Navigate back to list, then back to Hub
        fireEvent.click(document.getElementById('tut-strat-back-list'));
        fireEvent.click(screen.getByRole('button', { name: enMessages.tutorialBackToTopics }));
        expect(document.getElementById('tut-open-strategies-btn')).toBeInTheDocument();
    });

    it('supports stepping backwards from step 1 and returning to hub from step 0', () => {
        render(
            <TutorialDialog
                isOpen
                completedLessons={CORE_LESSON_IDS}
                onCompleteLesson={vi.fn()}
                onClose={vi.fn()}
                messages={enMessages}
            />,
        );

        fireEvent.click(document.querySelector('[data-lesson-id="s6"]'));
        fireEvent.click(screen.getByRole('button', { name: enMessages.tutorialNextStep }));
        fireEvent.click(screen.getByRole('button', { name: enMessages.tutorialPrevStep }));
        expect(screen.getByText(enMessages.tutorialS6Step1Heading)).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: enMessages.tutorialPrevStep }));
        expect(document.getElementById('tut-open-strategies-btn')).toBeInTheDocument();
    });
});

describe('Tutorial entry points in SetupView, SettingsPanel, and App', () => {
    beforeEach(() => {
        localStorage.clear();
        sessionStorage.clear();
    });

    it('renders first-launch nudge or always-available tutorial button in SetupView without 0/4 progress badges', () => {
        const onOpenTutorial = vi.fn();
        const onDismissTutorialHint = vi.fn();

        const { rerender } = render(
            <SetupView
                variant="3x3"
                difficulty="medium"
                canResumeGame={false}
                isNativeApp={false}
                showTutorialHint
                onVariantChange={vi.fn()}
                onDifficultyChange={vi.fn()}
                onPlay={vi.fn()}
                onResume={vi.fn()}
                onOpenTutorial={onOpenTutorial}
                onDismissTutorialHint={onDismissTutorialHint}
                onOpenLegalPage={vi.fn()}
                messages={deMessages}
            />,
        );

        // First launch shows nudge only (never duplicate button at bottom)
        expect(document.getElementById('setup-tutorial-nudge')).toBeInTheDocument();
        expect(document.getElementById('setup-tutorial-btn')).toBeNull();
        fireEvent.click(document.getElementById('setup-tutorial-nudge-open'));
        expect(onOpenTutorial).toHaveBeenCalledTimes(1);

        fireEvent.click(document.getElementById('setup-tutorial-nudge-dismiss'));
        expect(onDismissTutorialHint).toHaveBeenCalledTimes(1);

        rerender(
            <SetupView
                variant="3x3"
                difficulty="medium"
                canResumeGame={false}
                isNativeApp={false}
                showTutorialHint={false}
                onVariantChange={vi.fn()}
                onDifficultyChange={vi.fn()}
                onPlay={vi.fn()}
                onResume={vi.fn()}
                onOpenTutorial={onOpenTutorial}
                onDismissTutorialHint={onDismissTutorialHint}
                onOpenLegalPage={vi.fn()}
                messages={deMessages}
            />,
        );

        expect(document.getElementById('setup-tutorial-nudge')).toBeNull();
        expect(document.getElementById('setup-tutorial-btn')).toBeInTheDocument();
        expect(document.querySelector('.setup-tutorial-link__badge')).toBeNull();
    });

    it('renders tutorial entry in SettingsPanel without 0/4 progress pills or altering existing icons', () => {
        const onOpenTutorial = vi.fn();
        render(
            <SettingsPanel
                theme="dark"
                language="en"
                onChangeTheme={vi.fn()}
                onChangeLanguage={vi.fn()}
                onOpenGuide={vi.fn()}
                onOpenTutorial={onOpenTutorial}
                messages={enMessages}
            />,
        );

        expect(document.querySelector('.tut-progress-pill')).toBeNull();
        fireEvent.click(document.getElementById('settings-tutorial-btn'));
        expect(onOpenTutorial).toHaveBeenCalledTimes(1);
    });

    it('wires first-launch hint dismissal, Setup entry, and Settings entry end-to-end in App', () => {
        render(<App />);

        expect(document.getElementById('setup-tutorial-nudge')).toBeInTheDocument();
        fireEvent.click(document.getElementById('setup-tutorial-nudge-dismiss'));
        expect(document.getElementById('setup-tutorial-nudge')).toBeNull();
        expect(loadTutorialHintDismissed()).toBe(true);

        // Always-available Setup button still opens tutorial
        fireEvent.click(document.getElementById('setup-tutorial-btn'));
        expect(document.getElementById('tutorial-dialog')).toBeInTheDocument();
        fireEvent.keyDown(document, { key: 'Escape' });
        expect(document.getElementById('tutorial-dialog')).toBeNull();

        // Settings tab also opens tutorial
        fireEvent.click(screen.getByRole('tab', { name: 'Settings' }));
        fireEvent.click(document.getElementById('settings-tutorial-btn'));
        expect(document.getElementById('tutorial-dialog')).toBeInTheDocument();
    });

    it('opens Tutorial inline in the right pane (panel mode) on both Setup and Settings in landscape', () => {
        const originalMatchMedia = window.matchMedia;
        window.matchMedia = vi.fn().mockImplementation((query) => ({
            matches: query === '(orientation: landscape)',
            media: query,
            onchange: null,
            addEventListener: vi.fn(),
            removeEventListener: vi.fn(),
            addListener: vi.fn(),
            removeListener: vi.fn(),
            dispatchEvent: vi.fn(),
        }));

        try {
            render(<App />);

            // Open Tutorial from Setup first-launch nudge in landscape -> inline right panel, no backdrop
            fireEvent.click(document.getElementById('setup-tutorial-nudge-open'));
            const setupDialog = document.getElementById('tutorial-dialog');
            expect(setupDialog).toHaveClass('dialog-card--panel');
            expect(document.querySelector('.dialog-backdrop')).toBeNull();
            expect(document.getElementById('play-setup')).toHaveAttribute('hidden');

            fireEvent.keyDown(document, { key: 'Escape' });
            expect(document.getElementById('tutorial-dialog')).toBeNull();
            expect(document.getElementById('play-setup')).not.toHaveAttribute('hidden');

            // Switch to Settings and open Tutorial -> inline right panel, hides Settings panel
            fireEvent.click(screen.getByRole('tab', { name: 'Settings' }));
            fireEvent.click(document.getElementById('settings-tutorial-btn'));
            const settingsDialog = document.getElementById('tutorial-dialog');
            expect(settingsDialog).toHaveClass('dialog-card--panel');
            expect(document.querySelector('.dialog-backdrop')).toBeNull();
            expect(document.getElementById('settings-panel')).toHaveAttribute('hidden');
        } finally {
            window.matchMedia = originalMatchMedia;
        }
    });
});
