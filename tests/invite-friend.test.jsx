import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { buildInviteUrl, buildInviteSharePayload } from '../src/services/invite-share.js';
import { InviteDialog } from '../src/components/InviteDialog.jsx';
import { GameToolbar } from '../src/components/GameToolbar.jsx';
import {
    STAMP_BY_ID,
    createDefaultStampsState,
    evaluateStampEvent,
} from '../src/domain/stamps.js';
import enMessages from '../src/locales/en.json';

describe('Play with a friend invite flow & open_invitation stamp', () => {
    it('builds canonical invite URLs and localized share payloads', () => {
        expect(buildInviteUrl('abc-123', { origin: 'https://sudoku.fraha.dev' }))
            .toBe('https://sudoku.fraha.dev/games/abc-123');
        expect(buildInviteUrl('room_42', { origin: 'https://sudoku.fraha.dev/' }))
            .toBe('https://sudoku.fraha.dev/games/room_42');
        expect(buildInviteUrl('local-room-1', { origin: 'http://localhost:5173' }))
            .toBe('https://sudoku.fraha.dev/games/local-room-1');
        expect(buildInviteUrl('local-room-2', { origin: 'http://127.0.0.1:8000' }))
            .toBe('https://sudoku.fraha.dev/games/local-room-2');
        expect(buildInviteUrl('default-room'))
            .toBe('https://sudoku.fraha.dev/games/default-room');

        const payload = buildInviteSharePayload('abc-123', {
            playerName: 'SwiftFox',
            origin: 'https://sudoku.fraha.dev',
            messages: enMessages,
        });
        expect(payload.url).toBe('https://sudoku.fraha.dev/games/abc-123');
        expect(payload.text).toContain('SwiftFox');
    });

    it('renders InviteDialog with URL, host name, temporary joins notice, and copy feedback', async () => {
        const writeText = vi.fn(() => Promise.resolve());
        Object.defineProperty(navigator, 'clipboard', {
            configurable: true,
            value: { writeText },
        });
        const onClose = vi.fn();

        render(
            <InviteDialog
                isOpen
                inviteUrl="https://sudoku.fraha.dev/games/room-77"
                playerName="SwiftFox"
                joinsTemporarilyEnabled
                onClose={onClose}
                messages={enMessages}
            />,
        );

        expect(screen.getByTestId('invite-dialog')).toBeInTheDocument();
        expect(screen.getByText('https://sudoku.fraha.dev/games/room-77')).toBeInTheDocument();
        expect(screen.getByText(/SwiftFox/)).toBeInTheDocument();
        expect(screen.getByTestId('invite-temp-joins-notice')).toBeInTheDocument();

        fireEvent.click(screen.getByTestId('invite-copy-btn'));
        await waitFor(() => {
            expect(writeText).toHaveBeenCalledWith('https://sudoku.fraha.dev/games/room-77');
            expect(screen.getByTestId('invite-copy-status')).toHaveTextContent('Invite link copied!');
        });

        fireEvent.keyDown(document, { key: 'Escape' });
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('reports clipboard failures and restores focus to the invite opener on close', async () => {
        const opener = document.createElement('button');
        document.body.appendChild(opener);
        opener.focus();
        const writeText = vi.fn(() => Promise.reject(new Error('denied')));
        Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
        const onClose = vi.fn();

        try {
            const { rerender } = render(
                <InviteDialog
                    isOpen
                    inviteUrl="https://sudoku.fraha.dev/games/room-88"
                    onClose={onClose}
                    returnFocusRef={{ current: opener }}
                    messages={enMessages}
                />,
            );

            fireEvent.click(screen.getByTestId('invite-url-box'));
            await waitFor(() => {
                expect(screen.getByTestId('invite-copy-status')).toHaveTextContent(
                    "Couldn't copy the link. Please copy it manually.",
                );
                expect(screen.getByRole('alert')).toBeInTheDocument();
            });

            fireEvent.click(screen.getByRole('button', { name: 'Close' }));
            expect(onClose).toHaveBeenCalledTimes(1);

            rerender(
                <InviteDialog
                    isOpen={false}
                    inviteUrl="https://sudoku.fraha.dev/games/room-88"
                    onClose={onClose}
                    returnFocusRef={{ current: opener }}
                    messages={enMessages}
                />,
            );
            expect(opener).toHaveFocus();
        } finally {
            opener.remove();
        }
    });

    it('shows Play with a friend button in GameToolbar only when hosting without a partner', () => {
        const onInviteFriend = vi.fn();
        const baseProps = {
            isSpectating: false,
            showSpectatorStatus: true,
            canBackToSetup: true,
            canJoinSpectated: false,
            onlineGameId: 'room-1',
            pendingJoinRequest: null,
            showPuzzleActions: true,
            restartLabel: 'New',
            restartDisabled: false,
            isWaitingForRematch: false,
            onBackToSetup: vi.fn(),
            onJoin: vi.fn(),
            onCancelJoin: vi.fn(),
            onExitSpectating: vi.fn(),
            onNewPuzzle: vi.fn(),
            onAbort: vi.fn(),
            onCancelRematch: vi.fn(),
            isGameInfoOpen: false,
            gameInfoOpenerRef: { current: null },
            onToggleInfo: vi.fn(),
            isHelpOpen: false,
            onToggleGuide: vi.fn(),
            messages: enMessages,
        };

        const { rerender } = render(
            <GameToolbar {...baseProps} canInviteFriend onInviteFriend={onInviteFriend} />,
        );
        const inviteBtn = screen.getByTestId('invite-friend-btn');
        fireEvent.click(inviteBtn);
        expect(onInviteFriend).toHaveBeenCalledTimes(1);

        rerender(
            <GameToolbar {...baseProps} canInviteFriend={false} onInviteFriend={onInviteFriend} />,
        );
        expect(screen.queryByTestId('invite-friend-btn')).not.toBeInTheDocument();
    });

    it('registers and unlocks the open_invitation co-op stamp', () => {
        expect(STAMP_BY_ID.open_invitation).toBeDefined();
        expect(STAMP_BY_ID.open_invitation.category).toBe('coop');
        expect(STAMP_BY_ID.open_invitation.visibility).toBe('visible');

        const { nextState, newlyUnlocked } = evaluateStampEvent(
            createDefaultStampsState(),
            'open_invitation',
            '2026-12-18T12:00:00.000Z',
        );
        expect(newlyUnlocked).toContain('open_invitation');
        expect(nextState.unlocked.open_invitation).toBeDefined();
    });
});
