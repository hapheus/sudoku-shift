import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import deMessages from '../src/locales/de.json';
import { EndedGameView } from '../src/components/EndedGameView.jsx';

describe('EndedGameView component', () => {
    it('renders accessible loading state while verifying an incoming game link', () => {
        render(
            <EndedGameView
                status="verifying"
                onBrowseLiveGames={vi.fn()}
                onStartNewPuzzle={vi.fn()}
            />,
        );

        const loader = screen.getByTestId('game-link-verifying');
        expect(loader).toHaveAttribute('role', 'status');
        expect(loader).toHaveAttribute('aria-live', 'polite');
        expect(screen.getByText('Checking live game…')).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Browse Live Games' })).not.toBeInTheDocument();
    });

    it('lets users cancel a pending game-link verification', () => {
        const onCancelVerification = vi.fn();
        render(
            <EndedGameView
                status="verifying"
                onBrowseLiveGames={vi.fn()}
                onStartNewPuzzle={vi.fn()}
                onCancelVerification={onCancelVerification}
            />,
        );

        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
        expect(onCancelVerification).toHaveBeenCalledTimes(1);
    });

    it('renders ended game state with Browse Live Games and Start a New Puzzle actions', () => {
        const onBrowseLiveGames = vi.fn();
        const onStartNewPuzzle = vi.fn();

        render(
            <EndedGameView
                status="ended"
                onBrowseLiveGames={onBrowseLiveGames}
                onStartNewPuzzle={onStartNewPuzzle}
            />,
        );

        expect(screen.getByTestId('ended-game-view')).toBeInTheDocument();
        expect(screen.getByRole('heading', { name: 'This game has ended' })).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Browse Live Games' }));
        expect(onBrowseLiveGames).toHaveBeenCalledTimes(1);

        fireEvent.click(screen.getByRole('button', { name: 'Start a New Puzzle' }));
        expect(onStartNewPuzzle).toHaveBeenCalledTimes(1);
    });

    it('supports German localization', () => {
        render(
            <EndedGameView
                status="ended"
                onBrowseLiveGames={vi.fn()}
                onStartNewPuzzle={vi.fn()}
                messages={deMessages}
            />,
        );

        expect(screen.getByRole('heading', { name: 'Dieses Spiel ist beendet' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Live-Spiele durchsuchen' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Neues Rätsel starten' })).toBeInTheDocument();
    });
});
