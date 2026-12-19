import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { PlayerNameBadge } from '../src/components/PlayerNameBadge.jsx';
import {
    STAMP_BY_ID,
    createDefaultStampsState,
    evaluateStampEvent,
} from '../src/domain/stamps.js';

describe('PlayerNameBadge & name_tag stamp', () => {
    it('displays current player name and supports inline edit, validation, randomize, and Escape cancel', () => {
        const onChangePlayerName = vi.fn(() => true);
        const onRandomizePlayerName = vi.fn(() => 'BrightOwl');

        render(
            <PlayerNameBadge
                playerName="SwiftFox"
                onChangePlayerName={onChangePlayerName}
                onRandomizePlayerName={onRandomizePlayerName}
            />,
        );

        const trigger = screen.getByTestId('player-name-badge');
        expect(trigger).toHaveTextContent('Playing as');
        expect(trigger).toHaveTextContent('SwiftFox');

        fireEvent.click(trigger);
        const input = screen.getByTestId('player-name-quick-input');
        expect(input).toHaveValue('SwiftFox');

        // Invalid characters show alert and do not save
        fireEvent.change(input, { target: { value: 'Bad Name!' } });
        expect(screen.getByRole('alert')).toBeInTheDocument();
        fireEvent.submit(input.closest('form'));
        expect(onChangePlayerName).not.toHaveBeenCalled();

        // Escape cancels edit without saving
        fireEvent.keyDown(input, { key: 'Escape' });
        expect(screen.queryByTestId('player-name-quick-input')).not.toBeInTheDocument();

        // Re-open and save valid custom name
        fireEvent.click(screen.getByTestId('player-name-badge'));
        const input2 = screen.getByTestId('player-name-quick-input');
        fireEvent.change(input2, { target: { value: 'PuzzlePro' } });
        fireEvent.submit(input2.closest('form'));
        expect(onChangePlayerName).toHaveBeenCalledWith('PuzzlePro');
        expect(screen.queryByTestId('player-name-quick-input')).not.toBeInTheDocument();

        // Re-open and randomize
        fireEvent.click(screen.getByTestId('player-name-badge'));
        fireEvent.click(screen.getByTestId('player-name-quick-randomize'));
        expect(onRandomizePlayerName).toHaveBeenCalledTimes(1);
    });

    it('registers and unlocks the name_tag milestone stamp', () => {
        expect(STAMP_BY_ID.name_tag).toBeDefined();
        expect(STAMP_BY_ID.name_tag.category).toBe('milestones');
        expect(STAMP_BY_ID.name_tag.visibility).toBe('visible');

        const { nextState, newlyUnlocked } = evaluateStampEvent(
            createDefaultStampsState(),
            'name_tag',
            '2026-12-18T12:00:00.000Z',
        );
        expect(newlyUnlocked).toContain('name_tag');
        expect(nextState.unlocked.name_tag).toBeDefined();
    });
});
