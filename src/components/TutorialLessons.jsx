import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    TUTORIAL_CROSS_SEVEN_SOURCES,
    TUTORIAL_MP_BOARD,
    TUTORIAL_MP_OWNERS,
    TUTORIAL_PUZ_9_CROSS,
    TUTORIAL_PUZ_9_HINT,
    TUTORIAL_SOL_6,
    applyTutorialShift,
    computeTutorialAutoHint,
    createTutorialShiftState,
} from '../domain/tutorial-data.js';
import { formatCellCoord } from '../domain/sudoku-variants.js';
import {
    IconArrowDown,
    IconArrowLeft,
    IconArrowRight,
    IconArrowUp,
    IconLightbulb,
    IconPencil,
    IconRefresh,
} from './AppIcons.jsx';
import { TutorialBoard } from './TutorialBoard.jsx';

const CELL_GIVEN = 'tut-cell--given';
const CELL_PEER_GIVEN = 'tut-cell--given tut-cell--peer';
const CELL_SELECTED = 'tut-cell--selected';
const CELL_USER_SOLVED = 'tut-cell--user tut-cell--solved';
const CELL_CONFLICT = 'tut-cell--conflict';
const CELL_TARGET = 'tut-cell--target';
const CELL_USER = 'tut-cell--user';
const CELL_PARTNER = 'tut-cell--partner';
const FEEDBACK_OK = 'tut-feedback--ok';
const FEEDBACK_ERR = 'tut-feedback--err';
const FEEDBACK_HINT = 'tut-feedback--hint';

const DIGITS_6 = [1, 2, 3, 4, 5, 6];
const DIGITS_9_SUBSET = [5, 6, 7, 8, 9];
const NOTES_SUBSET = [2, 3, 4];
const DEMO_REACTIONS = ['👏', '🔥', '💡', '🎉'];

function TipList({ items }) {
    return (
        <div className="tut-tip-list">
            {items.map(([title, body]) => (
                <div key={title} className="tut-tip-card">
                    <div className="tut-tip-card__title">{title}</div>
                    <p className="tut-tip-card__body">{body}</p>
                </div>
            ))}
        </div>
    );
}

function FeedbackBanner({ tone = '', children, action = null }) {
    const toneClass = tone ? ` ${tone}` : '';
    return (
        <div className={`tut-feedback${toneClass}`} role="status">
            <span className="tut-feedback__text">{children}</span>
            {action}
        </div>
    );
}

function MiniDigitPad({ digits, targetDigit, answer, onAnswer, onWrong }) {
    return (
        <div className={`tut-mini-numpad tut-mini-numpad--${digits.length}`}>
            {digits.map((digit) => (
                <button
                    key={digit}
                    type="button"
                    className={`tut-numpad-key${answer === digit ? ' tut-numpad-key--active' : ''}`}
                    onClick={() => {
                        if (digit === targetDigit) {
                            onAnswer(targetDigit);
                            onWrong(null);
                        } else {
                            onAnswer(null);
                            onWrong(digit);
                        }
                    }}
                >
                    {digit}
                </button>
            ))}
        </div>
    );
}

function handleTabListKeyDown(event, keys, activeKey, onSelect) {
    const idx = keys.indexOf(activeKey);
    if (idx === -1) return;
    let nextIdx = -1;
    if (event.key === 'ArrowRight') nextIdx = (idx + 1) % keys.length;
    else if (event.key === 'ArrowLeft') nextIdx = (idx - 1 + keys.length) % keys.length;
    else if (event.key === 'Home') nextIdx = 0;
    else if (event.key === 'End') nextIdx = keys.length - 1;
    if (nextIdx < 0) return;
    event.preventDefault();
    onSelect(keys[nextIdx]);
    const buttons = event.currentTarget.parentElement?.querySelectorAll('[role="tab"]');
    buttons?.[nextIdx]?.focus();
}

function getSolvedCellTone(solved, hasWrong) {
    if (solved) return FEEDBACK_OK;
    if (hasWrong) return FEEDBACK_ERR;
    return '';
}

