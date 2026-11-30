import React from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BottomNav } from '../src/components/BottomNav.jsx';
import { DialogCard } from '../src/components/DialogCard.jsx';
import { GameToolbar } from '../src/components/GameToolbar.jsx';
import { PlayerControls } from '../src/components/PlayerControls.jsx';
import { SessionNotices } from '../src/components/SessionNotices.jsx';
import { SpectatorBackButton } from '../src/components/SpectatorBackButton.jsx';
import { StatusBanner } from '../src/components/StatusBanner.jsx';
import { TicTacToeView } from '../src/components/TicTacToeView.jsx';
import { WatcherInteractions } from '../src/components/WatcherInteractions.jsx';
import { createSudokuGame, setCellValue } from '../src/domain/sudoku-engine.js';
import enMessages from '../src/locales/en.json';

const SAMPLE_SOLUTION = [
    5, 3, 4, 6, 7, 8, 9, 1, 2,
    6, 7, 2, 1, 9, 5, 3, 4, 8,
    1, 9, 8, 3, 4, 2, 5, 6, 7,
    8, 5, 9, 7, 6, 1, 4, 2, 3,
    4, 2, 6, 8, 5, 3, 7, 9, 1,
    7, 1, 3, 9, 2, 4, 8, 5, 6,
    9, 6, 1, 5, 3, 7, 2, 8, 4,
    2, 8, 7, 4, 1, 9, 6, 3, 5,
    3, 4, 5, 2, 8, 6, 1, 7, 9,
];

function boardWithFirstCellEmpty() {
    const board = [...SAMPLE_SOLUTION];
    board[0] = 0;
    return board;
}

function createOpenGame(difficulty = 'easy') {
    return createSudokuGame({ difficulty, puzzle: boardWithFirstCellEmpty(), solution: SAMPLE_SOLUTION });
}

function installResizeObserver() {
    const observers = [];
    class FakeResizeObserver {
        constructor(callback) {
            this.callback = callback;
            this.observed = [];
            this.disconnect = vi.fn();
            observers.push(this);
        }

        observe(element) {
            this.observed.push(element);
        }
    }
    vi.stubGlobal('ResizeObserver', FakeResizeObserver);
    return observers;
}

function mockElementWidths(resolveWidth) {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function measure() {
        return { width: resolveWidth(this) };
    });
}

afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

