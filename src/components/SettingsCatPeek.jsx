import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import './easter-eggs.css';
import enMessages from '../locales/en.json';

export function SettingsCatPeek({ isOpen, onClose, messages = enMessages }) {
    const closeRef = useRef(null);

    useEffect(() => {
        if (!isOpen) return undefined;
        closeRef.current?.focus();
        const handleKey = (event) => {
            if (event.key === 'Escape') {
                event.preventDefault();
                onClose();
            }
        };
        document.addEventListener('keydown', handleKey);
        return () => document.removeEventListener('keydown', handleKey);
    }, [isOpen, onClose]);

    if (!isOpen) return null;

    const modal = (
        <div
            className="settings-cat-backdrop"
            role="presentation"
            onClick={(event) => {
                if (event.target === event.currentTarget) onClose();
            }}
        >
            <div
                className="settings-cat-card"
                role="dialog"
                aria-modal="true"
                aria-labelledby="settings-cat-title"
                data-testid="settings-cat-dialog"
            >
                <div className="settings-cat-scene" aria-hidden="true">
                    <svg className="settings-cat-svg" viewBox="0 0 140 110" fill="none">
                        {/* Cat body & peeking ears */}
                        <path
                            className="settings-cat-tail"
                            d="M104 88 C122 84, 128 66, 118 54"
                            stroke="currentColor"
                            strokeWidth="7"
                            strokeLinecap="round"
                        />
                        <path
                            d="M34 94 C34 62, 42 46, 46 36 L44 16 L60 28 C66 26, 74 26, 80 28 L96 16 L94 36 C98 46, 106 62, 106 94 Z"
                            fill="currentColor"
                            fillOpacity="0.16"
                            stroke="currentColor"
                            strokeWidth="3"
                            strokeLinejoin="round"
                        />
                        {/* Eyes */}
                        <circle cx="58" cy="48" r="3.5" fill="currentColor" />
                        <circle cx="82" cy="48" r="3.5" fill="currentColor" />
                        {/* Nose & smile */}
                        <path d="M67 55 L73 55 L70 59 Z" fill="currentColor" />
                        <path d="M62 62 Q70 67 78 62" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
                        {/* Whiskers */}
                        <path d="M40 54 L52 55 M39 60 L51 59 M88 55 L100 54 M89 59 L101 60" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                        {/* Mischievous paw nudging the 9 */}
                        <path
                            className="settings-cat-paw"
                            d="M84 78 Q94 70 100 76 Q104 82 95 86 L84 86 Z"
                            fill="currentColor"
                            fillOpacity="0.3"
                            stroke="currentColor"
                            strokeWidth="2.5"
                            strokeLinejoin="round"
                        />
                    </svg>
                    <span className="settings-cat-tile">9</span>
                </div>

                <h2 id="settings-cat-title" className="settings-cat-title">
                    {messages.settingsCatTitle || 'Meow! You found me.'}
                </h2>
                <p className="settings-cat-body">
                    {messages.settingsCatBody || 'No secret settings down here… just me flipping a 9 into a 6.'}
                </p>
                <button
                    ref={closeRef}
                    type="button"
                    className="button button-fill stamp-celebration-btn"
                    onClick={onClose}
                >
                    {messages.settingsCatClose || 'Pet & Close'}
                </button>
            </div>
        </div>
    );

    if (typeof document === 'undefined') return modal;
    return createPortal(modal, document.body);
}