function DigitAnswer({ digits, targetDigit, answer, wrong, onAnswer, onWrong, idleText, solvedText, wrongText }) {
    const solved = answer === targetDigit;
    let feedbackText = idleText;
    if (solved) {
        feedbackText = solvedText;
    } else if (wrong) {
        feedbackText = wrongText.replace('{digit}', String(wrong));
    }

    return (
        <>
            <MiniDigitPad
                digits={digits}
                targetDigit={targetDigit}
                answer={answer}
                onAnswer={onAnswer}
                onWrong={onWrong}
            />
            <FeedbackBanner tone={getSolvedCellTone(solved, Boolean(wrong))}>
                {feedbackText}
            </FeedbackBanner>
        </>
    );
}

function getInteractiveTargetClass(solved, hasWrong) {
    if (solved) return CELL_USER_SOLVED;
    if (hasWrong) return CELL_CONFLICT;
    return CELL_SELECTED;
}

export function LessonSudoku6({ step, messages }) {
    const [unit, setUnit] = useState('row');
    const [answer, setAnswer] = useState(null);
    const [wrong, setWrong] = useState(null);

    if (step === 0) {
        const feedbackByUnit = {
            row: messages.tutorialS6UnitRowFb,
            col: messages.tutorialS6UnitColFb,
            box: messages.tutorialS6UnitBoxFb,
        };
        const unitOptions = [
            ['row', messages.tutorialS6UnitRow],
            ['col', messages.tutorialS6UnitCol],
            ['box', messages.tutorialS6UnitBox],
        ];
        const unitKeys = unitOptions.map(([key]) => key);
        return (
            <>
                <h3 className="tut-step-heading">{messages.tutorialS6Step1Heading}</h3>
                <p className="tut-step-copy">{messages.tutorialS6Step1Body}</p>
                <div className="segmented segmented-strong tut-segmented tut-segmented--3" role="tablist">
                    {unitOptions.map(([key, label]) => {
                        const active = unit === key;
                        return (
                            <button
                                key={key}
                                type="button"
                                role="tab"
                                aria-selected={active}
                                tabIndex={active ? 0 : -1}
                                className={`button tut-segmented__btn${active ? ' button-active tut-segmented__btn--active' : ''}`}
                                onClick={() => setUnit(key)}
                                onKeyDown={(e) => handleTabListKeyDown(e, unitKeys, unit, setUnit)}
                            >
                                {label}
                            </button>
                        );
                    })}
                </div>
                <TutorialBoard
                    size={6}
                    cells={TUTORIAL_SOL_6}
                    ariaLabel={messages.tutorialLessonS6Title}
                    getCellProps={(_, row, col) => {
                        const focused = (unit === 'row' && row === 0)
                            || (unit === 'col' && col === 1)
                            || (unit === 'box' && row < 2 && col < 3);
                        return { cls: focused ? 'tut-cell--unit-focus' : CELL_GIVEN };
                    }}
                />
                <FeedbackBanner>{feedbackByUnit[unit]}</FeedbackBanner>
            </>
        );
    }

    if (step === 1) {
        const solved = answer === 6;
        const cells = [...TUTORIAL_SOL_6];
        cells[2] = answer || wrong || 0;
        cells[14] = 0;
        cells[21] = 0;
        cells[31] = 0;

        return (
            <>
                <h3 className="tut-step-heading">{messages.tutorialS6Step2Heading}</h3>
                <p className="tut-step-copy">{messages.tutorialS6Step2Body}</p>
                <TutorialBoard
                    size={6}
                    cells={cells}
                    ariaLabel={messages.tutorialLessonS6Title}
                    getCellProps={(idx, row, col) => {
                        if (idx === 2) return { cls: getInteractiveTargetClass(solved, Boolean(wrong)) };
                        if (solved && row === 0) return { cls: 'tut-cell--given tut-cell--solved' };
                        if (row === 0 || col === 2) return { cls: CELL_PEER_GIVEN };
                        return { cls: CELL_GIVEN };
                    }}
                />
                <DigitAnswer
                    digits={DIGITS_6}
                    targetDigit={6}
                    answer={answer}
                    wrong={wrong}
                    onAnswer={setAnswer}
                    onWrong={setWrong}
                    idleText={messages.tutorialS6Step2Idle}
                    solvedText={messages.tutorialS6Step2Ok}
                    wrongText={messages.tutorialS6Step2Err}
                />
            </>
        );
    }

    return (
        <>
            <h3 className="tut-step-heading">{messages.tutorialS6Step3Heading}</h3>
            <TipList
                items={[
                    [messages.tutorialS6Tip1Title, messages.tutorialS6Tip1Body],
                    [messages.tutorialS6Tip2Title, messages.tutorialS6Tip2Body],
                    [messages.tutorialS6Tip3Title, messages.tutorialS6Tip3Body],
                ]}
            />
        </>
    );
}