describe('PlayerControls', () => {
    function renderControls(props = {}) {
        const handlers = {
            onUndo: vi.fn(),
            onErase: vi.fn(),
            onToggleNotes: vi.fn(),
            onLocalHint: vi.fn(),
            onDigit: vi.fn(),
        };
        const view = render(
            <PlayerControls
                board={boardWithFirstCellEmpty()}
                notesMode={false}
                canUndo
                {...handlers}
                {...props}
            />,
        );
        return { ...handlers, ...view };
    }

    it('invokes the matching callback for each cell tool and for the tapped digit', () => {
        const { onUndo, onErase, onToggleNotes, onLocalHint, onDigit } = renderControls();
        const tools = within(screen.getByRole('toolbar', { name: 'Cell tools' }));

        fireEvent.click(tools.getByRole('button', { name: 'Undo' }));
        expect(onUndo).toHaveBeenCalledTimes(1);
        fireEvent.click(tools.getByRole('button', { name: 'Erase' }));
        expect(onErase).toHaveBeenCalledTimes(1);
        fireEvent.click(tools.getByRole('button', { name: 'Notes' }));
        expect(onToggleNotes).toHaveBeenCalledTimes(1);
        fireEvent.click(tools.getByRole('button', { name: 'Hint' }));
        expect(onLocalHint).toHaveBeenCalledTimes(1);

        const numpad = within(screen.getByRole('group', { name: 'Number pad 1 to 9' }));
        fireEvent.click(numpad.getByRole('button', { name: 'Enter 5, 1 remaining' }));
        expect(onDigit).toHaveBeenCalledTimes(1);
        expect(onDigit).toHaveBeenCalledWith(5);
    });

    it('marks only the active digit as pressed and leaves digits unpressed when none is active', () => {
        const { rerender } = renderControls({ notesMode: true, activeDigit: 5 });

        expect(screen.getByRole('button', { name: 'Enter 5, 1 remaining' })).toHaveAttribute('aria-pressed', 'true');
        expect(screen.getByRole('button', { name: '1, all 9 placed' })).toHaveAttribute('aria-pressed', 'false');

        rerender(
            <PlayerControls
                board={boardWithFirstCellEmpty()}
                notesMode
                canUndo
                activeDigit={null}
                onUndo={vi.fn()}
                onErase={vi.fn()}
                onToggleNotes={vi.fn()}
                onLocalHint={vi.fn()}
                onDigit={vi.fn()}
            />,
        );
        expect(screen.getByRole('button', { name: 'Enter 5, 1 remaining' })).not.toHaveAttribute('aria-pressed');
    });

    it('disables only Undo when there is nothing to undo', () => {
        renderControls({ canUndo: false });

        expect(screen.getByRole('button', { name: 'Undo' })).toBeDisabled();
        expect(screen.getByRole('button', { name: 'Erase' })).toBeEnabled();
        expect(screen.getByRole('button', { name: 'Notes' })).toBeEnabled();
        expect(screen.getByRole('button', { name: 'Hint' })).toBeEnabled();
    });

    it('locks every tool, digit, shift arrow and note helper once the puzzle is solved', () => {
        renderControls({
            board: [...SAMPLE_SOLUTION],
            isSolved: true,
            notesMode: true,
            canShift: true,
            onShiftRow: vi.fn(),
            onShiftCol: vi.fn(),
            onFillCandidates: vi.fn(),
            onClearNotes: vi.fn(),
        });

        const tools = within(screen.getByRole('toolbar', { name: 'Cell tools' })).getAllByRole('button');
        expect(tools).toHaveLength(4);
        tools.forEach((button) => expect(button).toBeDisabled());

        const digits = within(screen.getByRole('group', { name: 'Number pad 1 to 9' })).getAllByRole('button');
        expect(digits).toHaveLength(9);
        digits.forEach((button) => expect(button).toBeDisabled());

        const shifts = within(screen.getByRole('toolbar', { name: 'Shift row or column within box' })).getAllByRole('button');
        expect(shifts).toHaveLength(4);
        shifts.forEach((button) => expect(button).toBeDisabled());

        expect(screen.queryByRole('group', { name: 'Pencil note helpers' })).not.toBeInTheDocument();
    });

    it('reflects notes mode on the toggle and re-enables completed digits for pencil marks', () => {
        const { onDigit, rerender } = renderControls({ notesMode: false });

        const notesOff = screen.getByRole('button', { name: 'Notes' });
        expect(notesOff).toHaveAttribute('aria-pressed', 'false');
        expect(screen.getByRole('button', { name: '1, all 9 placed' })).toBeDisabled();

        rerender(
            <PlayerControls
                board={boardWithFirstCellEmpty()}
                notesMode
                canUndo
                onUndo={vi.fn()}
                onErase={vi.fn()}
                onToggleNotes={vi.fn()}
                onLocalHint={vi.fn()}
                onDigit={onDigit}
            />,
        );

        expect(screen.getByRole('button', { name: 'Notes On' })).toHaveAttribute('aria-pressed', 'true');
        const completedDigit = screen.getByRole('button', { name: '1, all 9 placed' });
        expect(completedDigit).toBeEnabled();
        fireEvent.click(completedDigit);
        expect(onDigit).toHaveBeenCalledWith(1);
    });

    it('offers only the pencil note helpers that have a handler', () => {
        const onClearNotes = vi.fn();
        const { rerender } = renderControls({ notesMode: true });

        expect(screen.queryByRole('group', { name: 'Pencil note helpers' })).not.toBeInTheDocument();

        rerender(
            <PlayerControls
                board={boardWithFirstCellEmpty()}
                notesMode
                canUndo
                onUndo={vi.fn()}
                onErase={vi.fn()}
                onToggleNotes={vi.fn()}
                onLocalHint={vi.fn()}
                onClearNotes={onClearNotes}
                onDigit={vi.fn()}
            />,
        );

        const helpers = within(screen.getByRole('group', { name: 'Pencil note helpers' }));
        expect(helpers.queryByRole('button', { name: 'Fill Candidates' })).not.toBeInTheDocument();
        fireEvent.click(helpers.getByRole('button', { name: 'Clear Notes' }));
        expect(onClearNotes).toHaveBeenCalledTimes(1);
    });

    it('explains the next tap on the Hint button while a hint is armed', () => {
        const { rerender } = renderControls();
        expect(screen.getByRole('button', { name: 'Hint' })).toHaveAccessibleDescription('Highlight a logically solvable cell');

        rerender(
            <PlayerControls
                board={boardWithFirstCellEmpty()}
                notesMode={false}
                canUndo
                isHintArmed
                onUndo={vi.fn()}
                onErase={vi.fn()}
                onToggleNotes={vi.fn()}
                onLocalHint={vi.fn()}
                onDigit={vi.fn()}
            />,
        );
        expect(screen.getByRole('button', { name: 'Hint' })).toHaveAccessibleDescription('Tap again to fill the highlighted cell');
    });

    it('hides the shift toolbar without shift handlers and disables it with guidance until a cell is selected', () => {
        const { rerender } = renderControls();
        expect(screen.queryByRole('toolbar', { name: 'Shift row or column within box' })).not.toBeInTheDocument();

        rerender(
            <PlayerControls
                board={boardWithFirstCellEmpty()}
                notesMode={false}
                canUndo
                canShift={false}
                onUndo={vi.fn()}
                onErase={vi.fn()}
                onToggleNotes={vi.fn()}
                onLocalHint={vi.fn()}
                onShiftRow={vi.fn()}
                onShiftCol={vi.fn()}
                onDigit={vi.fn()}
            />,
        );

        const shiftBar = screen.getByRole('toolbar', { name: 'Shift row or column within box' });
        within(shiftBar).getAllByRole('button').forEach((button) => expect(button).toBeDisabled());
        expect(within(shiftBar).getByText('Select a cell to shift its row or column within its box')).toBeInTheDocument();
    });

    it('shifts the selected row or column in the direction of the pressed arrow', () => {
        const onShiftRow = vi.fn();
        const onShiftCol = vi.fn();
        renderControls({ canShift: true, onShiftRow, onShiftCol });

        const shiftBar = screen.getByRole('toolbar', { name: 'Shift row or column within box' });
        expect(within(shiftBar).queryByText('Select a cell to shift its row or column within its box')).not.toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Shift row up' }));
        expect(onShiftRow).toHaveBeenLastCalledWith(-1);
        fireEvent.click(screen.getByRole('button', { name: 'Shift row down' }));
        expect(onShiftRow).toHaveBeenLastCalledWith(1);
        fireEvent.click(screen.getByRole('button', { name: 'Shift column left' }));
        expect(onShiftCol).toHaveBeenLastCalledWith(-1);
        fireEvent.click(screen.getByRole('button', { name: 'Shift column right' }));
        expect(onShiftCol).toHaveBeenLastCalledWith(1);

        expect(onShiftRow).toHaveBeenCalledTimes(2);
        expect(onShiftCol).toHaveBeenCalledTimes(2);
    });

    it('moves focus between enabled cell tools with Arrow, Home and End keys and wraps at the ends', () => {
        renderControls({ canUndo: false });
        const erase = screen.getByRole('button', { name: 'Erase' });
        const notes = screen.getByRole('button', { name: 'Notes' });
        const hint = screen.getByRole('button', { name: 'Hint' });

        erase.focus();
        expect(fireEvent.keyDown(erase, { key: 'ArrowRight' })).toBe(false);
        expect(notes).toHaveFocus();

        fireEvent.keyDown(notes, { key: 'End' });
        expect(hint).toHaveFocus();

        fireEvent.keyDown(hint, { key: 'ArrowRight' });
        expect(erase).toHaveFocus();

        fireEvent.keyDown(erase, { key: 'ArrowLeft' });
        expect(hint).toHaveFocus();

        fireEvent.keyDown(hint, { key: 'Home' });
        expect(erase).toHaveFocus();
    });

    it('keeps toolbar arrow keys away from document shortcuts but lets other keys through', () => {
        renderControls();
        const onDocumentKeyDown = vi.fn();
        document.addEventListener('keydown', onDocumentKeyDown);

        try {
            const undo = screen.getByRole('button', { name: 'Undo' });
            undo.focus();

            fireEvent.keyDown(undo, { key: 'ArrowRight' });
            expect(onDocumentKeyDown).not.toHaveBeenCalled();

            expect(fireEvent.keyDown(screen.getByRole('button', { name: 'Erase' }), { key: 'n' })).toBe(true);
            expect(onDocumentKeyDown).toHaveBeenCalledTimes(1);
            expect(screen.getByRole('button', { name: 'Erase' })).toHaveFocus();
        } finally {
            document.removeEventListener('keydown', onDocumentKeyDown);
        }
    });

    it('leaves arrow keys alone when focus is not on a tool', () => {
        renderControls();
        const toolbar = screen.getByRole('toolbar', { name: 'Cell tools' });

        expect(fireEvent.keyDown(toolbar, { key: 'ArrowRight' })).toBe(true);
        within(toolbar).getAllByRole('button').forEach((button) => expect(button).not.toHaveFocus());
    });

    it('replaces the shift arrows with a way back to the current year in retro mode', () => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date(2031, 5, 15));
        const onExitRetro = vi.fn();
        renderControls({ isRetroMode: true, onExitRetro });

        const retroBar = screen.getByRole('toolbar', { name: '1981' });
        expect(within(retroBar).getAllByRole('button')).toHaveLength(1);
        expect(within(retroBar).queryByText('Select a cell to shift its row or column within its box')).not.toBeInTheDocument();

        const exit = within(retroBar).getByRole('button', { name: 'Back to 2031' });
        exit.focus();
        expect(fireEvent.keyDown(exit, { key: 'ArrowRight' })).toBe(true);
        expect(exit).toHaveFocus();

        fireEvent.click(exit);
        expect(onExitRetro).toHaveBeenCalledTimes(1);
    });

    it('prompts for the code instead of the select-a-cell hint during the konami button phase', () => {
        const onKonamiButton = vi.fn();
        renderControls({ konamiPhase: 'ab', canShift: false, onShiftRow: vi.fn(), onShiftCol: vi.fn(), onKonamiButton });

        const shiftBar = screen.getByRole('toolbar', { name: 'Shift row or column within box' });
        expect(within(shiftBar).getByText('Code')).toBeInTheDocument();
        expect(within(shiftBar).queryByText('Select a cell to shift its row or column within its box')).not.toBeInTheDocument();
        expect(within(shiftBar).getAllByRole('button').map((button) => button.textContent)).toEqual(['A', 'B', 'C', 'D']);

        fireEvent.click(within(shiftBar).getByRole('button', { name: 'C' }));
        expect(onKonamiButton).toHaveBeenCalledWith('C');
    });
});

