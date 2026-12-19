import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { GamePlayView } from '../src/components/GamePlayView.jsx';
import { getNextJoinPolicy, loadJoinsAllowed, saveJoinsAllowed } from '../src/services/join-settings.js';
import enMessages from '../src/locales/en.json';

describe('GamePlayView host join status indicator & join-settings defaults', () => {
    it('defaults loadJoinsAllowed to true for new users while preserving explicit false', () => {
        const mem = new Map();
        const storage = {
            getItem: (k) => (mem.has(k) ? mem.get(k) : null),
            setItem: (k, v) => mem.set(k, String(v)),
        };

        expect(loadJoinsAllowed(storage)).toBe(true);
        saveJoinsAllowed(false, storage);
        expect(loadJoinsAllowed(storage)).toBe(false);
        expect(getNextJoinPolicy('confirm')).toBe('auto');
        expect(getNextJoinPolicy('auto')).toBe('disabled');
        expect(getNextJoinPolicy('disabled')).toBe('confirm');
    });

    it('renders Joins status indicator for hosts and cycles policy on click', () => {
        const onCycleJoinPolicy = vi.fn();
        const baseGameState = {
            board: Array(81).fill(0),
            givens: Array(81).fill(false),
            notes: Array.from({ length: 81 }, () => []),
            filledCount: 30,
            difficulty: 'medium',
            variant: '3x3',
            status: 'playing',
            conflicts: [],
            elapsedSeconds: 42,
        };
        const baseProps = {
            mainAriaLabel: 'Sudoku Game',
            topBar: <div data-testid="mock-topbar" />,
            connectionStatus: 'connected',
            mode: 'solo',
            isSpectating: false,
            myRole: 'host',
            myClientId: 'host-1',
            currentMembers: [],
            spectatedGameMode: null,
            gameState: baseGameState,
            onReconnect: vi.fn(),
            selectedIndex: null,
            activeDigit: null,
            hintsByCell: new Map(),
            floatingReactions: [],
            cellRefs: { current: [] },
            onCellSelect: vi.fn(),
            onArtworkTap: vi.fn(),
            onGhostTap: vi.fn(),
            playerCursorIndex: null,
            partnerCursorIndices: new Map(),
            unitCelebration: null,
            hintHighlight: null,
            dismissNightGhost: vi.fn(),
            boardBackground: null,
            actionFeedback: null,
            isCoopSession: false,
            restartLabel: 'New',
            restartDisabled: false,
            onPlayAgain: vi.fn(),
            activeBoardVariant: '3x3',
            onSelectHint: vi.fn(),
            onApplyHint: vi.fn(),
            bottomControls: <div data-testid="mock-controls" />,
            onCloseGameInfo: vi.fn(),
            gameInfoOpenerRef: { current: null },
            messages: enMessages,
        };

        const { rerender } = render(
            <GamePlayView
                {...baseProps}
                joinPolicy="confirm"
                onCycleJoinPolicy={onCycleJoinPolicy}
            />,
        );

        const joinBtn = screen.getByTestId('board-join-policy-btn');
        expect(joinBtn).toHaveTextContent('Joins: Allow');
        fireEvent.click(joinBtn);
        expect(onCycleJoinPolicy).toHaveBeenCalledTimes(1);

        rerender(
            <GamePlayView
                {...baseProps}
                joinPolicy="auto"
                onCycleJoinPolicy={onCycleJoinPolicy}
            />,
        );
        expect(screen.getByTestId('board-join-policy-btn')).toHaveTextContent('Joins: Auto');

        rerender(
            <GamePlayView
                {...baseProps}
                joinPolicy="disabled"
                onCycleJoinPolicy={onCycleJoinPolicy}
            />,
        );
        expect(screen.getByTestId('board-join-policy-btn')).toHaveTextContent('Joins: Off');

        // Hidden for spectators
        rerender(
            <GamePlayView
                {...baseProps}
                mode="watch"
                isSpectating
                myRole="spectator"
                spectatedGameMode="solo"
                joinPolicy="confirm"
                onCycleJoinPolicy={onCycleJoinPolicy}
            />,
        );
        expect(screen.queryByTestId('board-join-policy-btn')).not.toBeInTheDocument();
    });
});
