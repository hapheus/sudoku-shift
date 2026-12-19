import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { JoinLinkWelcomeDialog } from '../src/components/JoinLinkWelcomeDialog.jsx';
import { APP_STORE_URL, getPlayStoreUrl } from '../src/utils/app-routing.js';
import enMessages from '../src/locales/en.json';
import deMessages from '../src/locales/de.json';

describe('JoinLinkWelcomeDialog', () => {
    it('renders nothing when closed', () => {
        render(
            <JoinLinkWelcomeDialog
                isOpen={false}
                playerName="SwiftFox"
                onChangePlayerName={vi.fn()}
                onClose={vi.fn()}
                messages={enMessages}
            />,
        );
        expect(screen.queryByTestId('join-welcome-dialog')).not.toBeInTheDocument();
    });

    it('lets web join-link visitors set their player name, randomize, and shows iOS & Android store links', () => {
        const onChangePlayerName = vi.fn();
        const onRandomizePlayerName = vi.fn(() => 'BrightOwl');
        const onClose = vi.fn();
        const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);

        try {
            render(
                <JoinLinkWelcomeDialog
                    isOpen
                    playerName="SwiftFox"
                    onChangePlayerName={onChangePlayerName}
                    onRandomizePlayerName={onRandomizePlayerName}
                    onClose={onClose}
                    messages={enMessages}
                />,
            );

            expect(screen.getByTestId('join-welcome-dialog')).toBeInTheDocument();
            const input = screen.getByTestId('join-welcome-name-input');
            expect(input).toHaveValue('SwiftFox');

            // Store links point to App Store and Play Store and open in a new tab
            const appStoreLink = screen.getByTestId('join-welcome-app-store-link');
            const playStoreLink = screen.getByTestId('join-welcome-play-store-link');
            expect(appStoreLink).toHaveAttribute('href', APP_STORE_URL);
            expect(playStoreLink).toHaveAttribute('href', getPlayStoreUrl());

            fireEvent.click(appStoreLink);
            expect(openSpy).toHaveBeenCalledWith(APP_STORE_URL, '_blank', 'noopener,noreferrer');
            fireEvent.click(playStoreLink);
            expect(openSpy).toHaveBeenCalledWith(getPlayStoreUrl(), '_blank', 'noopener,noreferrer');

            // Invalid name disables submit and shows error alert
            fireEvent.change(input, { target: { value: 'Bad Name!' } });
            expect(screen.getByRole('alert')).toBeInTheDocument();
            expect(screen.getByTestId('join-welcome-continue-btn')).toBeDisabled();

            // Randomize updates input value
            fireEvent.click(screen.getByTestId('join-welcome-randomize-btn'));
            expect(onRandomizePlayerName).toHaveBeenCalledTimes(1);
            expect(input).toHaveValue('BrightOwl');

            // Custom valid name saves and closes dialog on submit
            fireEvent.change(input, { target: { value: 'WebFriend' } });
            fireEvent.click(screen.getByTestId('join-welcome-continue-btn'));
            expect(onChangePlayerName).toHaveBeenCalledWith('WebFriend');
            expect(onClose).toHaveBeenCalledTimes(1);
        } finally {
            openSpy.mockRestore();
        }
    });

    it('closes on Escape and supports German localization', () => {
        const onClose = vi.fn();
        render(
            <JoinLinkWelcomeDialog
                isOpen
                playerName="SwiftFox"
                onChangePlayerName={vi.fn()}
                onClose={onClose}
                messages={deMessages}
            />,
        );

        expect(screen.getByRole('heading', { name: 'Du wurdest zum Spielen eingeladen!' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Weiter zum Spiel' })).toBeInTheDocument();

        fireEvent.keyDown(document, { key: 'Escape' });
        expect(onClose).toHaveBeenCalledTimes(1);
    });
});
