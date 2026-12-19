import React, { useRef } from 'react';
import { useModalFocusTrap } from '../hooks/useModalFocusTrap.js';

export function DialogCard({
    id,
    title,
    closeLabel,
    onClose,
    panel = false,
    returnFocusRef,
    initialFocusRef = null,
    closeButtonRef = null,
    selectInitialFocus = false,
    trapTab = true,
    className = '',
    testId,
    children,
}) {
    const localCardRef = useRef(null);
    const localCloseBtnRef = useRef(null);
    const closeBtnRef = closeButtonRef || localCloseBtnRef;
    const titleId = `${id}-title`;

    useModalFocusTrap({
        isOpen: true,
        containerRef: localCardRef,
        initialFocusRef: initialFocusRef || closeBtnRef,
        returnFocusRef,
        selectInitialFocus,
        trapTab: !panel && trapTab,
        onClose,
    });

    const content = (
        <section
            ref={localCardRef}
            id={id}
            data-testid={testId}
            className={['dialog-card', panel && 'dialog-card--panel', className].filter(Boolean).join(' ')}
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
    if (panel || typeof document === 'undefined') return content;
    return (
        <div className="dialog-backdrop" role="presentation" onClick={(event) => {
            if (event.target === event.currentTarget) onClose();
        }}>
            {content}
        </div>
    );
}
