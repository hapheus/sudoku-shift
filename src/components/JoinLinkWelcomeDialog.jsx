import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useModalFocusTrap } from '../hooks/useModalFocusTrap.js';
import { isValidPlayerName, MAX_PLAYER_NAME_LENGTH } from '../services/player-name.js';
import { StoreDownloadLinks } from './StoreDownloadLinks.jsx';
import enMessages from '../locales/en.json';

export function JoinLinkWelcomeDialog({
    isOpen,
    playerName = '',
    onChangePlayerName,
    onRandomizePlayerName = null,
    onClose,
    messages = enMessages,
}) {
    const [draft, setDraft] = useState(playerName || '');
    const dialogRef = useRef(null);
    const inputRef = useRef(null);

    useEffect(() => {
        if (isOpen) {
            setDraft(playerName || '');
        }
    }, [isOpen, playerName]);

    useModalFocusTrap({
        isOpen,
        containerRef: dialogRef,
        initialFocusRef: inputRef,
        selectInitialFocus: true,
        onClose,
    });

    if (!isOpen) return null;

    const isInvalid = draft.length > 0 && !isValidPlayerName(draft);
    const canSubmit = draft.length === 0 || isValidPlayerName(draft);

    const handleSubmit = (event) => {
        event.preventDefault();
        if (!canSubmit) return;
        if (draft && draft !== playerName) {
            onChangePlayerName?.(draft);
        }
        onClose?.();
    };

    const handleRandomize = () => {
        const next = onRandomizePlayerName?.();
        if (typeof next === 'string' && next) {
            setDraft(next);
        }
    };

    const dialog = (
        <div
            className="invite-dialog-backdrop"
            role="presentation"
            onClick={(event) => {
                if (event.target === event.currentTarget) onClose?.();
            }}
        >
            <div
                ref={dialogRef}
                className="invite-dialog join-welcome-dialog"
                role="dialog"
                aria-modal="true"
                aria-labelledby="join-welcome-dialog-title"
                data-testid="join-welcome-dialog"
            >
                <h2 id="join-welcome-dialog-title" className="invite-dialog__title">
                    {messages.joinWelcomeTitle || "You're invited to play!"}
                </h2>
                <p className="invite-dialog__message">
                    {messages.joinWelcomeDesc || 'Set a display name so your friend recognizes you, or grab the app for the best experience.'}
                </p>

                <form className="join-welcome-dialog__form" onSubmit={handleSubmit} noValidate>
                    <label htmlFor="join-welcome-name-input" className="join-welcome-dialog__label">
                        {messages.playerNameLabel || 'Player name'}
                    </label>
                    <div className="join-welcome-dialog__input-row">
                        <input
                            ref={inputRef}
                            id="join-welcome-name-input"
                            type="text"
                            data-testid="join-welcome-name-input"
                            className={`join-welcome-dialog__input${isInvalid ? ' player-name-editor__input--invalid' : ''}`}
                            value={draft}
                            maxLength={MAX_PLAYER_NAME_LENGTH}
                            aria-invalid={isInvalid}
                            placeholder={messages.playerNamePlaceholder || 'Enter your name'}
                            onChange={(e) => setDraft(e.target.value)}
                        />
                        {onRandomizePlayerName && (
                            <button
                                type="button"
                                data-testid="join-welcome-randomize-btn"
                                className="join-welcome-dialog__randomize-btn"
                                aria-label={messages.playerNameRandomize || 'Randomize player name'}
                                title={messages.playerNameRandomize || 'Randomize player name'}
                                onClick={handleRandomize}
                            >
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                    <rect x="3" y="3" width="18" height="18" rx="3" />
                                    <circle cx="8.5" cy="8.5" r="1" fill="currentColor" />
                                    <circle cx="15.5" cy="15.5" r="1" fill="currentColor" />
                                    <circle cx="12" cy="12" r="1" fill="currentColor" />
                                </svg>
                            </button>
                        )}
                    </div>
                    {isInvalid && (
                        <p className="player-name-editor__error" role="alert">
                            {messages.playerNameInvalid || 'Only letters, numbers, - and _ are allowed.'}
                        </p>
                    )}

                    <button
                        type="submit"
                        data-testid="join-welcome-continue-btn"
                        className="button button-fill invite-dialog__btn join-welcome-dialog__continue"
                        disabled={!canSubmit}
                    >
                        {messages.joinWelcomeContinue || 'Continue to Game'}
                    </button>
                </form>

                <div className="join-welcome-dialog__stores">
                    <p className="join-welcome-dialog__stores-title">
                        {messages.joinWelcomeAppPrompt || 'Get the Sudoku Shift app'}
                    </p>
                    <StoreDownloadLinks
                        className="join-welcome-dialog__store-links"
                        linkClassName="join-welcome-dialog__store-link"
                        appStoreTestId="join-welcome-app-store-link"
                        playStoreTestId="join-welcome-play-store-link"
                        messages={messages}
                    />
                </div>
            </div>
        </div>
    );

    if (typeof document === 'undefined') return dialog;
    return createPortal(dialog, document.body);
}
