import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { StatusBanner } from '../src/components/StatusBanner.jsx';
import { getNextJoinPolicy, loadJoinsAllowed, saveJoinsAllowed } from '../src/services/join-settings.js';

describe('StatusBanner join status indicator & join-settings defaults', () => {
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
            filledCount: 30,
            difficulty: 'medium',
            variant: '3x3',
            status: 'playing',
            conflicts: [],
            elapsedSeconds: 42,
        };

        const { rerender } = render(
            <StatusBanner
                connectionStatus="connected"
                mode="solo"
                isSpectating={false}
                myRole="host"
                currentMembers={[]}
                spectatedGameMode={null}
                gameState={baseGameState}
                joinPolicy="confirm"
                onCycleJoinPolicy={onCycleJoinPolicy}
            />,
        );

        const joinBtn = screen.getByTestId('board-join-policy-btn');
        expect(joinBtn).toHaveTextContent('Joins: Allow');
        fireEvent.click(joinBtn);
        expect(onCycleJoinPolicy).toHaveBeenCalledTimes(1);

        rerender(
            <StatusBanner
                connectionStatus="connected"
                mode="solo"
                isSpectating={false}
                myRole="host"
                currentMembers={[]}
                spectatedGameMode={null}
                gameState={baseGameState}
                joinPolicy="auto"
                onCycleJoinPolicy={onCycleJoinPolicy}
            />,
        );
        expect(screen.getByTestId('board-join-policy-btn')).toHaveTextContent('Joins: Auto');

        rerender(
            <StatusBanner
                connectionStatus="connected"
                mode="solo"
                isSpectating={false}
                myRole="host"
                currentMembers={[]}
                spectatedGameMode={null}
                gameState={baseGameState}
                joinPolicy="disabled"
                onCycleJoinPolicy={onCycleJoinPolicy}
            />,
        );
        expect(screen.getByTestId('board-join-policy-btn')).toHaveTextContent('Joins: Off');

        // Hidden for spectators
        rerender(
            <StatusBanner
                connectionStatus="connected"
                mode="watch"
                isSpectating
                myRole="spectator"
                currentMembers={[]}
                spectatedGameMode="solo"
                gameState={baseGameState}
                joinPolicy="confirm"
                onCycleJoinPolicy={onCycleJoinPolicy}
            />,
        );
        expect(screen.queryByTestId('board-join-policy-btn')).not.toBeInTheDocument();
    });
});
