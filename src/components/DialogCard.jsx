import React, { useRef } from 'react';
import { useModalFocusTrap } from '../hooks/useModalFocusTrap.js';

export function DialogCard({ id, title, closeLabel, onClose, panel = false, returnFocusRef, children }) {
    const cardRef = useRef(null);
    const closeBtnRef = useRef(null);
    const titleId = `${id}-title`;

    useModalFocusTrap({
        isOpen: true,
        containerRef: cardRef,
        initialFocusRef: closeBtnRef,
        returnFocusRef,
        trapTab: !panel,
        onClose,
    });

    const content = (
        <section
            ref={cardRef}
            id={id}
            className={`dialog-card${panel ? ' dialog-card--panel' : ''}`}
            role="dialog"
            aria-modal={panel ? undefined : true}
            aria-labelledby={titleId}
        >
            <div className="dialog-card__header f7-dialog-navbar">
                <h2 id={titleId} className="dialog-card__title">{title}</h2>
                <button ref={closeBtnRef} type="button" className="button button-small button-tonal dialog-card__close" onClick={onClose}>
                    {closeLabel}
                </button>
            </div>
            <div className="dialog-card__body">{children}</div>
        </section>
    );
    if (panel) return content;
    return (
        <div className="dialog-backdrop" role="presentation" onClick={(event) => {
            if (event.target === event.currentTarget) onClose();
        }}>
            {content}
        </div>
    );
}
