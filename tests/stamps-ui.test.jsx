import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import deMessages from '../src/locales/de.json';
import { BottomNav } from '../src/components/BottomNav.jsx';
import { StampCelebration, StampTabRevealEffect } from '../src/components/StampCelebration.jsx';
import { StampsView } from '../src/components/StampsView.jsx';
import {
    HERO_STAMP_ID,
    createDefaultStampsState,
    evaluatePuzzleSolved,
    markStampCelebrationSeen,
} from '../src/domain/stamps.js';

describe('Stamps UI components', () => {
    it('shows the Stamps tab in BottomNav only when unlocked and applies reveal animation', () => {
        const onSelectTab = vi.fn();
        const { rerender } = render(
            <BottomNav activeTab="play" onSelectTab={onSelectTab} showStampsTab={false} messages={deMessages} />,
        );
        expect(screen.queryByRole('tab', { name: 'Stempel' })).not.toBeInTheDocument();

        rerender(
            <BottomNav
                activeTab="play"
                onSelectTab={onSelectTab}
                showStampsTab
                stampsJustUnlocked
                messages={deMessages}
            />,
        );
        const stampsTab = screen.getByRole('tab', { name: 'Stempel' });
        expect(stampsTab).toBeInTheDocument();
        expect(stampsTab).toHaveClass('bottom-nav__item--reveal');

        fireEvent.click(stampsTab);
        expect(onSelectTab).toHaveBeenCalledWith('stamps');
    });

    it('renders StampCelebration with tab-unlock note and closes on click or Escape', () => {
        const onDismiss = vi.fn();
        render(
            <StampCelebration
                celebration={{ id: HERO_STAMP_ID, isReplay: false, unlocksTab: true }}
                onDismiss={onDismiss}
                messages={deMessages}
            />,
        );

        expect(screen.getByTestId('stamp-celebration-dialog')).toBeInTheDocument();
        expect(screen.getByText('Erster Abdruck')).toBeInTheDocument();
        expect(screen.getByTestId('stamp-tab-unlock-note')).toBeInTheDocument();

        fireEvent.keyDown(document, { key: 'Escape' });
        expect(onDismiss).toHaveBeenCalledTimes(1);

        fireEvent.click(screen.getByRole('button', { name: 'Wunderbar' }));
        expect(onDismiss).toHaveBeenCalledTimes(2);
    });

    it('renders StampsView organically, replays unlocked stamps, and discovers the crooked stamp after 3 taps', () => {
        let state = evaluatePuzzleSolved(
            createDefaultStampsState(),
            { variant: '2x3', difficulty: 'easy', elapsedSeconds: 180, hintsUsed: 1, usedNotes: true, usedUndo: true, hadConflict: true },
            '2026-12-18T14:00:00.000Z',
        ).nextState;
        state = markStampCelebrationSeen(state, HERO_STAMP_ID);

        const onReplayStamp = vi.fn();
        const onDiscoverCrookedStamp = vi.fn();

        render(
            <StampsView
                stampsState={state}
                language="de"
                onReplayStamp={onReplayStamp}
                onDiscoverCrookedStamp={onDiscoverCrookedStamp}
                messages={deMessages}
            />,
        );

        expect(screen.getByTestId('stamps-discovered-total')).toHaveTextContent('3 Stempel gesammelt');
        // Unlocked categories appear organically while untouched categories stay hidden
        expect(screen.getByTestId('stamps-section-milestones')).toBeInTheDocument();
        expect(screen.getByTestId('stamps-section-calendar')).toBeInTheDocument();
        expect(screen.queryByTestId('stamps-section-shifts')).not.toBeInTheDocument();
        // Open and Hidden sections are present
        expect(screen.getByTestId('stamps-section-open')).toBeInTheDocument();
        expect(screen.getByTestId('stamps-section-hidden')).toBeInTheDocument();

        // Clicking an unlocked stamp triggers replay
        fireEvent.click(screen.getByTestId(`stamp-card-${HERO_STAMP_ID}`));
        expect(onReplayStamp).toHaveBeenCalledWith(HERO_STAMP_ID);

        // Crooked mystery stamp unlocks on 3rd tap
        const crooked = screen.getByTestId('stamp-hidden-crooked_stamp');
        fireEvent.click(crooked);
        fireEvent.click(crooked);
        expect(onDiscoverCrookedStamp).not.toHaveBeenCalled();
        fireEvent.click(crooked);
        expect(onDiscoverCrookedStamp).toHaveBeenCalledTimes(1);
    });

    it('aims StampTabRevealEffect dynamically at the Stamps nav tab in portrait and landscape, with fallback', () => {
        const originalInnerWidth = window.innerWidth;
        const originalInnerHeight = window.innerHeight;

        try {
            // Portrait layout: Stamps tab in bottom bar
            Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 });
            Object.defineProperty(window, 'innerHeight', { configurable: true, value: 844 });

            const { rerender, unmount } = render(
                <>
                    <BottomNav activeTab="play" onSelectTab={vi.fn()} showStampsTab stampsJustUnlocked messages={deMessages} />
                    <StampTabRevealEffect active />
                </>,
            );

            const stampsTab = document.querySelector('[data-nav-tab="stamps"]');
            expect(stampsTab).toBeTruthy();
            stampsTab.getBoundingClientRect = () => ({
                left: 200,
                top: 780,
                width: 90,
                height: 56,
                right: 290,
                bottom: 836,
                x: 200,
                y: 780,
                toJSON: () => ({}),
            });

            // Re-trigger measurement via resize
            fireEvent(window, new Event('resize'));

            const stage = screen.getByTestId('stamps-tab-reveal-effect');
            expect(stage.style.getPropertyValue('--reveal-target-x')).toBe('245px');
            expect(stage.style.getPropertyValue('--reveal-target-y')).toBe('808px');
            expect(stage.style.getPropertyValue('--reveal-delta-x')).toBe('50px');
            expect(stage.style.getPropertyValue('--reveal-delta-y')).toBe('386px');

            // Landscape layout: Stamps tab at top right
            Object.defineProperty(window, 'innerWidth', { configurable: true, value: 844 });
            Object.defineProperty(window, 'innerHeight', { configurable: true, value: 390 });
            stampsTab.getBoundingClientRect = () => ({
                left: 700,
                top: 12,
                width: 72,
                height: 44,
                right: 772,
                bottom: 56,
                x: 700,
                y: 12,
                toJSON: () => ({}),
            });
            fireEvent(window, new Event('resize'));

            expect(stage.style.getPropertyValue('--reveal-target-x')).toBe('736px');
            expect(stage.style.getPropertyValue('--reveal-target-y')).toBe('34px');
            expect(stage.style.getPropertyValue('--reveal-delta-x')).toBe('314px');
            expect(stage.style.getPropertyValue('--reveal-delta-y')).toBe('-161px');

            // Fallback when Stamps tab is not mounted
            rerender(<StampTabRevealEffect active />);
            const fallbackStage = screen.getByTestId('stamps-tab-reveal-effect');
            expect(fallbackStage.style.getPropertyValue('--reveal-target-x')).toBe(`${844 * 0.625}px`);
            expect(fallbackStage.style.getPropertyValue('--reveal-target-y')).toBe(`${390 - 36}px`);

            unmount();
        } finally {
            Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalInnerWidth });
            Object.defineProperty(window, 'innerHeight', { configurable: true, value: originalInnerHeight });
        }
    });
});
