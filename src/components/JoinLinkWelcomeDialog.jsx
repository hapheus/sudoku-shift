import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { isValidPlayerName, MAX_PLAYER_NAME_LENGTH } from '../services/player-name.js';
import { APP_STORE_URL, getPlayStoreUrl } from '../utils/app-routing.js';
import enMessages from '../locales/en.json';

const APPLE_LOGO_PATH = 'M16.365 1.43c0 1.14-.493 2.27-1.177 3.08-.744.9-1.99 1.57-2.987 1.57-.12 0-.23-.02-.3-.03-.01-.06-.04-.22-.04-.39 0-1.15.572-2.27 1.206-2.98.804-.94 2.142-1.64 3.248-1.68.03.13.05.28.05.43zm4.565 15.71c-.03.07-.463 1.58-1.518 3.12-.945 1.34-1.94 2.71-3.43 2.71-1.517 0-1.9-.88-3.63-.88-1.698 0-2.302.91-3.67.91-1.377 0-2.332-1.26-3.428-2.8-1.287-1.82-2.323-4.63-2.323-7.28 0-4.28 2.797-6.55 5.552-6.55 1.448 0 2.675.95 3.6.95.865 0 2.222-1.01 3.902-1.01.613 0 2.886.06 4.374 2.19-.13.09-2.383 1.37-2.383 4.19 0 3.26 2.854 4.42 2.955 4.45z';
const PLAY_STORE_LOGO_PATH = 'M3.609 1.814L13.792 12 3.61 22.186a1.75 1.75 0 0 1-.61-1.34V3.154c0-.517.224-.998.609-1.34zm10.89 10.893l2.302 2.302-10.937 6.333 8.635-8.635zm3.199-3.198l2.807 1.626a1 1 0 0 1 0 1.73l-2.808 1.626L15.206 12l2.492-2.491zM5.864 2.658L16.8 8.99l-2.302 2.302-8.634-8.634z';

function openExternalStoreUrl(url) {
    try {
        window.open(url, '_blank', 'noopener,noreferrer');
    } catch {
        // Ignore: never navigate the live game tab away.
    }
}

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

    useEffect(() => {
        if (!isOpen) return undefined;
        const opener = document.activeElement;
        inputRef.current?.focus();
        inputRef.current?.select?.();

        const handleKeyDown = (event) => {
            if (event.key === 'Escape') {
                event.preventDefault();
                onClose?.();
                return;
            }
            if (event.key !== 'Tab') return;
            const focusables = dialogRef.current?.querySelectorAll(
                'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])',
            );
            if (!focusables?.length) return;
            const first = focusables[0];
            const last = focusables[focusables.length - 1];
            const boundary = event.shiftKey ? first : last;
            if (document.activeElement === boundary || !dialogRef.current.contains(document.activeElement)) {
                event.preventDefault();
                (event.shiftKey ? last : first).focus();
            }
        };

        document.addEventListener('keydown', handleKeyDown);
        return () => {
            document.removeEventListener('keydown', handleKeyDown);
            if (opener?.isConnected && typeof opener.focus === 'function') {
                opener.focus();
            }
        };
    }, [isOpen, onClose]);

    if (!isOpen) return null;

    const playStoreUrl = getPlayStoreUrl();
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
                    <div className="join-welcome-dialog__store-links">
                        <a
                            data-testid="join-welcome-app-store-link"
                            className="app-store-link button button-outline button-round join-welcome-dialog__store-link"
                            href={APP_STORE_URL}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => {
                                e.preventDefault();
                                openExternalStoreUrl(APP_STORE_URL);
                            }}
                        >
                            <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                                <path d={APPLE_LOGO_PATH} />
                            </svg>
                            <span>{messages.appStoreLinkLabel || 'App Store for iPhone and iPad'}</span>
                        </a>
                        <a
                            data-testid="join-welcome-play-store-link"
                            className="app-store-link button button-outline button-round join-welcome-dialog__store-link"
                            href={playStoreUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => {
                                e.preventDefault();
                                openExternalStoreUrl(playStoreUrl);
                            }}
                        >
                            <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                                <path d={PLAY_STORE_LOGO_PATH} />
                            </svg>
                            <span>{messages.playStoreLinkLabel || 'Android Play Store'}</span>
                        </a>
                    </div>
                </div>
            </div>
        </div>
    );

    if (typeof document === 'undefined') return dialog;
    return createPortal(dialog, document.body);
}