function LessonSudoku9AutoHint({ messages }) {
    const autoHint = useMemo(() => computeTutorialAutoHint(), []);
    const [hintStage, setHintStage] = useState('idle'); // 'idle' | 'preview' | 'solved'
    const targetIdx = autoHint ? autoHint.index : 2;
    const targetDigit = autoHint ? autoHint.digit : 4;
    const targetCoord = formatCellCoord(targetIdx, '3x3');
    const unitLabels = {
        box: messages.hintUnitBox || 'box',
        row: messages.hintUnitRow || 'row',
        col: messages.hintUnitCol || 'column',
    };
    const unitLabel = unitLabels[autoHint?.unitType] || unitLabels.box;
    const contextSet = useMemo(
        () => new Set(autoHint?.contextDelays ? autoHint.contextDelays.keys() : [0, 1, 2, 9, 10, 11, 18, 19, 20]),
        [autoHint],
    );

    const cells = [...TUTORIAL_PUZ_9_HINT];
    if (hintStage === 'solved') {
        cells[targetIdx] = targetDigit;
    }

    const handleTapHint = () => {
        if (hintStage === 'idle') {
            setHintStage('preview');
        } else if (hintStage === 'preview') {
            setHintStage('solved');
        }
    };

    let buttonLabel = messages.tutorialS9HintBtnIdle;
    let feedbackTone = '';
    let feedbackText = messages.tutorialS9HintIdleFb;

    if (hintStage === 'preview') {
        buttonLabel = messages.tutorialS9HintBtnArmed;
        feedbackTone = FEEDBACK_HINT;
        feedbackText = (messages.hintPreviewFullHouse || '')
            .replaceAll('{cell}', targetCoord)
            .replaceAll('{unit}', unitLabel);
    } else if (hintStage === 'solved') {
        buttonLabel = messages.tutorialS9HintBtnDone;
        feedbackTone = FEEDBACK_OK;
        feedbackText = (messages.hintReasonFullHouse || '')
            .replaceAll('{cell}', targetCoord)
            .replaceAll('{digit}', String(targetDigit))
            .replaceAll('{unit}', unitLabel);
    }

    return (
        <>
            <h3 className="tut-step-heading">{messages.tutorialS9Step4Heading}</h3>
            <p className="tut-step-copy">{messages.tutorialS9Step4Body}</p>
            <TutorialBoard
                size={9}
                cells={cells}
                ariaLabel={messages.tutorialS9Step4Heading}
                getCellProps={(idx) => {
                    if (idx === targetIdx) {
                        if (hintStage === 'solved') return { cls: CELL_USER_SOLVED };
                        if (hintStage === 'preview') return { cls: CELL_TARGET };
                        return { cls: '' };
                    }
                    if (contextSet.has(idx) && hintStage === 'preview') {
                        return { cls: 'tut-cell--hint-context tut-cell--given' };
                    }
                    if (contextSet.has(idx) && hintStage === 'solved') {
                        return { cls: 'tut-cell--given tut-cell--solved' };
                    }
                    return { cls: CELL_GIVEN };
                }}
            />
            <div className="tut-tool-row">
                <button
                    type="button"
                    id="tut-auto-hint-btn"
                    className={`tut-tool-toggle${hintStage === 'preview' ? ' tut-tool-toggle--hint' : ''}`}
                    disabled={hintStage === 'solved'}
                    onClick={handleTapHint}
                >
                    <IconLightbulb className="tutorial-icon" />
                    <span>{buttonLabel}</span>
                </button>
                {hintStage !== 'idle' && (
                    <button
                        type="button"
                        className="tut-reset-btn"
                        aria-label={messages.tutorialS9HintReset}
                        onClick={() => setHintStage('idle')}
                    >
                        <IconRefresh className="tutorial-icon" />
                    </button>
                )}
            </div>
            <FeedbackBanner tone={feedbackTone}>{feedbackText}</FeedbackBanner>
        </>
    );
}

