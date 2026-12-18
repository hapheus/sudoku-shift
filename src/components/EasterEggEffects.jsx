import React from 'react';
import { createPortal } from 'react-dom';
import './easter-eggs.css';

/**
 * Ambient visual overlays for live Easter Egg triggers (shooting star, Friday-13th black cat,
 * VHS rewind, diagonal rainbow ray, sleepy Zzz, confetti burst).
 */
export function EasterEggEffects({ effect }) {
    if (!effect) return null;

    const overlay = (
        <div
            key={effect.id}
            className={`ee-fx-stage ee-fx-stage--${effect.kind}`}
            data-testid={`ee-fx-${effect.kind}`}
            aria-hidden="true"
        >
            {effect.kind === 'digit-flip' && <div className="ee-new-effect ee-digit-flip">6 9</div>}
            {effect.kind === 'ghost-wave' && <div className="ee-new-effect">👻</div>}
            {effect.kind === 'sid-concert' && <div className="ee-new-effect">♫</div>}
            {effect.kind === 'paw-trail' && <div className="ee-paw-trail"><span>🐾</span><span>🐾</span><span>🐾</span></div>}
            {effect.kind === 'double-act' && <div className="ee-new-effect">✦ ✦</div>}
            {effect.kind === 'midnight-moon' && <div className="ee-new-effect">☾</div>}
            {effect.kind === 'shooting-star'  && <div className="ee-shooting-star" />}
            {effect.kind === 'black-cat' && (
                <div className="ee-black-cat">
                    <svg viewBox="0 0 64 40" fill="currentColor">
                        <path d="M12 24 C8 20, 6 12, 12 8 C14 7, 15 10, 14 14 C13 18, 16 20, 20 20 L38 20 L42 12 L45 16 L49 12 L50 18 C54 19, 56 23, 54 27 L52 36 L48 36 L48 28 L42 28 L42 36 L38 36 L38 28 L24 28 L22 36 L18 36 L19 28 L15 36 L11 36 Z" />
                        <circle cx="46" cy="21" r="1.4" fill="#fbbf24" />
                        <circle cx="50" cy="21" r="1.4" fill="#fbbf24" />
                    </svg>
                </div>
            )}
            {effect.kind === 'rewind' && (
                <div className="ee-rewind-badge">{effect.label || 'REW ⏪'}</div>
            )}
            {effect.kind === 'diagonal-ray' && <div className="ee-diagonal-ray" />}
            {effect.kind === 'sleepy' && (
                <div className="ee-sleepy-badge">{effect.label || 'Zzz'}</div>
            )}
            {effect.kind === 'sparkle' && (
                <div className="ee-sparkle-burst">
                    <span className="ee-sparkle-dot is-1" />
                    <span className="ee-sparkle-dot is-2" />
                    <span className="ee-sparkle-dot is-3" />
                    <span className="ee-sparkle-dot is-4" />
                    <span className="ee-sparkle-dot is-5" />
                    <span className="ee-sparkle-dot is-6" />
                </div>
            )}
        </div>
    );

    if (typeof document === 'undefined') return overlay;
    return createPortal(overlay, document.body);
}
