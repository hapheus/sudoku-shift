import React, { useEffect, useRef, useState } from 'react';
import { CORE_LESSON_IDS } from '../services/tutorial-progress.js';
import enMessages from '../locales/en.json';
import {
    IconArrowLeft,
    IconArrowRight,
    IconCheck,
    IconChevronRight,
    IconLightbulb,
    IconShiftArrows,
    IconUsers,
} from './AppIcons.jsx';
import { DialogCard } from './DialogCard.jsx';
import {
    LessonMultiplayer,
    LessonShift,
    LessonSudoku6,
    LessonSudoku9,
} from './TutorialLessons.jsx';
import { TutorialStrategiesView } from './TutorialStrategiesView.jsx';
import { VariantGridIcon } from './VariantSelector.jsx';

const LESSON_STEP_COUNTS = {
    s6: 3,
    s9: 4,
    shift: 3,
    multi: 3,
};

const LESSON_META = {
    s6: { titleKey: 'tutorialLessonS6Title', shortKey: 'tutorialLessonS6Title', descKey: 'tutorialLessonS6Desc', timeKey: 'tutorialLessonS6Time' },
    s9: { titleKey: 'tutorialLessonS9Title', shortKey: 'tutorialLessonS9Title', descKey: 'tutorialLessonS9Desc', timeKey: 'tutorialLessonS9Time' },
    shift: { titleKey: 'tutorialLessonShiftTitle', shortKey: 'tutorialLessonShiftShort', descKey: 'tutorialLessonShiftDesc', timeKey: 'tutorialLessonShiftTime' },
    multi: { titleKey: 'tutorialLessonMultiTitle', shortKey: 'tutorialLessonMultiShort', descKey: 'tutorialLessonMultiDesc', timeKey: 'tutorialLessonMultiTime' },
};

function LessonCardIcon({ lessonId }) {
    if (lessonId === 's6') return <VariantGridIcon variant="2x3" />;
    if (lessonId === 's9') return <VariantGridIcon variant="3x3" />;
    if (lessonId === 'shift') return <IconShiftArrows className="tutorial-icon" />;
    return <IconUsers className="tutorial-icon" />;
}

function HubLessonCard({ lessonId, completed, messages, onSelect }) {
    const meta = LESSON_META[lessonId];
    const iconTone = lessonId === 'multi' ? ' tut-lesson-card__icon--iris' : '';

    return (
        <button
            type="button"
            className="tut-lesson-card"
            data-lesson-id={lessonId}
            onClick={() => onSelect(lessonId)}
        >
            <span className={`tut-lesson-card__icon${iconTone}`}>
                <LessonCardIcon lessonId={lessonId} />
            </span>
            <span className="tut-lesson-card__meta">
                <span className="tut-lesson-card__title">{messages[meta.titleKey]}</span>
                <span className="tut-lesson-card__desc">{messages[meta.descKey]}</span>
            </span>
            <span className="tut-lesson-card__right">
                {completed ? (
                    <span className="tut-done-badge" aria-label={messages.tutorialDoneBadge}>
                        <IconCheck className="tutorial-icon tutorial-icon--sm" />
                    </span>
                ) : (
                    <span className="tut-lesson-card__time">{messages[meta.timeKey]}</span>
                )}
                <IconChevronRight className="tutorial-icon tutorial-icon--sm" />
            </span>
        </button>
    );
}

