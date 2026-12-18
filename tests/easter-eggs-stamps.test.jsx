import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import deMessages from '../src/locales/de.json';
import {
    computeEasterSunday,
    getAdventSundayNumber,
    getSpecialCalendarStampIds,
    isEasterHoliday,
    isFridayThe13th,
} from '../src/domain/calendar-stamps.js';
import {
    advanceDigitSequence,
    advanceRubikSquare,
    advanceShiftCircle,
    advanceShiftQuake,
    hasFullNotesInCell,
    hasPerfectDiagonal,
    isPalindromeDuration,
} from '../src/domain/easter-eggs.js';
import {
    HERO_STAMP_ID,
    createDefaultStampsState,
    evaluateBackgroundSeen,
    evaluatePuzzleSolved,
    markStampCelebrationSeen,
} from '../src/domain/stamps.js';
import { SettingsCatPeek } from '../src/components/SettingsCatPeek.jsx';
import { StampsView } from '../src/components/StampsView.jsx';

describe('calendar and holiday calculations', () => {
    it('computes Gregorian Easter Sunday accurately across multiple years', () => {
        expect(computeEasterSunday(2024)).toEqual({ month: 3, day: 31 });
        expect(computeEasterSunday(2025)).toEqual({ month: 4, day: 20 });
        expect(computeEasterSunday(2026)).toEqual({ month: 4, day: 5 });
        expect(computeEasterSunday(2027)).toEqual({ month: 3, day: 28 });
        expect(computeEasterSunday(2028)).toEqual({ month: 4, day: 16 });
        expect(computeEasterSunday(2030)).toEqual({ month: 4, day: 21 });

        expect(isEasterHoliday(2026, 4, 5)).toBe(true); // Easter Sunday
        expect(isEasterHoliday(2026, 4, 6)).toBe(true); // Easter Monday
        expect(isEasterHoliday(2026, 4, 7)).toBe(false);
    });

    it('computes all 4 Advent Sundays accurately', () => {
        // 2026: Dec 24 is Thursday -> 4th Advent is Dec 20
        expect(getAdventSundayNumber(2026, 11, 29)).toBe(1);
        expect(getAdventSundayNumber(2026, 12, 6)).toBe(2);
        expect(getAdventSundayNumber(2026, 12, 13)).toBe(3);
        expect(getAdventSundayNumber(2026, 12, 20)).toBe(4);
        expect(getAdventSundayNumber(2026, 12, 21)).toBeNull();

        // 2028: Dec 24 is Sunday -> 4th Advent is Dec 24
        expect(getAdventSundayNumber(2028, 12, 3)).toBe(1);
        expect(getAdventSundayNumber(2028, 12, 24)).toBe(4);
    });

    it('detects Friday the 13th, leap day, holidays, 11:11, 22:22, and 13:37', () => {
        expect(isFridayThe13th(2026, 2, 13)).toBe(true);
        expect(isFridayThe13th(2026, 3, 13)).toBe(true);
        expect(isFridayThe13th(2026, 11, 13)).toBe(true);
        expect(isFridayThe13th(2026, 4, 13)).toBe(false);

        expect(getSpecialCalendarStampIds({ localDateKey: '2028-02-29', localHour: 13, localMinute: 37 }))
            .toEqual(expect.arrayContaining(['leap_day', 'leet_time']));
        expect(getSpecialCalendarStampIds({ localDateKey: '2026-03-14', localHour: 11, localMinute: 11 }))
            .toEqual(expect.arrayContaining(['pi_day', 'wish_time']));
        expect(getSpecialCalendarStampIds({ localDateKey: '2026-04-05', localHour: 22, localMinute: 22 }))
            .toEqual(expect.arrayContaining(['easter', 'wish_time']));
        expect(getSpecialCalendarStampIds({ localDateKey: '2026-12-24' })).toContain('christmas_eve');
        expect(getSpecialCalendarStampIds({ localDateKey: '2026-12-25' })).toContain('christmas_days');
        expect(getSpecialCalendarStampIds({ localDateKey: '2026-12-31' })).toContain('new_year');
        expect(getSpecialCalendarStampIds({ localDateKey: '2026-01-01' })).toContain('new_year');
        expect(getSpecialCalendarStampIds({ localDateKey: '2026-10-31' })).toContain('halloween');
        expect(getSpecialCalendarStampIds({ localDateKey: '2026-02-14' })).toContain('valentines');
        expect(getSpecialCalendarStampIds({ localDateKey: '2026-06-21' })).toContain('summer_solstice');
        expect(getSpecialCalendarStampIds({ localDateKey: '2026-12-21' })).toContain('winter_solstice');
        expect(getSpecialCalendarStampIds({ localDateKey: '2026-11-13' })).toContain('friday_13th');
    });
});