describe('BottomNav', () => {
    it('marks the active tab as selected and the only tab stop', () => {
        render(<BottomNav activeTab="watch" onSelectTab={vi.fn()} />);

        const tabs = within(screen.getByRole('navigation', { name: 'Primary Navigation' })).getAllByRole('tab');
        expect(tabs.map((tab) => tab.getAttribute('aria-selected'))).toEqual(['false', 'true', 'false']);
        expect(tabs.map((tab) => tab.getAttribute('tabindex'))).toEqual(['-1', '0', '-1']);
        expect(screen.getByRole('tab', { name: 'Watch', selected: true })).toBeInTheDocument();
    });

    it('keeps the first tab reachable by keyboard when no tab is active', () => {
        render(<BottomNav activeTab={null} onSelectTab={vi.fn()} />);

        expect(screen.getByRole('tab', { name: 'Play' })).toHaveAttribute('tabindex', '0');
        expect(screen.getByRole('tab', { name: 'Watch' })).toHaveAttribute('tabindex', '-1');
        expect(screen.queryByRole('tab', { selected: true })).not.toBeInTheDocument();
    });

    it('selects the clicked tab', () => {
        const onSelectTab = vi.fn();
        render(<BottomNav activeTab="play" onSelectTab={onSelectTab} />);

        fireEvent.click(screen.getByRole('tab', { name: 'Settings' }));
        expect(onSelectTab).toHaveBeenCalledTimes(1);
        expect(onSelectTab).toHaveBeenCalledWith('settings');
    });

    it('wraps ArrowLeft from the first tab to the last and returns to the first with Home', () => {
        const onSelectTab = vi.fn();
        render(<BottomNav activeTab="play" onSelectTab={onSelectTab} />);
        const playTab = screen.getByRole('tab', { name: 'Play' });
        const settingsTab = screen.getByRole('tab', { name: 'Settings' });

        playTab.focus();
        expect(fireEvent.keyDown(playTab, { key: 'ArrowLeft' })).toBe(false);
        expect(onSelectTab).toHaveBeenLastCalledWith('settings');
        expect(settingsTab).toHaveFocus();

        fireEvent.keyDown(settingsTab, { key: 'ArrowRight' });
        expect(onSelectTab).toHaveBeenLastCalledWith('play');
        expect(playTab).toHaveFocus();

        settingsTab.focus();
        fireEvent.keyDown(settingsTab, { key: 'Home' });
        expect(onSelectTab).toHaveBeenLastCalledWith('play');
        expect(playTab).toHaveFocus();
        expect(onSelectTab).toHaveBeenCalledTimes(3);
    });

    it('does not switch tabs on keys that are not navigation keys', () => {
        const onSelectTab = vi.fn();
        render(<BottomNav activeTab="play" onSelectTab={onSelectTab} />);
        const playTab = screen.getByRole('tab', { name: 'Play' });

        playTab.focus();
        expect(fireEvent.keyDown(playTab, { key: 'ArrowDown' })).toBe(true);
        expect(onSelectTab).not.toHaveBeenCalled();
        expect(playTab).toHaveFocus();
    });

    it('shows the live indicator on the Watch tab only while a watch session is active', () => {
        const { rerender } = render(<BottomNav activeTab="play" onSelectTab={vi.fn()} />);
        expect(document.querySelector('.bottom-nav__dot')).toBeNull();

        rerender(<BottomNav activeTab="play" onSelectTab={vi.fn()} isWatchActive />);
        const dot = document.querySelector('.bottom-nav__dot');
        expect(screen.getByRole('tab', { name: 'Watch' })).toContainElement(dot);
        expect(dot).toHaveAttribute('aria-hidden', 'true');
    });

    it('switches to the compact layout while a label does not fit inside its padded tab', () => {
        const observers = installResizeObserver();
        const tabPadding = document.createElement('style');
        tabPadding.textContent = '.bottom-nav__item { padding-left: 8px; padding-right: 8px; }';
        document.head.appendChild(tabPadding);
        let labelWidth = 50;
        mockElementWidths((element) => (element.classList.contains('bottom-nav__label') ? labelWidth : 60));

        try {
            const { unmount } = render(<BottomNav activeTab="play" onSelectTab={vi.fn()} />);
            const tabList = screen.getByRole('tablist');

            expect(observers).toHaveLength(1);
            expect(observers[0].observed).toHaveLength(6);
            expect(tabList).toHaveClass('bottom-nav__list--compact');

            labelWidth = 44;
            act(() => observers[0].callback());
            expect(tabList).not.toHaveClass('bottom-nav__list--compact');

            unmount();
            expect(observers[0].disconnect).toHaveBeenCalledTimes(1);
        } finally {
            tabPadding.remove();
        }
    });
});

