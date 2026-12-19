import React, { useEffect, useRef, useState } from 'react';
import { DialogCard } from './DialogCard.jsx';
import { IconCheck, IconCopy, IconShare } from './AppIcons.jsx';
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
    returnFocusRef = null,
    messages = enMessages,
}) {
    const [copied, setCopied] = useState(false);
    const [copyError, setCopyError] = useState(false);
    const primaryBtnRef = useRef(null);
    const copiedTimerRef = useRef(null);

    useEffect(() => {
        if (!isOpen) {
            setCopied(false);
            setCopyError(false);
        }
        return () => {
            if (copiedTimerRef.current) {
                clearTimeout(copiedTimerRef.current);
                copiedTimerRef.current = null;
            }
        };
    }, [isOpen]);

    if (!isOpen) return null;

    const nativeShareAvailable = canUseNativeShare();

    const markCopied = () => {
        setCopied(true);
        setCopyError(false);
        if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
        copiedTimerRef.current = setTimeout(() => {
            copiedTimerRef.current = null;
            setCopied(false);
        }, 2500);
    };

    const markCopyFailed = () => {
        setCopied(false);
        setCopyError(true);
    };

    const handleCopy = async () => {
        const ok = await copyInviteLink(inviteUrl);
        if (ok) markCopied();
        else markCopyFailed();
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
        } else if (!result.shared) {
            markCopyFailed();
        }
    };

    const visibleError = copyError
        ? (messages.inviteCopyFailed || 'Couldn\'t copy the link. Please copy it manually.')
        : '';

    return (
        <DialogCard
            id="invite-dialog"
            testId="invite-dialog"
            title={messages.inviteFriendTitle || 'Play with a friend'}
            closeLabel={messages.closeLabel || 'Close'}
            onClose={onClose}
            returnFocusRef={returnFocusRef}
            initialFocusRef={primaryBtnRef}
            className="invite-dialog"
        >
            <p className="invite-dialog__message">
                {messages.inviteFriendDesc || 'Share this link so a friend can jump straight into your puzzle.'}
            </p>

            <button
                type="button"
                data-testid="invite-url-box"
                className="invite-dialog__url-box"
                aria-label={`${messages.inviteCopyLinkLabel || 'Copy invite link'}: ${inviteUrl}`}
                title={messages.inviteCopyLinkLabel || 'Copy invite link'}
                onClick={handleCopy}
            >
                <code className="invite-dialog__url">{inviteUrl}</code>
            </button>

            <div className="invite-dialog__actions">
                {nativeShareAvailable && (
                    <button
                        ref={primaryBtnRef}
                        type="button"
                        data-testid="invite-share-btn"
                        className="button button-fill invite-dialog__btn"
                        onClick={handleNativeShare}
                    >
                        <IconShare className="invite-dialog__btn-icon" />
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
                    {copied ? <IconCheck className="invite-dialog__btn-icon" /> : <IconCopy className="invite-dialog__btn-icon" />}
                    <span>
                        {copied
                            ? (messages.inviteLinkCopied || 'Invite link copied!')
                            : (messages.inviteCopyBtn || 'Copy Link')}
                    </span>
                </button>
            </div>

            {joinsTemporarilyEnabled && (
                <p
                    className="invite-dialog__notice"
                    role="status"
                    data-testid="invite-temp-joins-notice"
                >
                    {messages.inviteTempJoinsNotice || 'Joins are enabled for this match (your global setting remains Off).'}
                </p>
            )}
            {playerName && (
                <p className="invite-dialog__watch-hint">
                    {(messages.inviteWatchSearchHint || 'Or tell your friend to search for {name} in Watch.')
                        .replace('{name}', playerName)}
                </p>
            )}
            <p className="invite-dialog__error" role="alert">{visibleError}</p>
            <p className="sr-only" aria-live="polite" data-testid="invite-copy-status">
                {copied ? (messages.inviteLinkCopied || 'Invite link copied!') : visibleError}
            </p>
        </DialogCard>
    );
}
