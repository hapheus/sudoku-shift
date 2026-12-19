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
    const dialogRef = useRef(null);
    const primaryBtnRef = useRef(null);
    const copiedTimerRef = useRef(null);

    useEffect(() => {
        if (!isOpen) {
            setCopied(false);
            if (copiedTimerRef.current) {
                clearTimeout(copiedTimerRef.current);
                copiedTimerRef.current = null;
            }
            return undefined;
        }
        const opener = document.activeElement;
        primaryBtnRef.current?.focus();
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
            if (copiedTimerRef.current) {
                clearTimeout(copiedTimerRef.current);
                copiedTimerRef.current = null;
            }
            if (opener?.isConnected && typeof opener.focus === 'function') {
                opener.focus();
            }
        };
    }, [isOpen, onClose]);

    if (!isOpen) return null;

    const nativeShareAvailable = canUseNativeShare();

    const markCopied = () => {
        setCopied(true);
        if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
        copiedTimerRef.current = setTimeout(() => {
            copiedTimerRef.current = null;
            setCopied(false);
        }, 2500);
    };

    const handleCopy = async () => {
        const ok = await copyInviteLink(inviteUrl);
        if (ok) {
            markCopied();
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
            markCopied();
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
                            ref={primaryBtnRef}
                            type="button"
                            data-testid="invite-share-btn"
                            className="button button-fill invite-dialog__btn"
                            onClick={handleNativeShare}
                        >
                            <svg
                                className="invite-dialog__btn-icon"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="2"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                aria-hidden="true"
                            >
                                <path d="M12 3v12" />
                                <path d="m7 8 5-5 5 5" />
                                <path d="M5 14v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5" />
                            </svg>
                            <span>{messages.inviteShareBtn || 'Share Link'}</span>
                        </button>
                    )}
                    <button
                        ref={!nativeShareAvailable ? primaryBtnRef : undefined}
                        type="button"
                        data-testid="invite-copy-btn"
                        className={`button ${nativeShareAvailable ? 'button-tonal' : 'button-fill'} invite-dialog__btn`}
                        onClick={handleCopy}
                    >
                        {copied ? (
                            <svg
                                className="invite-dialog__btn-icon"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="2.2"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                aria-hidden="true"
                            >
                                <path d="M20 6 9 17l-5-5" />
                            </svg>
                        ) : (
                            <svg
                                className="invite-dialog__btn-icon"
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="2"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                aria-hidden="true"
                            >
                                <rect x="9" y="9" width="13" height="13" rx="2" />
                                <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                            </svg>
                        )}
                        <span>
                            {copied
                                ? (messages.inviteLinkCopied || 'Invite link copied!')
                                : (messages.inviteCopyBtn || 'Copy Link')}
                        </span>
                    </button>
                    <button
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