export function LessonSudoku9({ step, messages }) {
    const [answer, setAnswer] = useState(null);
    const [wrong, setWrong] = useState(null);
    const [notesOn, setNotesOn] = useState(true);
    const [notes, setNotes] = useState(() => new Set());

    if (step === 0) {
        return (
            <>
                <h3 className="tut-step-heading">{messages.tutorialS9Step1Heading}</h3>
                <p className="tut-step-copy">{messages.tutorialS9Step1Body}</p>
                <TutorialBoard
                    size={9}
                    cells={TUTORIAL_PUZ_9_CROSS}
                    ariaLabel={messages.tutorialLessonS9Title}
                    getCellProps={(idx, row, col) => {
                        if (TUTORIAL_CROSS_SEVEN_SOURCES.has(idx)) return { cls: 'tut-cell--source-digit' };
                        if (idx === 4) return { cls: CELL_TARGET };
                        const inTopCenterBox = row < 3 && col >= 3 && col < 6;
                        if (row === 1 || row === 2 || col === 3 || col === 5) {
                            return { cls: inTopCenterBox ? 'tut-cell--eliminate' : CELL_PEER_GIVEN };
                        }
                        return { cls: CELL_GIVEN };
                    }}
                />
                <FeedbackBanner tone={FEEDBACK_HINT}>{messages.tutorialS9Step1Fb}</FeedbackBanner>
            </>
        );
    }

    if (step === 1) {
        const solved = answer === 7;
        const cells = [...TUTORIAL_PUZ_9_CROSS];
        cells[4] = answer || wrong || 0;

        return (
            <>
                <h3 className="tut-step-heading">{messages.tutorialS9Step2Heading}</h3>
                <p className="tut-step-copy">{messages.tutorialS9Step2Body}</p>
                <TutorialBoard
                    size={9}
                    cells={cells}
                    ariaLabel={messages.tutorialLessonS9Title}
                    getCellProps={(idx, row, col) => {
                        if (idx === 4) return { cls: getInteractiveTargetClass(solved, Boolean(wrong)) };
                        if (TUTORIAL_CROSS_SEVEN_SOURCES.has(idx)) {
                            return { cls: solved ? 'tut-cell--same' : 'tut-cell--source-digit' };
                        }
                        if (solved && row < 3 && col >= 3 && col < 6) {
                            return { cls: 'tut-cell--given tut-cell--solved' };
                        }
                        return { cls: CELL_GIVEN };
                    }}
                />
                <DigitAnswer
                    digits={DIGITS_9_SUBSET}
                    targetDigit={7}
                    answer={answer}
                    wrong={wrong}
                    onAnswer={setAnswer}
                    onWrong={setWrong}
                    idleText={messages.tutorialS9Step2Idle}
                    solvedText={messages.tutorialS9Step2Ok}
                    wrongText={messages.tutorialS9Step2Err}
                />
            </>
        );
    }

    if (step === 2) {
        const cells = [...TUTORIAL_PUZ_9_CROSS];
        cells[4] = 7;
        cells[2] = 0;
        const hasBoth = notes.has(2) && notes.has(4);

        const toggleNote = (digit) => {
            if (!notesOn) return;
            setNotes((prev) => {
                const next = new Set(prev);
                if (next.has(digit)) next.delete(digit);
                else next.add(digit);
                return next;
            });
        };

        let notesFeedbackText = messages.tutorialS9Step3Idle;
        let notesFeedbackTone = '';
        if (!notesOn) {
            notesFeedbackText = messages.tutorialS9NotesTurnOnHint;
            notesFeedbackTone = FEEDBACK_HINT;
        } else if (hasBoth) {
            notesFeedbackText = messages.tutorialS9Step3Ok;
            notesFeedbackTone = FEEDBACK_OK;
        }

        return (
            <>
                <h3 className="tut-step-heading">{messages.tutorialS9Step3Heading}</h3>
                <p className="tut-step-copy">{messages.tutorialS9Step3Body}</p>
                <TutorialBoard
                    size={9}
                    cells={cells}
                    ariaLabel={messages.tutorialS9Step3Heading}
                    getCellProps={(idx, row, col) => {
                        if (idx === 2) return { cls: CELL_SELECTED, notes };
                        if (row === 0 || col === 2) return { cls: CELL_PEER_GIVEN };
                        return { cls: CELL_GIVEN };
                    }}
                />
                <div className="tut-tool-row">
                    <button
                        type="button"
                        className={`tut-tool-toggle${notesOn ? ' tut-tool-toggle--on' : ''}`}
                        aria-pressed={notesOn}
                        onClick={() => setNotesOn((prev) => !prev)}
                    >
                        <IconPencil className="tutorial-icon" />
                        <span>{notesOn ? messages.tutorialS9NotesOn : messages.tutorialS9NotesOff}</span>
                    </button>
                    <div className="tut-note-keys">
                        {NOTES_SUBSET.map((digit) => (
                            <button
                                key={digit}
                                type="button"
                                className={`tut-numpad-key tut-numpad-key--compact${notes.has(digit) ? ' tut-numpad-key--active' : ''}`}
                                onClick={() => toggleNote(digit)}
                            >
                                {digit}
                            </button>
                        ))}
                    </div>
                </div>
                <FeedbackBanner tone={notesFeedbackTone}>{notesFeedbackText}</FeedbackBanner>
            </>
        );
    }

    return <LessonSudoku9AutoHint messages={messages} />;
}

