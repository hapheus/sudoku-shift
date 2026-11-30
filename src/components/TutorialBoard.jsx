import React from 'react';
import { getColLabel } from '../domain/sudoku-variants.js';

const NINE_DIGITS = [1, 2, 3, 4, 5, 6, 7, 8, 9];

function buildCellClasses(size, row, col, boxRows, boxCols, extraClass) {
    const classes = ['tut-cell'];
    if ((col + 1) % boxCols === 0 && col !== size - 1) classes.push('tut-cell--box-right');
    if ((row + 1) % boxRows === 0 && row !== size - 1) classes.push('tut-cell--box-bottom');
    if (col === size - 1) classes.push('tut-cell--last-col');
    if (row === size - 1) classes.push('tut-cell--last-row');
    if (extraClass) classes.push(extraClass);
    return classes.join(' ');
}

function getNoteToneClass(digit, keepNotes, elimNotes) {
    if (elimNotes?.has(digit)) return 'tut-note--elim';
    if (keepNotes?.has(digit)) return 'tut-note--keep';
    return '';
}

function buildCellAccessibleName(coord, val, props) {
    if (props.ariaLabel) return props.ariaLabel;
    if (val > 0) return `${coord}, ${val}`;
    if (props.hintBadge) return `${coord}, ${props.hintBadge}`;
    return coord;
}

function CellNotes({ notes, keepNotes, elimNotes }) {
    const ordered = NINE_DIGITS.filter((n) => notes.has(n));
    if (ordered.length === 1) {
        const digit = ordered[0];
        return (
            <span className="tut-notes tut-notes--single" aria-hidden="true">
                <span className={getNoteToneClass(digit, keepNotes, elimNotes)}>{digit}</span>
            </span>
        );
    }
    if (ordered.length <= 4) {
        return (
            <span className="tut-notes tut-notes--compact" aria-hidden="true">
                {ordered.map((digit) => (
                    <span key={digit} className={getNoteToneClass(digit, keepNotes, elimNotes)}>
                        {digit}
                    </span>
                ))}
            </span>
        );
    }
    return (
        <span className="tut-notes" aria-hidden="true">
            {NINE_DIGITS.map((n) => (
                <span key={n} className={notes.has(n) ? getNoteToneClass(n, keepNotes, elimNotes) : ''}>
                    {notes.has(n) ? n : ''}
                </span>
            ))}
        </span>
    );
}

function CellInner({ value, notes, keepNotes, elimNotes, partnerPip, hintBadge }) {
    const showNotes = value === 0 && notes && notes.size > 0;
    const digitText = value > 0 ? String(value) : '';
    return (
        <>
            {showNotes ? (
                <CellNotes notes={notes} keepNotes={keepNotes} elimNotes={elimNotes} />
            ) : (
                digitText
            )}
            {partnerPip && <span className="partner-pip" aria-hidden="true" />}
            {hintBadge && <span className="hint-badge" aria-hidden="true">{hintBadge}</span>}
        </>
    );
}

export function TutorialBoard({
    size,
    cells,
    getCellProps,
    onCellClick = null,
    reactions = [],
    ariaLabel = 'Tutorial board',
}) {
    const boxRows = size === 6 ? 2 : 3;
    const boxCols = 3;
    const colLabels = Array.from({ length: size }, (_, i) => getColLabel(i));
    const rowLabels = Array.from({ length: size }, (_, i) => String(i + 1));

    return (
        <div className="tut-board-tray">
            <div className="tut-board-axes">
                <div
                    className="tut-board-col-labels"
                    style={{ gridTemplateColumns: `repeat(${size}, 1fr)` }}
                    aria-hidden="true"
                >
                    {colLabels.map((label) => (
                        <span key={label}>{label}</span>
                    ))}
                </div>
                <div
                    className="tut-board-row-labels"
                    style={{ gridTemplateRows: `repeat(${size}, 1fr)` }}
                    aria-hidden="true"
                >
                    {rowLabels.map((label) => (
                        <span key={label}>{label}</span>
                    ))}
                </div>
                <div
                    className={`tut-board tut-board--${size}`}
                    style={{ '--tut-cols': size }}
                    role="group"
                    aria-label={ariaLabel}
                >
                    {cells.map((val, idx) => {
                        const row = Math.floor(idx / size);
                        const col = idx % size;
                        const props = getCellProps ? getCellProps(idx, row, col, val) : {};
                        const className = buildCellClasses(size, row, col, boxRows, boxCols, props.cls);
                        const coord = `${getColLabel(col)}${row + 1}`;
                        const inner = (
                            <CellInner
                                value={val}
                                notes={props.notes}
                                keepNotes={props.keepNotes}
                                elimNotes={props.elimNotes}
                                partnerPip={props.partnerPip}
                                hintBadge={props.hintBadge}
                            />
                        );

                        if (props.clickable && onCellClick) {
                            return (
                                <button
                                    key={coord}
                                    type="button"
                                    className={className}
                                    aria-label={buildCellAccessibleName(coord, val, props)}
                                    onClick={() => onCellClick(idx)}
                                >
                                    {inner}
                                </button>
                            );
                        }
                        return (
                            <div key={coord} className={className} aria-label={props.ariaLabel}>
                                {inner}
                            </div>
                        );
                    })}
                    {reactions.length > 0 && (
                        <div className="tut-reaction-layer" aria-hidden="true">
                            {reactions.map((item) => (
                                <span
                                    key={item.id}
                                    className="tut-reaction-float"
                                    style={{ left: `${item.left}%` }}
                                >
                                    {item.emoji}
                                </span>
                            ))}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
