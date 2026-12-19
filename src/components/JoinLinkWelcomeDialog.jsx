import React, { useEffect, useRef, useState } from 'react';
import { DialogCard } from './DialogCard.jsx';
import { IconDice } from './AppIcons.jsx';
import { isValidPlayerName, MAX_PLAYER_NAME_LENGTH } from '../services/player-name.js';
import { StoreDownloadLinks } from './StoreDownloadLinks.jsx';
import enMessages from '../locales/en.json';

function detectPreferredStore() {
    if (typeof navigator === 'undefined') return 'ios';
    const platform = `${navigator.platform || ''} ${navigator.userAgent || ''}`;
    return /android/i.test(platform) ? 'android' : 'ios';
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
    const [storeOrder, setStoreOrder] = useState('ios');
    const inputRef = useRef(null);

    useEffect(() => {
        if (isOpen) {
            setDraft(playerName || '');
            setStoreOrder(detectPreferredStore());
        }
    }, [isOpen, playerName]);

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

    return (
        <DialogCard
            id="join-welcome-dialog"
            testId="join-welcome-dialog"
            title={messages.joinWelcomeTitle || "You're invited to play!"}
            closeLabel={messages.closeLabel || 'Close'}
            onClose={onClose}
            initialFocusRef={inputRef}
            selectInitialFocus
            className="invite-dialog join-welcome-dialog"
        >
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
                        autoComplete="nickname"
                        autoCapitalize="words"
                        spellCheck={false}
                        enterKeyHint="go"
                        aria-invalid={isInvalid}
                        aria-describedby={isInvalid ? 'join-welcome-name-error' : undefined}
                        placeholder={messages.playerNamePlaceholder || 'Enter your name'}
                        onChange={(event) => setDraft(event.target.value)}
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
                            <IconDice />
                        </button>
                    )}
                </div>
                {isInvalid && (
                    <p id="join-welcome-name-error" className="player-name-editor__error" role="alert">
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
                    primaryStore={storeOrder}
                    messages={messages}
                />
            </div>
        </DialogCard>
    );
}