export function LessonShift({ step, messages }) {
    const [shiftState, setShiftState] = useState(() => createTutorialShiftState());
    const [selectedIdx, setSelectedIdx] = useState(8);
    const [shiftCount, setShiftCount] = useState(0);
    const [flashIndices, setFlashIndices] = useState(() => new Set());

    const runShift = useCallback((axis, dir) => {
        setShiftState((prev) => {
            const { nextState, nextSelected, flashIndices: nextFlash } = applyTutorialShift(
                prev,
                selectedIdx,
                axis,
                dir,
            );
            setSelectedIdx(nextSelected);
            setFlashIndices(nextFlash);
            setShiftCount((count) => count + 1);
            return nextState;
        });
    }, [selectedIdx]);

    useEffect(() => {
        if (step !== 1) return undefined;
        const onKeyDown = (event) => {
            if (!event.shiftKey) return;
            const map = {
                ArrowUp: ['row', -1],
                ArrowDown: ['row', 1],
                ArrowLeft: ['col', -1],
                ArrowRight: ['col', 1],
            };
            const action = map[event.key];
            if (!action) return;
            event.preventDefault();
            runShift(action[0], action[1]);
        };
        document.addEventListener('keydown', onKeyDown);
        return () => document.removeEventListener('keydown', onKeyDown);
    }, [runShift, step]);

    if (step === 0) {
        return (
            <>
                <h3 className="tut-step-heading">{messages.tutorialShiftStep1Heading}</h3>
                <p className="tut-step-copy">{messages.tutorialShiftStep1Body}</p>
                <TutorialBoard
                    size={6}
                    cells={shiftState.board}
                    ariaLabel={messages.tutorialLessonShiftTitle}
                    getCellProps={(_, row, col) => {
                        if (col < 3 && row < 2) return { cls: 'tut-cell--unit-focus' };
                        if (col < 3) return { cls: CELL_PEER_GIVEN };
                        return { cls: CELL_GIVEN };
                    }}
                />
                <FeedbackBanner>{messages.tutorialShiftStep1Fb}</FeedbackBanner>
            </>
        );
    }

    if (step === 1) {
        const selRow = Math.floor(selectedIdx / 6);
        const selCol = selectedIdx % 6;
        return (
            <>
                <h3 className="tut-step-heading">{messages.tutorialShiftStep2Heading}</h3>
                <p className="tut-step-copy">{messages.tutorialShiftStep2Body}</p>
                <TutorialBoard
                    size={6}
                    cells={shiftState.board}
                    ariaLabel={messages.tutorialShiftStep2Heading}
                    onCellClick={(idx) => {
                        setSelectedIdx(idx);
                        setFlashIndices(new Set());
                    }}
                    getCellProps={(idx, row, col) => {
                        if (idx === selectedIdx) return { cls: CELL_SELECTED, clickable: true };
                        if (flashIndices.has(idx)) return { cls: 'tut-cell--shift-flash tut-cell--given', clickable: true };
                        if (row === selRow || col === selCol) return { cls: CELL_PEER_GIVEN, clickable: true };
                        return { cls: CELL_GIVEN, clickable: true };
                    }}
                />
                <div className="tut-shift-bar">
                    <span className="tut-shift-bar__label">{messages.shiftLabel}</span>
                    <div className="tut-shift-bar__btns">
                        <button
                            type="button"
                            className="tut-shift-btn"
                            aria-label={messages.shiftRowUp}
                            onClick={() => runShift('row', -1)}
                        >
                            <IconArrowUp className="tutorial-icon" />
                        </button>
                        <button
                            type="button"
                            className="tut-shift-btn"
                            aria-label={messages.shiftRowDown}
                            onClick={() => runShift('row', 1)}
                        >
                            <IconArrowDown className="tutorial-icon" />
                        </button>
                        <button
                            type="button"
                            className={`tut-shift-btn${shiftCount === 0 ? ' tut-shift-btn--highlight' : ''}`}
                            aria-label={messages.shiftColLeft}
                            onClick={() => runShift('col', -1)}
                        >
                            <IconArrowLeft className="tutorial-icon" />
                        </button>
                        <button
                            type="button"
                            className="tut-shift-btn"
                            aria-label={messages.shiftColRight}
                            onClick={() => runShift('col', 1)}
                        >
                            <IconArrowRight className="tutorial-icon" />
                        </button>
                    </div>
                    {shiftCount > 0 && (
                        <button
                            type="button"
                            className="tut-reset-btn"
                            aria-label={messages.tutorialShiftReset}
                            onClick={() => {
                                setShiftState(createTutorialShiftState());
                                setSelectedIdx(8);
                                setShiftCount(0);
                                setFlashIndices(new Set());
                            }}
                        >
                            <IconRefresh className="tutorial-icon" />
                        </button>
                    )}
                </div>
                <FeedbackBanner tone={shiftCount > 0 ? FEEDBACK_OK : ''}>
                    {shiftCount > 0
                        ? messages.tutorialShiftStep2Ok.replace('{count}', String(shiftCount))
                        : messages.tutorialShiftStep2Idle}
                </FeedbackBanner>
            </>
        );
    }

    return (
        <>
            <h3 className="tut-step-heading">{messages.tutorialShiftStep3Heading}</h3>
            <TipList
                items={[
                    [messages.tutorialShiftTip1Title, messages.tutorialShiftTip1Body],
                    [messages.tutorialShiftTip2Title, messages.tutorialShiftTip2Body],
                    [messages.tutorialShiftTip3Title, messages.tutorialShiftTip3Body],
                ]}
            />
        </>
    );
}