describe('SpectatorBackButton and spectator toolbar actions', () => {
    function renderSpectatorToolbar(props = {}) {
        const handlers = {
            onJoin: vi.fn(),
            onCancelJoin: vi.fn(),
            onExitSpectating: vi.fn(),
        };
        const view = render(
            <GameToolbar
                isSpectating
                showSpectatorStatus
                canJoinSpectated
                onlineGameId="room-1"
                pendingJoinRequest={null}
                onToggleInfo={vi.fn()}
                onToggleGuide={vi.fn()}
                isGameInfoOpen={false}
                isHelpOpen={false}
                messages={enMessages}
                {...handlers}
                {...props}
            />,
        );
        return { ...handlers, ...view };
    }

    it('announces the full label by default and leaves the watched game when pressed', () => {
        const onClick = vi.fn();
        render(<SpectatorBackButton label="Back to Lobby" shortLabel="Back" onClick={onClick} />);

        const button = screen.getByRole('button', { name: 'Back to Lobby' });
        expect(button).toHaveAttribute('title', 'Back to Lobby');
        fireEvent.click(button);
        expect(onClick).toHaveBeenCalledTimes(1);
    });

    it('announces the short label while the full label overflows and restores it when it fits again', () => {
        const observers = installResizeObserver();
        let availableWidth = 120;
        mockElementWidths((element) => (element.classList.contains('spectator-bar__back-labels') ? availableWidth : 90));
        const { unmount } = render(<SpectatorBackButton label="Back to Lobby" shortLabel="Back" onClick={vi.fn()} />);

        expect(observers).toHaveLength(1);
        expect(observers[0].observed).toHaveLength(2);

        availableWidth = 60;
        act(() => observers[0].callback());
        const compactButton = screen.getByRole('button', { name: 'Back' });
        expect(compactButton).toHaveAttribute('title', 'Back to Lobby');

        availableWidth = 90;
        act(() => observers[0].callback());
        expect(screen.getByRole('button', { name: 'Back to Lobby' })).toBe(compactButton);

        unmount();
        expect(observers[0].disconnect).toHaveBeenCalledTimes(1);
    });

    it('lets a spectator request to join or go back to the lobby', () => {
        const { onJoin, onExitSpectating } = renderSpectatorToolbar();

        expect(screen.getByText('Spectating Live Match')).toBeInTheDocument();
        const join = screen.getByRole('button', { name: 'Join Game' });
        expect(join).toBeEnabled();
        fireEvent.click(join);
        expect(onJoin).toHaveBeenCalledTimes(1);

        fireEvent.click(screen.getByRole('button', { name: 'Back to Lobby' }));
        expect(onExitSpectating).toHaveBeenCalledTimes(1);
    });

    it('swaps Join for a cancellable waiting state while the request for this game is pending', () => {
        const { onCancelJoin, onJoin } = renderSpectatorToolbar({ pendingJoinRequest: { gameId: 'room-1' } });

        expect(screen.queryByRole('button', { name: 'Join Game' })).not.toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Waiting... (Cancel)' }));
        expect(onCancelJoin).toHaveBeenCalledTimes(1);
        expect(onJoin).not.toHaveBeenCalled();
    });

    it('disables Join while a request for another game is pending and hides it when joining is not possible', () => {
        const { onJoin, rerender } = renderSpectatorToolbar({ pendingJoinRequest: { gameId: 'room-2' } });

        const join = screen.getByRole('button', { name: 'Join Game' });
        expect(join).toBeDisabled();
        fireEvent.click(join);
        expect(onJoin).not.toHaveBeenCalled();

        rerender(
            <GameToolbar
                isSpectating
                showSpectatorStatus
                canJoinSpectated={false}
                onlineGameId="room-1"
                pendingJoinRequest={null}
                onToggleInfo={vi.fn()}
                onToggleGuide={vi.fn()}
                isGameInfoOpen={false}
                isHelpOpen={false}
                onExitSpectating={vi.fn()}
                messages={enMessages}
            />,
        );
        expect(screen.queryByRole('button', { name: 'Join Game' })).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Back to Lobby' })).toBeInTheDocument();
    });
});