function TutorialHub({ completedSet, messages, onSelectLesson, onOpenStrategies }) {
    return (
        <div className="tut-hub">
            <p className="tut-step-copy">{messages.tutorialHubIntro}</p>

            <div className="tut-hub-group">
                <span className="tut-hub-group__label">{messages.tutorialAreaSudoku}</span>
                <HubLessonCard lessonId="s6" completed={completedSet.has('s6')} messages={messages} onSelect={onSelectLesson} />
                <HubLessonCard lessonId="s9" completed={completedSet.has('s9')} messages={messages} onSelect={onSelectLesson} />
            </div>

            <div className="tut-hub-group">
                <span className="tut-hub-group__label">{messages.tutorialAreaShift}</span>
                <HubLessonCard lessonId="shift" completed={completedSet.has('shift')} messages={messages} onSelect={onSelectLesson} />
            </div>

            <div className="tut-hub-group">
                <span className="tut-hub-group__label">{messages.tutorialAreaMulti}</span>
                <HubLessonCard lessonId="multi" completed={completedSet.has('multi')} messages={messages} onSelect={onSelectLesson} />
            </div>

            <div className="tut-hub-group tut-hub-group--optional">
                <span className="tut-hub-group__label">{messages.tutorialAreaOptional}</span>
                <button
                    type="button"
                    id="tut-open-strategies-btn"
                    className="tut-lesson-card tut-lesson-card--optional"
                    onClick={onOpenStrategies}
                >
                    <span className="tut-lesson-card__icon tut-lesson-card__icon--amber">
                        <IconLightbulb className="tutorial-icon" />
                    </span>
                    <span className="tut-lesson-card__meta">
                        <span className="tut-lesson-card__title">{messages.tutorialStrategiesTitle}</span>
                        <span className="tut-lesson-card__desc">{messages.tutorialStrategiesDesc}</span>
                    </span>
                    <span className="tut-lesson-card__right">
                        <IconChevronRight className="tutorial-icon tutorial-icon--sm" />
                    </span>
                </button>
            </div>
        </div>
    );
}

function renderActiveLesson(view, step, messages) {
    if (view === 's6') return <LessonSudoku6 step={step} messages={messages} />;
    if (view === 's9') return <LessonSudoku9 step={step} messages={messages} />;
    if (view === 'shift') return <LessonShift step={step} messages={messages} />;
    if (view === 'multi') return <LessonMultiplayer step={step} messages={messages} />;
    return null;
}