export function LessonMultiplayer({ step, messages }) {
    const [partnerDone, setPartnerDone] = useState(false);
    const [partnerCursor, setPartnerCursor] = useState(10);
    const [hintApplied, setHintApplied] = useState(false);
    const [reactions, setReactions] = useState([]);
    const reactionSeqRef = useRef(0);
    const partnerTimerRef = useRef(null);

    const playPartnerMove = useCallback(() => {
        if (partnerTimerRef.current) clearTimeout(partnerTimerRef.current);
        setPartnerDone(false);
        setPartnerCursor(10);
        partnerTimerRef.current = setTimeout(() => {
            setPartnerDone(true);
            setPartnerCursor(22);
        }, 1100);
    }, []);

    useEffect(() => {
        if (step !== 0) return undefined;
        playPartnerMove();
        return () => {
            if (partnerTimerRef.current) clearTimeout(partnerTimerRef.current);
        };
    }, [playPartnerMove, step]);

    const sendReaction = (emoji) => {
        const id = ++reactionSeqRef.current;
        const left = 18 + Math.floor(Math.random() * 64);
        setReactions((prev) => [...prev, { id, emoji, left }]);
        setTimeout(() => {
            setReactions((prev) => prev.filter((item) => item.id !== id));
        }, 1500);
    };

    if (step === 0) {
        const cells = [...TUTORIAL_MP_BOARD];
        const owners = [...TUTORIAL_MP_OWNERS];
        if (partnerDone) {
            cells[10] = 1;
            owners[10] = 'p';
        }
        return (
            <>
                <h3 className="tut-step-heading">{messages.tutorialMultiStep1Heading}</h3>
                <p className="tut-step-copy">{messages.tutorialMultiStep1Body}</p>
                <div className="tut-legend-strip">
                    <span className="tut-legend-pill">
                        <span className="tut-legend-dot tut-legend-dot--given" />
                        {messages.tutorialMultiLegendGiven}
                    </span>
                    <span className="tut-legend-pill">
                        <span className="tut-legend-dot tut-legend-dot--user" />
                        {messages.tutorialMultiLegendYou}
                    </span>
                    <span className="tut-legend-pill">
                        <span className="tut-legend-dot tut-legend-dot--partner" />
                        {messages.tutorialMultiLegendPartner}
                    </span>
                    <span className="tut-legend-pill">
                        <span className="tut-legend-dot tut-legend-dot--hint" />
                        {messages.tutorialMultiLegendHint}
                    </span>
                </div>
                <TutorialBoard
                    size={6}
                    cells={cells}
                    ariaLabel={messages.tutorialLessonMultiTitle}
                    getCellProps={(idx) => {
                        const owner = owners[idx];
                        if (idx === partnerCursor) {
                            const ownerClass = owner === 'p' ? `${CELL_PARTNER} ` : '';
                            return { cls: `${ownerClass}tut-cell--partner-cursor`, partnerPip: true };
                        }
                        if (idx === 9) return { cls: CELL_TARGET, hintBadge: '4' };
                        if (owner === 'u') return { cls: CELL_USER };
                        if (owner === 'p') return { cls: CELL_PARTNER };
                        return { cls: CELL_GIVEN };
                    }}
                />
                <FeedbackBanner
                    tone={partnerDone ? FEEDBACK_OK : ''}
                    action={partnerDone ? (
                        <button
                            type="button"
                            className="tut-reset-btn"
                            aria-label={messages.tutorialMultiReplay}
                            onClick={playPartnerMove}
                        >
                            <IconRefresh className="tutorial-icon" />
                        </button>
                    ) : null}
                >
                    {partnerDone ? messages.tutorialMultiPartnerDone : messages.tutorialMultiPartnerWait}
                </FeedbackBanner>
            </>
        );
    }

    if (step === 1) {
        const cells = [...TUTORIAL_MP_BOARD];
        const owners = [...TUTORIAL_MP_OWNERS];
        cells[10] = 1;
        owners[10] = 'p';
        if (hintApplied) {
            cells[9] = 4;
            owners[9] = 'u';
        }
        return (
            <>
                <h3 className="tut-step-heading">{messages.tutorialMultiStep2Heading}</h3>
                <p className="tut-step-copy">{messages.tutorialMultiStep2Body}</p>
                <div className="tut-tool-row">
                    <button
                        type="button"
                        id="tut-mp-hint-btn"
                        className="tut-hint-chip"
                        disabled={hintApplied}
                        onClick={() => setHintApplied(true)}
                    >
                        {hintApplied ? 'D2 = 4' : messages.tutorialMultiHintChip}
                    </button>
                </div>
                <TutorialBoard
                    size={6}
                    cells={cells}
                    reactions={reactions}
                    ariaLabel={messages.tutorialMultiStep2Heading}
                    onCellClick={(idx) => {
                        if (idx === 9) setHintApplied(true);
                    }}
                    getCellProps={(idx) => {
                        if (idx === 9) {
                            if (hintApplied) return { cls: CELL_USER_SOLVED };
                            return { cls: CELL_TARGET, hintBadge: '4', clickable: true };
                        }
                        if (owners[idx] === 'u') return { cls: CELL_USER };
                        if (owners[idx] === 'p') return { cls: CELL_PARTNER };
                        return { cls: CELL_GIVEN };
                    }}
                />
                <div className="tut-reaction-bar" role="group" aria-label={messages.spectatorEmojiGroupLabel}>
                    {DEMO_REACTIONS.map((emoji) => (
                        <button
                            key={emoji}
                            type="button"
                            className="tut-reaction-btn"
                            aria-label={messages.spectatorReactionFallback.replace('{emoji}', emoji)}
                            onClick={() => sendReaction(emoji)}
                        >
                            {emoji}
                        </button>
                    ))}
                </div>
                <FeedbackBanner tone={hintApplied ? FEEDBACK_OK : ''}>
                    {hintApplied ? messages.tutorialMultiHintApplied : messages.tutorialMultiStep2Idle}
                </FeedbackBanner>
            </>
        );
    }

    return (
        <>
            <h3 className="tut-step-heading">{messages.tutorialMultiStep3Heading}</h3>
            <p className="tut-step-copy">{messages.tutorialMultiStep3Body}</p>
            <TipList
                items={[
                    [messages.tutorialMultiPolicy1Title, messages.tutorialMultiPolicy1Body],
                    [messages.tutorialMultiPolicy2Title, messages.tutorialMultiPolicy2Body],
                    [messages.tutorialMultiPolicy3Title, messages.tutorialMultiPolicy3Body],
                ]}
            />
        </>
    );
}
