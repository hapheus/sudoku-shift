import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
    canUseNativeShare,
    copyInviteLink,
    shareInviteLink,
} from '../services/invite-share.js';
import enMessages from '../locales/en.json';

export function InviteDialog({
    isOpen,
    inviteUrl,
    sharePayload = null,
    playerName = null,
    joinsTemporarilyEnabled = false,
    onClose,
    messages = enMessages,
}) {
    const [copied, setCopied] = useState(false);
    const closeBtnRef = useRef(null);

    useEffect(() => {
        if (!isOpen) {
            setCopied(false);
            return undefined;
        }
        closeBtnRef.current?.focus();
        const handleKeyDown = (event) => {
            if (event.key === 'Escape') {
                event.preventDefault();
                onClose?.();
            }
        };
        document.addEventListener('keydown', handleKeyDown);
        return () => document.removeEventListener('keydown', handleKeyDown);
    }, [isOpen, onClose]);

    if (!isOpen) return null;

    const nativeShareAvailable = canUseNativeShare();

    const handleCopy = async () => {
        const ok = await copyInviteLink(inviteUrl);
        if (ok) {
            setCopied(true);
        }
    };

    const handleNativeShare = async () => {
        const payload = sharePayload || {
            title: messages.inviteShareTitle || 'Sudoku Shift',
            text: messages.inviteShareText || 'Join me for a live co-op Sudoku Shift puzzle!',
            url: inviteUrl,
        };
        const result = await shareInviteLink(payload);
        if (result.shared && result.method === 'clipboard') {
            setCopied(true);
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
                className="invite-dialog"
                role="dialog"
                aria-modal="true"
                aria-labelledby="invite-dialog-title"
                data-testid="invite-dialog"
            >
                <h2 id="invite-dialog-title" className="invite-dialog__title">
                    {messages.inviteFriendTitle || 'Play with a friend'}
                </h2>
                <p className="invite-dialog__message">
                    {messages.inviteFriendDesc || 'Share this link so a friend can jump straight into your puzzle.'}
                </p>

                {playerName && (
                    <p className="invite-dialog__watch-hint">
                        {(messages.inviteWatchSearchHint || 'Or tell your friend to search for {name} in Watch.')
                            .replace('{name}', playerName)}
                    </p>
                )}

                {joinsTemporarilyEnabled && (
                    <p
                        className="invite-dialog__notice"
                        role="status"
                        data-testid="invite-temp-joins-notice"
                    >
                        {messages.inviteTempJoinsNotice || 'Joins are enabled for this match (your global setting remains Off).'}
                    </p>
                )}

                <div className="invite-dialog__url-box" data-testid="invite-url-box">
                    <code className="invite-dialog__url">{inviteUrl}</code>
                </div>

                <div className="invite-dialog__actions">
                    {nativeShareAvailable && (
                        <button
                            type="button"
                            data-testid="invite-share-btn"
                            className="button button-fill invite-dialog__btn"
                            onClick={handleNativeShare}
                        >
                            {messages.inviteShareBtn || 'Share Link'}
                        </button>
                    )}
                    <button
                        type="button"
                        data-testid="invite-copy-btn"
                        className={`button ${nativeShareAvailable ? 'button-tonal' : 'button-fill'} invite-dialog__btn`}
                        onClick={handleCopy}
                    >
                        {copied
                            ? (messages.inviteLinkCopied || 'Invite link copied!')
                            : (messages.inviteCopyBtn || 'Copy Link')}
                    </button>
                    <button
                        ref={closeBtnRef}
                        type="button"
                        className="button button-outline invite-dialog__btn"
                        onClick={onClose}
                    >
                        {messages.closeLabel || 'Close'}
                    </button>
                </div>

                <p className="sr-only" aria-live="polite" data-testid="invite-copy-status">
                    {copied ? (messages.inviteLinkCopied || 'Invite link copied!') : ''}
                </p>
            </div>
        </div>
    );

    if (typeof document === 'undefined') return dialog;
    return createPortal(dialog, document.body);
}