describe('DialogCard', () => {
    function DialogHarness({ open, onClose, panel = false, returnFocusRef }) {
        return (
            <>
                <button type="button" ref={returnFocusRef}>Open info</button>
                <button type="button">Elsewhere</button>
                {open && (
                    <DialogCard
                        id="info-dialog"
                        title="Game info"
                        closeLabel="Close"
                        onClose={onClose}
                        panel={panel}
                        returnFocusRef={returnFocusRef}
                    >
                        <input aria-label="Room name" />
                        <button type="button">Save</button>
                    </DialogCard>
                )}
            </>
        );
    }

    it('opens as a labelled modal with focus on Close and closes from the Close button or Escape', () => {
        const onClose = vi.fn();
        const { unmount } = render(<DialogHarness open onClose={onClose} />);

        const dialog = screen.getByRole('dialog', { name: 'Game info' });
        expect(dialog).toHaveAttribute('aria-modal', 'true');
        const close = within(dialog).getByRole('button', { name: 'Close' });
        expect(close).toHaveFocus();

        fireEvent.click(close);
        expect(onClose).toHaveBeenCalledTimes(1);

        expect(fireEvent.keyDown(document.activeElement, { key: 'Escape' })).toBe(false);
        expect(onClose).toHaveBeenCalledTimes(2);

        unmount();
        fireEvent.keyDown(document, { key: 'Escape' });
        expect(onClose).toHaveBeenCalledTimes(2);
    });

    it('closes when the backdrop is clicked but not when the dialog itself is clicked', () => {
        const onClose = vi.fn();
        render(<DialogHarness open onClose={onClose} />);

        fireEvent.click(screen.getByRole('heading', { name: 'Game info' }));
        fireEvent.click(screen.getByRole('textbox', { name: 'Room name' }));
        expect(onClose).not.toHaveBeenCalled();

        fireEvent.click(screen.getByRole('presentation'));
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('keeps Tab and Shift+Tab focus inside the modal', () => {
        render(<DialogHarness open onClose={vi.fn()} />);
        const dialog = within(screen.getByRole('dialog', { name: 'Game info' }));
        const close = dialog.getByRole('button', { name: 'Close' });
        const input = dialog.getByRole('textbox', { name: 'Room name' });
        const save = dialog.getByRole('button', { name: 'Save' });

        expect(fireEvent.keyDown(close, { key: 'Tab', shiftKey: true })).toBe(false);
        expect(save).toHaveFocus();

        expect(fireEvent.keyDown(save, { key: 'Tab' })).toBe(false);
        expect(close).toHaveFocus();

        input.focus();
        expect(fireEvent.keyDown(input, { key: 'Tab' })).toBe(true);
        expect(input).toHaveFocus();
    });

    it('pulls focus back into the modal when Tab is pressed from outside it', () => {
        render(<DialogHarness open onClose={vi.fn()} />);
        const dialog = within(screen.getByRole('dialog', { name: 'Game info' }));
        const outside = screen.getByRole('button', { name: 'Elsewhere' });

        outside.focus();
        expect(fireEvent.keyDown(outside, { key: 'Tab' })).toBe(false);
        expect(dialog.getByRole('button', { name: 'Close' })).toHaveFocus();

        outside.focus();
        expect(fireEvent.keyDown(outside, { key: 'Tab', shiftKey: true })).toBe(false);
        expect(dialog.getByRole('button', { name: 'Save' })).toHaveFocus();
    });

    it('renders as a non-modal panel without a backdrop or focus trap but still closes on Escape', () => {
        const onClose = vi.fn();
        render(<DialogHarness open panel onClose={onClose} />);

        const dialog = screen.getByRole('dialog', { name: 'Game info' });
        expect(dialog).not.toHaveAttribute('aria-modal');
        expect(screen.queryByRole('presentation')).not.toBeInTheDocument();

        const save = within(dialog).getByRole('button', { name: 'Save' });
        save.focus();
        expect(fireEvent.keyDown(save, { key: 'Tab' })).toBe(true);
        expect(save).toHaveFocus();

        fireEvent.keyDown(save, { key: 'Escape' });
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('returns focus to the element that was focused before the dialog opened', () => {
        const onClose = vi.fn();
        const { rerender } = render(<DialogHarness open={false} onClose={onClose} />);
        const previouslyFocused = screen.getByRole('button', { name: 'Elsewhere' });
        previouslyFocused.focus();

        rerender(<DialogHarness open onClose={onClose} />);
        expect(screen.getByRole('button', { name: 'Close' })).toHaveFocus();

        rerender(<DialogHarness open={false} onClose={onClose} />);
        expect(previouslyFocused).toHaveFocus();
    });

    it('returns focus to the designated opener when one is provided', () => {
        const onClose = vi.fn();
        const openerRef = React.createRef();
        const { rerender } = render(<DialogHarness open={false} onClose={onClose} returnFocusRef={openerRef} />);
        screen.getByRole('button', { name: 'Elsewhere' }).focus();

        rerender(<DialogHarness open onClose={onClose} returnFocusRef={openerRef} />);
        expect(screen.getByRole('button', { name: 'Close' })).toHaveFocus();

        rerender(<DialogHarness open={false} onClose={onClose} returnFocusRef={openerRef} />);
        expect(screen.getByRole('button', { name: 'Open info' })).toHaveFocus();
    });
});

describe('SessionNotices', () => {
    function renderNotices(props = {}) {
        const handlers = {
            onClearConfirmation: vi.fn(),
            onRespondJoinRequest: vi.fn(),
        };
        const view = render(
            <SessionNotices
                pendingConfirm={null}
                incomingJoinRequest={null}
                myRole="host"
                isSpectating={false}
                confirmCancelRef={React.createRef()}
                messages={enMessages}
                {...handlers}
                {...props}
            />,
        );
        return { ...handlers, ...view };
    }

    function createPendingConfirm(onConfirm) {
        return {
            title: 'Abort game?',
            message: 'Your progress will be lost.',
            cancelLabel: 'Keep playing',
            confirmLabel: 'Abort',
            onConfirm,
        };
    }

    it('renders nothing when there is no pending confirmation or join request', () => {
        renderNotices();
        expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    });

    it('dismisses the confirmation before running the confirmed action', () => {
        const calls = [];
        const onClearConfirmation = vi.fn(() => calls.push('clear'));
        const onConfirm = vi.fn(() => calls.push('action'));
        renderNotices({ pendingConfirm: createPendingConfirm(onConfirm), onClearConfirmation });

        const dialog = screen.getByRole('alertdialog', { name: 'Abort game?' });
        expect(within(dialog).getByText('Your progress will be lost.')).toBeInTheDocument();

        fireEvent.click(within(dialog).getByRole('button', { name: 'Abort' }));
        expect(calls).toEqual(['clear', 'action']);
    });

    it('only dismisses the confirmation on cancel and exposes the cancel button for focus management', () => {
        const onConfirm = vi.fn();
        const confirmCancelRef = React.createRef();
        const { onClearConfirmation } = renderNotices({
            pendingConfirm: createPendingConfirm(onConfirm),
            confirmCancelRef,
        });

        const cancel = screen.getByRole('button', { name: 'Keep playing' });
        expect(confirmCancelRef.current).toBe(cancel);

        fireEvent.click(cancel);
        expect(onClearConfirmation).toHaveBeenCalledTimes(1);
        expect(onConfirm).not.toHaveBeenCalled();
    });

    it('still dismisses a confirmation that has no follow-up action', () => {
        const { onClearConfirmation } = renderNotices({ pendingConfirm: createPendingConfirm(undefined) });

        fireEvent.click(screen.getByRole('button', { name: 'Abort' }));
        expect(onClearConfirmation).toHaveBeenCalledTimes(1);
    });

    it('lets the host allow or decline a named join request', () => {
        const { onRespondJoinRequest } = renderNotices({ incomingJoinRequest: { requesterName: 'Ada' } });

        const banner = screen.getByRole('alertdialog', { name: 'Player wants to join' });
        expect(within(banner).getByText('Ada would like to join this puzzle in Co-op mode.')).toBeInTheDocument();

        fireEvent.click(within(banner).getByRole('button', { name: 'Allow' }));
        expect(onRespondJoinRequest).toHaveBeenLastCalledWith(true);

        fireEvent.click(within(banner).getByRole('button', { name: 'Decline' }));
        expect(onRespondJoinRequest).toHaveBeenLastCalledWith(false);
        expect(onRespondJoinRequest).toHaveBeenCalledTimes(2);
    });

    it('describes an anonymous requester generically, falling back to English when the locale has no strings', () => {
        const { rerender } = renderNotices({ incomingJoinRequest: {} });
        expect(screen.getByText('Another player would like to join this puzzle in Co-op mode.')).toBeInTheDocument();

        rerender(
            <SessionNotices
                pendingConfirm={null}
                incomingJoinRequest={{}}
                myRole="host"
                isSpectating={false}
                onClearConfirmation={vi.fn()}
                onRespondJoinRequest={vi.fn()}
                messages={{}}
            />,
        );
        const banner = screen.getByRole('alertdialog', { name: 'Player wants to join' });
        expect(within(banner).getByText('Another player would like to join this puzzle in Co-op mode.')).toBeInTheDocument();
        expect(within(banner).getByRole('button', { name: 'Allow' })).toBeInTheDocument();
        expect(within(banner).getByRole('button', { name: 'Decline' })).toBeInTheDocument();
    });

    it.each([
        ['a guest', { myRole: 'guest', isSpectating: false }],
        ['a spectator', { myRole: 'spectator', isSpectating: true }],
        ['a host who is spectating', { myRole: 'host', isSpectating: true }],
    ])('does not show a join request to %s', (_label, session) => {
        renderNotices({ incomingJoinRequest: { requesterName: 'Ada' }, ...session });
        expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    });

    it('shows a pending confirmation and a join request side by side', () => {
        renderNotices({
            pendingConfirm: createPendingConfirm(vi.fn()),
            incomingJoinRequest: { requesterName: 'Ada' },
        });

        expect(screen.getAllByRole('alertdialog')).toHaveLength(2);
        expect(screen.getByRole('alertdialog', { name: 'Abort game?' })).toBeInTheDocument();
        expect(screen.getByRole('alertdialog', { name: 'Player wants to join' })).toBeInTheDocument();
    });
});

describe('WatcherInteractions', () => {
    function renderWatcher(props = {}) {
        const handlers = { onSendHint: vi.fn(), onSendReaction: vi.fn() };
        const view = render(
            <WatcherInteractions
                selectedIndex={0}
                board={boardWithFirstCellEmpty()}
                {...handlers}
                {...props}
            />,
        );
        return { ...handlers, ...view };
    }

    it('sends the suggested digit, a digit-less nudge, or a hint retraction', () => {
        const { onSendHint, onSendReaction } = renderWatcher();
        const pad = within(screen.getByRole('group', { name: 'Suggest a digit hint' }));

        fireEvent.click(pad.getByRole('button', { name: 'Suggest digit 5' }));
        fireEvent.click(pad.getByRole('button', { name: 'Nudge cell' }));
        fireEvent.click(pad.getByRole('button', { name: 'Clear hint' }));

        expect(onSendHint.mock.calls).toStrictEqual([[5], [null], [undefined]]);
        expect(onSendReaction).not.toHaveBeenCalled();
    });

    it.each([
        ['Send applause reaction', '👏'],
        ['Send fire reaction', '🔥'],
        ['Send lightbulb reaction', '💡'],
        ['Send surprised reaction', '😮'],
        ['Send laugh reaction', '😂'],
        ['Send celebration reaction', '🎉'],
    ])('"%s" sends the %s reaction', (label, emoji) => {
        const { onSendReaction, onSendHint } = renderWatcher();
        const emojiBar = within(screen.getByRole('group', { name: 'Send emoji reaction' }));

        fireEvent.click(emojiBar.getByRole('button', { name: label }));
        expect(onSendReaction).toHaveBeenCalledTimes(1);
        expect(onSendReaction).toHaveBeenCalledWith(emoji);
        expect(onSendHint).not.toHaveBeenCalled();
    });

    it('guides the spectator according to the selected cell', () => {
        const { rerender } = renderWatcher({ selectedIndex: null });
        const status = document.getElementById('watcher-hint-status');

        expect(status).toHaveTextContent('Tap an empty cell on the board, then suggest 1–9 or nudge players to inspect it:');
        expect(screen.getByRole('button', { name: 'Suggest digit 1' })).toBeEnabled();

        rerender(
            <WatcherInteractions
                selectedIndex={0}
                board={boardWithFirstCellEmpty()}
                onSendHint={vi.fn()}
                onSendReaction={vi.fn()}
            />,
        );
        expect(status).toHaveTextContent('Selected A1 — suggest a digit or nudge players to look here:');
        expect(screen.getByRole('button', { name: 'Suggest digit 1' })).toBeEnabled();

        rerender(
            <WatcherInteractions
                selectedIndex={10}
                board={boardWithFirstCellEmpty()}
                onSendHint={vi.fn()}
                onSendReaction={vi.fn()}
            />,
        );
        expect(status).toHaveTextContent('B2 already has a digit. Select an empty cell to suggest a hint.');
        within(screen.getByRole('group', { name: 'Suggest a digit hint' }))
            .getAllByRole('button', { name: /^Suggest digit/ })
            .forEach((button) => expect(button).toBeDisabled());
        expect(screen.getByRole('button', { name: 'Nudge cell' })).toBeEnabled();
        expect(screen.getByRole('button', { name: 'Clear hint' })).toBeEnabled();
    });

    it('does not send a digit hint for an occupied cell', () => {
        const { onSendHint } = renderWatcher({ selectedIndex: 10 });

        fireEvent.click(screen.getByRole('button', { name: 'Suggest digit 5' }));
        expect(onSendHint).not.toHaveBeenCalled();
    });
});

describe('StatusBanner', () => {
    const HOST = { id: 'host-1', role: 'host' };
    const GUEST = { id: 'guest-1', role: 'guest' };
    const SPECTATOR = { id: 'spec-1', role: 'spectator' };

    function renderBanner(props = {}) {
        return render(
            <StatusBanner
                connectionStatus="connected"
                mode="solo"
                isSpectating={false}
                myRole="host"
                currentMembers={[]}
                spectatedGameMode={null}
                gameState={createOpenGame()}
                onReconnect={vi.fn()}
                {...props}
            />,
        );
    }

    function renderCoopBanner(props = {}) {
        return renderBanner({ mode: 'online', myClientId: HOST.id, currentMembers: [HOST, GUEST], ...props });
    }

    it.each([
        ['connected', 'Live', false],
        ['connecting', 'Connecting...', false],
        ['unavailable', 'Offline', true],
        ['failed', 'Connection lost', true],
        ['disconnected', 'Disconnected', true],
    ])('labels a %s co-op connection as "%s" (reconnect offered: %s)', (connectionStatus, label, canRetry) => {
        const onReconnect = vi.fn();
        renderCoopBanner({ connectionStatus, onReconnect });

        expect(screen.getByText(label)).toBeInTheDocument();
        const reconnect = screen.queryByRole('button', { name: 'Reconnect' });
        if (canRetry) {
            fireEvent.click(reconnect);
            expect(onReconnect).toHaveBeenCalledTimes(1);
        } else {
            expect(reconnect).not.toBeInTheDocument();
        }
    });

    it('offers no Reconnect in solo play or when no reconnect handler exists', () => {
        const { rerender } = renderBanner({ connectionStatus: 'failed' });
        expect(screen.queryByText('Connection lost')).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Reconnect' })).not.toBeInTheDocument();

        rerender(
            <StatusBanner
                connectionStatus="failed"
                mode="online"
                isSpectating={false}
                myRole="host"
                myClientId={HOST.id}
                currentMembers={[HOST, GUEST]}
                spectatedGameMode={null}
                gameState={createOpenGame()}
            />,
        );
        expect(screen.getByText('Connection lost')).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Reconnect' })).not.toBeInTheDocument();
    });

    it('lets a spectator reconnect after losing the connection', () => {
        const onReconnect = vi.fn();
        renderBanner({
            connectionStatus: 'disconnected',
            mode: 'watch',
            isSpectating: true,
            myRole: 'spectator',
            currentMembers: [HOST, SPECTATOR],
            spectatedGameMode: 'solo',
            onReconnect,
        });

        expect(screen.getByText('Disconnected')).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Reconnect' }));
        expect(onReconnect).toHaveBeenCalledTimes(1);
    });

    it('announces a solved puzzle briefly in solo play and in full for co-op players and spectators', () => {
        const solvedGame = createSudokuGame({ difficulty: 'hard', puzzle: SAMPLE_SOLUTION, solution: SAMPLE_SOLUTION });
        expect(solvedGame.status).toBe('solved');

        const { rerender } = renderBanner({ gameState: solvedGame });
        expect(screen.getByRole('status')).toHaveTextContent(/^Solved • 3×3 Hard$/);
        expect(screen.getByText('Filled cells · 81/81')).toBeInTheDocument();

        rerender(
            <StatusBanner
                connectionStatus="connected"
                mode="online"
                isSpectating={false}
                myRole="host"
                myClientId={HOST.id}
                currentMembers={[HOST, GUEST]}
                spectatedGameMode={null}
                gameState={solvedGame}
                onReconnect={vi.fn()}
            />,
        );
        expect(screen.getByRole('status')).toHaveTextContent(/^Puzzle solved • 3×3 Hard$/);

        rerender(
            <StatusBanner
                connectionStatus="connected"
                mode="watch"
                isSpectating
                myRole="spectator"
                currentMembers={[HOST, SPECTATOR]}
                spectatedGameMode="solo"
                gameState={solvedGame}
                onReconnect={vi.fn()}
            />,
        );
        expect(screen.getByRole('status')).toHaveTextContent(/^Puzzle solved • 3×3 Hard$/);
    });

    it('stops offering Continue Solo once the puzzle is solved or when there is no handler', () => {
        const solvedGame = createSudokuGame({ difficulty: 'easy', puzzle: SAMPLE_SOLUTION, solution: SAMPLE_SOLUTION });
        const alone = { mode: 'online', myRole: 'guest', myClientId: GUEST.id, currentMembers: [GUEST] };

        const { unmount } = renderBanner({ ...alone, gameState: solvedGame, onContinueSolo: vi.fn() });
        expect(screen.getByText('Partner disconnected')).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Continue Solo' })).not.toBeInTheDocument();
        unmount();

        renderBanner(alone);
        expect(screen.getByText('Partner disconnected')).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Continue Solo' })).not.toBeInTheDocument();
    });

    it('reports the number of conflicting cells ahead of the game mode', () => {
        const conflicted = setCellValue(createOpenGame(), 0, 3);
        expect(conflicted.conflicts).toEqual([0, 1, 72]);

        renderCoopBanner({ gameState: conflicted });

        const status = screen.getByRole('status');
        expect(status).toHaveTextContent(/^3 conflicting cells$/);
        expect(status).toHaveClass('status-badge--alert');
    });

    it.each([
        ['a solo host', [HOST], 'solo', 'Solo Player: Online'],
        ['a solo host who left', [], 'solo', 'Solo Player: Offline'],
        ['a host advertising solo mode despite a stale co-op hint', [{ ...HOST, game_mode: 'solo' }], 'online', 'Solo Player: Online'],
        ['a host with one partner', [HOST, GUEST], 'solo', 'Host: Online | Partner: Online'],
        ['a co-op host whose partner left', [HOST], 'online', 'Host: Online | Partner: Offline'],
        ['a partner whose host left', [GUEST], 'online', 'Host: Offline | Partner: Online'],
    ])('tells a spectator who is present when watching %s', (_label, players, spectatedGameMode, expected) => {
        renderBanner({
            mode: 'watch',
            isSpectating: true,
            myRole: 'spectator',
            myClientId: SPECTATOR.id,
            currentMembers: [...players, SPECTATOR, { id: 'spec-2', role: 'spectator' }],
            spectatedGameMode,
        });

        expect(screen.getByRole('status')).toHaveTextContent(/^Watching Live • 3×3 Easy$/);
        expect(screen.getByText(expected)).toBeInTheDocument();
        expect(screen.getByText('2 Watching')).toBeInTheDocument();
        expect(screen.queryByText('You')).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Continue Solo' })).not.toBeInTheDocument();
    });

    it.each([
        [0, null],
        [1, '1 Spectator'],
        [3, '3 Spectators'],
    ])('tells a solo player about %i spectator(s)', (count, expected) => {
        const spectators = Array.from({ length: count }, (_, i) => ({ id: `spec-${i}`, role: 'spectator' }));
        renderBanner({ currentMembers: [HOST, ...spectators] });

        expect(screen.getByRole('status')).toHaveTextContent(/^3×3 Easy • Solo$/);
        expect(screen.queryByText(/Spectators?$/)?.textContent ?? null).toBe(expected);
        expect(screen.queryByText('Live')).not.toBeInTheDocument();
    });

    it('names the partner and the local player when display names are known', () => {
        renderBanner({
            mode: 'online',
            myClientId: HOST.id,
            currentMembers: [
                { ...HOST, displayName: 'Bob' },
                { ...GUEST, displayName: 'Ada' },
            ],
        });

        expect(screen.getByRole('status')).toHaveTextContent(/^Co-op • 3×3 Easy$/);
        expect(screen.getByText('Ada (Partner online)')).toBeInTheDocument();
        const legend = within(screen.getByLabelText('Cell ownership colors'));
        expect(legend.getByText('You (Bob)')).toBeInTheDocument();
        expect(legend.getByText('Ada')).toBeInTheDocument();
    });

    it('identifies the partner by role when no client id is known', () => {
        renderBanner({
            myRole: 'guest',
            currentMembers: [
                { ...HOST, displayName: 'Bob' },
                { ...GUEST, displayName: 'Ada' },
            ],
        });

        expect(screen.getByText('Bob (Partner online)')).toBeInTheDocument();
        expect(screen.getByText('You (Ada)')).toBeInTheDocument();
    });

    it('prefers the live timer over the stored game time and falls back to it otherwise', () => {
        const gameState = { ...createOpenGame('expert'), elapsedSeconds: 3725 };
        const { rerender } = renderBanner({ gameState, elapsedSeconds: 125 });

        expect(screen.getByRole('status')).toHaveTextContent(/^3×3 Expert • Solo$/);
        expect(screen.getByText('Filled cells · 80/81')).toBeInTheDocument();
        expect(screen.getByText('Elapsed time · 02:05')).toBeInTheDocument();

        rerender(
            <StatusBanner
                connectionStatus="connected"
                mode="solo"
                isSpectating={false}
                myRole="host"
                currentMembers={[]}
                spectatedGameMode={null}
                gameState={gameState}
                onReconnect={vi.fn()}
            />,
        );
        expect(screen.getByText('Elapsed time · 1:02:05')).toBeInTheDocument();
    });
});

describe('TicTacToeView', () => {
    const PLAYERS = { X: 'a', O: 'b' };

    function cell(row, col, mark = null) {
        const base = `Row ${row}, column ${col}`;
        return screen.getByRole('button', { name: mark ? `${base}: ${mark}` : base });
    }

    it('announces a draw and locks the board', () => {
        const game = {
            players: PLAYERS,
            turn: 'X',
            phase: 'playing',
            draw: true,
            board: ['X', 'O', 'X', 'X', 'O', 'O', 'O', 'X', 'X'],
        };
        render(<TicTacToeView game={game} playerId="a" onMove={vi.fn()} />);

        expect(screen.getByRole('status')).toHaveTextContent('Draw!');
        const cells = within(screen.getByRole('group', { name: 'Tic Tac Toe board' })).getAllByRole('button');
        expect(cells).toHaveLength(9);
        cells.forEach((button) => expect(button).toBeDisabled());
    });

    it('announces the winner, highlights the winning line and stops further moves', () => {
        const onMove = vi.fn();
        const game = {
            players: PLAYERS,
            turn: 'O',
            phase: 'playing',
            winner: 'X',
            board: ['X', 'O', null, 'O', 'X', null, null, null, 'X'],
        };
        render(<TicTacToeView game={game} playerId="b" onMove={onMove} messages={enMessages} />);

        expect(screen.getByRole('status')).toHaveTextContent('Player X wins!');
        const cells = within(screen.getByRole('group', { name: 'Tic Tac Toe board' })).getAllByRole('button');
        const highlighted = cells
            .map((button, index) => (button.classList.contains('tic-tac-toe__cell--winner') ? index : null))
            .filter((index) => index !== null);
        expect(highlighted).toEqual([0, 4, 8]);

        const emptyCell = cell(1, 3);
        expect(emptyCell).toBeDisabled();
        fireEvent.click(emptyCell);
        expect(onMove).not.toHaveBeenCalled();
    });

    it('labels occupied cells with their mark and only lets the player take free cells', () => {
        const onMove = vi.fn();
        const game = {
            players: PLAYERS,
            turn: 'O',
            phase: 'playing',
            board: ['X', null, null, null, 'O', null, null, null, null],
        };
        render(<TicTacToeView game={game} playerId="b" onMove={onMove} />);

        expect(screen.getByRole('status')).toHaveTextContent("You are O. It's your turn.");
        expect(cell(1, 1, 'X')).toBeDisabled();
        expect(cell(2, 2, 'O')).toBeDisabled();

        fireEvent.click(cell(3, 3));
        expect(onMove).toHaveBeenCalledTimes(1);
        expect(onMove).toHaveBeenCalledWith(8);
    });

    it('moves focus between free cells with the arrow keys, skipping occupied ones', () => {
        const game = {
            players: PLAYERS,
            turn: 'X',
            phase: 'playing',
            board: [null, 'O', null, null, null, null, 'X', null, null],
        };
        render(<TicTacToeView game={game} playerId="a" onMove={vi.fn()} />);

        const topLeft = cell(1, 1);
        topLeft.focus();

        expect(fireEvent.keyDown(topLeft, { key: 'ArrowRight' })).toBe(false);
        expect(cell(1, 3)).toHaveFocus();

        fireEvent.keyDown(cell(1, 3), { key: 'ArrowLeft' });
        expect(topLeft).toHaveFocus();

        fireEvent.keyDown(topLeft, { key: 'ArrowDown' });
        expect(cell(2, 1)).toHaveFocus();

        fireEvent.keyDown(cell(2, 1), { key: 'ArrowUp' });
        expect(topLeft).toHaveFocus();
    });

    it('keeps focus in place at the board edge, behind an occupied cell, and for other keys', () => {
        const game = {
            players: PLAYERS,
            turn: 'X',
            phase: 'playing',
            board: [null, 'O', null, null, null, null, 'X', null, null],
        };
        render(<TicTacToeView game={game} playerId="a" onMove={vi.fn()} />);

        const topLeft = cell(1, 1);
        topLeft.focus();
        expect(fireEvent.keyDown(topLeft, { key: 'ArrowUp' })).toBe(false);
        expect(topLeft).toHaveFocus();

        const middleLeft = cell(2, 1);
        middleLeft.focus();
        fireEvent.keyDown(middleLeft, { key: 'ArrowDown' });
        expect(middleLeft).toHaveFocus();

        expect(fireEvent.keyDown(middleLeft, { key: 'Enter' })).toBe(true);
        expect(middleLeft).toHaveFocus();
    });

    it('moves the live announcement to the return message when heading back to Sudoku', () => {
        const game = {
            players: PLAYERS,
            turn: 'X',
            phase: 'return',
            board: Array(9).fill(null),
        };
        render(<TicTacToeView game={game} playerId="a" onMove={vi.fn()} />);

        const liveRegions = screen.getAllByRole('status');
        expect(liveRegions).toHaveLength(1);
        expect(liveRegions[0]).toHaveTextContent('Well, that settled nothing. Back to Sudoku!');
        expect(cell(1, 1)).toBeDisabled();
    });
});