export function TutorialDialog({
    isOpen,
    onClose,
    panel = false,
    completedLessons = [],
    onCompleteLesson = () => {},
    returnFocusRef = null,
    messages = enMessages,
}) {
    const [view, setView] = useState('hub'); // 'hub' | 's6' | 's9' | 'shift' | 'multi' | 'strategies'
    const [step, setStep] = useState(0);
    const [selectedStrategyId, setSelectedStrategyId] = useState(null);
    const subbarBackRef = useRef(null);
    const bodyAnchorRef = useRef(null);

    useEffect(() => {
        if (!isOpen) {
            setView('hub');
            setStep(0);
            setSelectedStrategyId(null);
        }
    }, [isOpen]);

    useEffect(() => {
        if (!isOpen) return;
        const bodyEl = bodyAnchorRef.current?.closest('.dialog-card__body');
        if (bodyEl) bodyEl.scrollTop = 0;
        const active = document.activeElement;
        if (!active || active === document.body) {
            if (view !== 'hub' && subbarBackRef.current) {
                subbarBackRef.current.focus();
            }
        }
    }, [isOpen, view, step, selectedStrategyId]);

    if (!isOpen) return null;

    const completedSet = new Set(completedLessons);
    const isCoreLesson = CORE_LESSON_IDS.includes(view);
    const totalSteps = isCoreLesson ? LESSON_STEP_COUNTS[view] : 0;
    const isLastStep = isCoreLesson && step === totalSteps - 1;
    const nextTrackIndex = isCoreLesson ? CORE_LESSON_IDS.indexOf(view) + 1 : -1;
    const nextLessonId = nextTrackIndex > 0 && nextTrackIndex < CORE_LESSON_IDS.length
        ? CORE_LESSON_IDS[nextTrackIndex]
        : null;

    let dialogTitle = messages.tutorialTitle;
    if (isCoreLesson) dialogTitle = messages[LESSON_META[view].titleKey];
    if (view === 'strategies') {
        dialogTitle = selectedStrategyId
            ? messages[`strat_${selectedStrategyId}_title`]
            : messages.tutorialStrategiesTitle;
    }

    const openLesson = (lessonId) => {
        setSelectedStrategyId(null);
        setView(lessonId);
        setStep(0);
    };

    const handleSubbarBack = () => {
        if (view === 'strategies' && selectedStrategyId) {
            setSelectedStrategyId(null);
            return;
        }
        setSelectedStrategyId(null);
        setView('hub');
        setStep(0);
    };

    const handlePrev = () => {
        if (step <= 0) {
            setView('hub');
            setStep(0);
        } else {
            setStep((prev) => prev - 1);
        }
    };

    const handleNext = () => {
        if (step < totalSteps - 1) {
            setStep((prev) => prev + 1);
            return;
        }
        onCompleteLesson(view);
        if (nextLessonId) {
            openLesson(nextLessonId);
        } else {
            setView('hub');
            setStep(0);
        }
    };

    let nextButtonLabel = messages.tutorialNextStep;
    if (isLastStep && nextLessonId) {
        const shortTitle = messages[LESSON_META[nextLessonId].shortKey]
            || messages[LESSON_META[nextLessonId].titleKey];
        nextButtonLabel = messages.tutorialNextLesson.replace('{title}', shortTitle);
    } else if (isLastStep) {
        nextButtonLabel = messages.tutorialFinishTrack;
    }

    const subbarBackLabel = view === 'strategies' && selectedStrategyId
        ? messages.tutorialStratBackList
        : messages.tutorialBackToTopics;

    const stepSrLabel = isCoreLesson
        ? (messages.tutorialStepProgress || 'Step {current} of {total}')
            .replace('{current}', String(step + 1))
            .replace('{total}', String(totalSteps))
        : '';

    return (
        <DialogCard
            id="tutorial-dialog"
            title={dialogTitle}
            closeLabel={messages.closeLabel}
            onClose={onClose}
            panel={panel}
            returnFocusRef={returnFocusRef}
        >
            <div ref={bodyAnchorRef} className="tut-dialog-inner">
                {view !== 'hub' && (
                    <div className="tut-subbar">
                        <button
                            ref={subbarBackRef}
                            type="button"
                            id={view === 'strategies' && selectedStrategyId ? 'tut-strat-back-list' : 'tut-back-topics'}
                            className="tut-subbar__back"
                            onClick={handleSubbarBack}
                        >
                            <IconArrowLeft className="tutorial-icon tutorial-icon--sm" />
                            <span>{subbarBackLabel}</span>
                        </button>
                        {isCoreLesson && (
                            <>
                                <span className="sr-only" aria-live="polite">{stepSrLabel}</span>
                                <div className="tut-step-dots" aria-hidden="true">
                                    {Array.from({ length: totalSteps }, (_, idx) => {
                                        let dotClass = 'tut-step-dot';
                                        if (idx < step) dotClass += ' tut-step-dot--done';
                                        else if (idx === step) dotClass += ' tut-step-dot--active';
                                        return <span key={idx} className={dotClass} />;
                                    })}
                                </div>
                            </>
                        )}
                    </div>
                )}

                {view === 'hub' && (
                    <TutorialHub
                        completedSet={completedSet}
                        messages={messages}
                        onSelectLesson={openLesson}
                        onOpenStrategies={() => {
                            setSelectedStrategyId(null);
                            setView('strategies');
                        }}
                    />
                )}

                {isCoreLesson && (
                    <div className="tut-lesson-body">
                        {renderActiveLesson(view, step, messages)}
                        <div className="tut-step-footer">
                            <button
                                type="button"
                                className="btn-secondary tut-step-footer__back"
                                onClick={handlePrev}
                            >
                                <IconArrowLeft className="tutorial-icon tutorial-icon--sm" />
                                <span>{messages.tutorialPrevStep}</span>
                            </button>
                            <button
                                type="button"
                                className="btn-primary tut-step-footer__next"
                                onClick={handleNext}
                            >
                                <span>{nextButtonLabel}</span>
                                <IconArrowRight className="tutorial-icon tutorial-icon--sm" />
                            </button>
                        </div>
                    </div>
                )}

                {view === 'strategies' && (
                    <div className="tut-lesson-body">
                        <TutorialStrategiesView
                            selectedStrategyId={selectedStrategyId}
                            onSelectStrategy={setSelectedStrategyId}
                            messages={messages}
                        />
                    </div>
                )}
            </div>
        </DialogCard>
    );
}