describe('easter egg pure detectors', () => {
    it('detects perfect diagonal, palindrome duration, full notes, digit scale, and shift tricks', () => {
        const diagBoard = Array(81).fill(1);
        for (let i = 0; i < 9; i += 1) diagBoard[i * 9 + i] = i + 1;
        expect(hasPerfectDiagonal(diagBoard, '3x3')).toBe(true);
        expect(hasPerfectDiagonal(Array(81).fill(1), '3x3')).toBe(false);

        expect(isPalindromeDuration(70)).toBe(true); // 01:10
        expect(isPalindromeDuration(140)).toBe(true); // 02:20
        expect(isPalindromeDuration(741)).toBe(true); // 12:21
        expect(isPalindromeDuration(75)).toBe(false);
        expect(isPalindromeDuration(33)).toBe(false);

        expect(hasFullNotesInCell([1, 2, 3, 4, 5, 6], '2x3')).toBe(true);
        expect(hasFullNotesInCell([1, 2, 3, 4, 5], '2x3')).toBe(false);

        let progress = 0;
        let completed = false;
        for (let d = 1; d <= 6; d += 1) {
            ({ progress, completed } = advanceDigitSequence(progress, d, 6));
        }
        expect(completed).toBe(true);

        let circle = null;
        for (let i = 0; i < 3; i += 1) {
            circle = advanceShiftCircle(circle, { axis: 'row', direction: 1, groupSize: 3 });
        }
        expect(circle.completed).toBe(true);

        let quake = { timestamps: [], triggered: false };
        for (let i = 0; i < 8; i += 1) {
            quake = advanceShiftQuake(quake.timestamps, 1000 + i * 200);
        }
        expect(quake.triggered).toBe(true);

        let rubik = { history: [], completed: false };
        for (const dir of ['up', 'right', 'down', 'left']) {
            rubik = advanceRubikSquare(rubik.history, dir);
        }
        expect(rubik.completed).toBe(true);
    });

    it('awards gallery_lover after 10 unique board backgrounds and silent_solver on mute solve', () => {
        let state = createDefaultStampsState();
        for (let i = 1; i <= 10; i += 1) {
            state = evaluateBackgroundSeen(state, `bg-${i}`, '2026-12-18T12:00:00.000Z').nextState;
        }
        expect(state.unlocked.gallery_lover).toBeTruthy();

        const solved = evaluatePuzzleSolved(state, {
            variant: '3x3',
            difficulty: 'easy',
            elapsedSeconds: 140, // 02:20 palindrome!
            isSilent: true,
            localDateKey: '2026-12-18',
            localHour: 13,
            localMinute: 37,
        }, '2026-12-18T13:37:00.000Z');
        expect(solved.newlyUnlocked).toEqual(expect.arrayContaining(['silent_solver', 'mirror_time', 'leet_time']));
    });
});

describe('SettingsCatPeek and Stamp Book Easter Eggs UI', () => {
    it('renders the Number Cat modal and dismisses on button click', () => {
        const onClose = vi.fn();
        render(<SettingsCatPeek isOpen onClose={onClose} messages={deMessages} />);
        expect(screen.getByTestId('settings-cat-dialog')).toBeInTheDocument();
        expect(screen.getByText('Miau! Du hast mich gefunden.')).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Streicheln & schließen' }));
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('triggers ink_refill after 5 consecutive replays of the same stamp', () => {
        let state = evaluatePuzzleSolved(createDefaultStampsState(), {
            variant: '2x3',
            difficulty: 'easy',
            elapsedSeconds: 180,
            localDateKey: '2026-12-18',
        }).nextState;
        state = markStampCelebrationSeen(state, HERO_STAMP_ID);

        const onReplayStamp = vi.fn();
        const onInkRefill = vi.fn();

        render(
            <StampsView
                stampsState={state}
                language="de"
                onReplayStamp={onReplayStamp}
                onDiscoverCrookedStamp={vi.fn()}
                onInkRefill={onInkRefill}
                messages={deMessages}
            />,
        );

        const card = screen.getByTestId(`stamp-card-${HERO_STAMP_ID}`);
        for (let i = 0; i < 4; i += 1) fireEvent.click(card);
        expect(onInkRefill).not.toHaveBeenCalled();
        fireEvent.click(card);
        expect(onInkRefill).toHaveBeenCalledTimes(1);
    });
});
