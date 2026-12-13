import React, { useEffect, useState, useRef, useCallback } from 'react';
import { ChevronLeft, ChevronRight, FileText, Info, X, User } from 'lucide-react';
import { api } from '../utils/api';
import { formatClock } from '../utils/formatters';
import { MathText, CodeBlock } from '../components/MathText';
import { NtaBadge } from '../components/NtaBadge';

function InstructionsContent({ attempt }) {
  return (
    <div className="nta-inst-body">
      <div className="nta-inst-title">Instructions</div>
      <div className="nta-inst-subtitle">Please read the instructions carefully</div>

      <h4 className="nta-inst-section">A. General Instructions</h4>
      <ol className="nta-inst-list">
        <li>
          The clock has been set and the countdown timer at the top right corner of your screen will
          display the time remaining for you to complete the exam. When the clock runs out the exam
          ends by default — you are not required to end or submit your exam.
        </li>
        <li>
          The question palette at the right of screen shows one of the following statuses of each of
          the questions numbered:
          <div className="nta-inst-legend">
            <div className="nta-inst-legend-row">
              <NtaBadge status="not_visited" label="1" size="sm" />
              <span>You have not visited the question yet.</span>
            </div>
            <div className="nta-inst-legend-row">
              <NtaBadge status="not_answered" label="2" size="sm" />
              <span>You have not answered the question.</span>
            </div>
            <div className="nta-inst-legend-row">
              <NtaBadge status="answered" label="3" size="sm" />
              <span>You have answered the question.</span>
            </div>
            <div className="nta-inst-legend-row">
              <NtaBadge status="marked" label="4" size="sm" />
              <span>You have NOT answered the question but have marked the question for review.</span>
            </div>
            <div className="nta-inst-legend-row">
              <NtaBadge status="answered_marked" label="5" size="sm" />
              <span>You have answered the question but marked it for review.</span>
            </div>
          </div>
          <p className="nta-inst-note">
            The Marked for Review status simply acts as a reminder that you have set to look at the
            question again.{' '}
            <span className="nta-inst-red">
              If an answer is selected for a question that is Marked for Review, the answer will be
              considered in the final evaluation.
            </span>
          </p>
        </li>
      </ol>

      <h4 className="nta-inst-section">B. Navigating &amp; Answering a Question</h4>
      <ol className="nta-inst-list">
        <li>
          Click on a question number in the Question Palette to go directly to that question. Note
          that using this option does <strong>NOT</strong> save your current radio selection unless
          you click <strong>Save &amp; Next</strong> or <strong>Mark for Review &amp; Next</strong>.
        </li>
        <li>
          Click <strong>Save &amp; Next</strong> to save your answer for the current question and
          move to the next question.
        </li>
        <li>
          Click <strong>Mark for Review &amp; Next</strong> to mark the current question for review
          (saving any selected option) and move to the next question.
        </li>
        <li>
          Click <strong>Clear Response</strong> to deselect your chosen option for the current
          question.
        </li>
      </ol>

      {attempt && (
        <div className="nta-inst-meta-box">
          <div>
            <strong>Paper:</strong> {attempt.title}
          </div>
          <div>
            <strong>Total Questions:</strong> {attempt.total_questions} MCQs
          </div>
          <div>
            <strong>Duration:</strong> {Math.round(attempt.duration_seconds / 60)} Minutes
          </div>
          <div>
            <strong>Marking Scheme:</strong> +{attempt.marks_correct} for Correct,{' '}
            {attempt.marks_wrong} for Incorrect
          </div>
        </div>
      )}
    </div>
  );
}

export function ExaminationPage({ attemptId, onNavigate }) {
  const [attempt, setAttempt] = useState(null);
  const [items, setItems] = useState([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [draftOption, setDraftOption] = useState(null);
  const [timeRemaining, setTimeRemaining] = useState(5400);
  const [phase, setPhase] = useState('loading'); // loading | instructions | exam | error
  const [declared, setDeclared] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [showInstructionsModal, setShowInstructionsModal] = useState(false);
  const [showPaperModal, setShowPaperModal] = useState(false);
  const [showSubmitModal, setShowSubmitModal] = useState(false);
  const [savingText, setSavingText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  // Keep latest state in refs for wall-clock timers, sendBeacon, and auto-submit
  const itemsRef = useRef([]);
  const timeRef = useRef(5400);
  const indexRef = useRef(0);
  const draftOptionRef = useRef(null);
  const phaseRef = useRef('loading');
  const submittingRef = useRef(false);

  // Wall-clock deadline and active-question time tracking refs
  const endTimeMsRef = useRef(null);
  const questionLastTickMsRef = useRef(null);
  const questionCarryMsRef = useRef(0);
  const radioSaveTimeoutRef = useRef(null);

  itemsRef.current = items;
  timeRef.current = timeRemaining;
  indexRef.current = currentIndex;
  draftOptionRef.current = draftOption;
  phaseRef.current = phase;
  submittingRef.current = submitting;

  // Track last distinct selected option per question during session for answer_change_count
  const lastChosenRef = useRef(new Map());

  const initWallClockRefs = useCallback((remainingSeconds) => {
    const now = Date.now();
    endTimeMsRef.current = now + Math.max(0, Number(remainingSeconds) || 0) * 1000;
    questionLastTickMsRef.current = now;
    questionCarryMsRef.current = 0;
  }, []);

  const flushActiveQuestionTime = useCallback(() => {
    if (phaseRef.current !== 'exam' || submittingRef.current) return;
    const now = Date.now();
    if (questionLastTickMsRef.current === null) {
      questionLastTickMsRef.current = now;
      return;
    }

    // Do not count time past the exam deadline (e.g., if laptop slept past exam end)
    const effectiveNow =
      endTimeMsRef.current !== null ? Math.min(now, endTimeMsRef.current) : now;
    const deltaMs = Math.max(0, effectiveNow - questionLastTickMsRef.current);
    const totalMs = deltaMs + questionCarryMsRef.current;
    const wholeSeconds = Math.floor(totalMs / 1000);

    questionCarryMsRef.current = totalMs % 1000;
    questionLastTickMsRef.current = now;

    if (wholeSeconds > 0) {
      const idx = indexRef.current;
      if (itemsRef.current[idx]) {
        const nextList = itemsRef.current.map((it, i) =>
          i === idx
            ? { ...it, time_spent_seconds: (Number(it.time_spent_seconds) || 0) + wholeSeconds }
            : it
        );
        itemsRef.current = nextList;
        setItems(nextList);
      }
    }
  }, []);

  const syncRemainingFromClock = useCallback(() => {
    if (endTimeMsRef.current === null) return timeRef.current;
    const nextRemaining = Math.max(0, Math.ceil((endTimeMsRef.current - Date.now()) / 1000));
    if (nextRemaining !== timeRef.current) {
      timeRef.current = nextRemaining;
      setTimeRemaining(nextRemaining);
    }
    return nextRemaining;
  }, []);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const res = await api.getAttempt(attemptId);
        if (!active) return;
        if (res.attempt.status === 'completed') {
          onNavigate({ page: 'results', attemptId });
          return;
        }
        setAttempt(res.attempt);
        const loadedItems = res.items || [];
        loadedItems.forEach((it) => {
          if (it.selected_option) {
            lastChosenRef.current.set(it.question_id, it.selected_option);
          }
        });
        setItems(loadedItems);
        itemsRef.current = loadedItems;
        const startIdx = Math.min(
          Math.max(0, Number(res.attempt.current_index) || 0),
          Math.max(0, loadedItems.length - 1)
        );
        setCurrentIndex(startIdx);
        indexRef.current = startIdx;
        const initialDraft = loadedItems[startIdx]?.selected_option || null;
        setDraftOption(initialDraft);
        draftOptionRef.current = initialDraft;
        const initialRem = Math.max(0, Number(res.attempt.time_remaining_seconds) || 0);
        setTimeRemaining(initialRem);
        timeRef.current = initialRem;
        if (res.attempt.instructions_accepted) {
          initWallClockRefs(initialRem);
          setPhase('exam');
          phaseRef.current = 'exam';
        } else {
          setPhase('instructions');
          phaseRef.current = 'instructions';
        }
      } catch (err) {
        if (!active) return;
        setError(err.message);
        setPhase('error');
      }
    };
    load();
    return () => {
      active = false;
      if (radioSaveTimeoutRef.current) {
        clearTimeout(radioSaveTimeoutRef.current);
      }
    };
  }, [attemptId, onNavigate, initWallClockRefs]);

  const buildProgressPayload = useCallback(
    (statusOverride = 'in_progress', accepted = true) => {
      flushActiveQuestionTime();
      const rem = syncRemainingFromClock();
      return {
        status: statusOverride,
        timeRemainingSeconds: rem,
        currentIndex: indexRef.current,
        instructionsAccepted: accepted,
        answers: itemsRef.current.map((it) => ({
          question_id: it.question_id,
          selected_option: it.selected_option,
          first_selected_option: it.first_selected_option,
          palette_status: it.palette_status,
          time_spent_seconds: it.time_spent_seconds,
          visit_count: it.visit_count,
          answer_change_count: it.answer_change_count
        }))
      };
    },
    [flushActiveQuestionTime, syncRemainingFromClock]
  );

  const persistProgress = useCallback(
    async (statusOverride = 'in_progress', showIndicator = false) => {
      if (phaseRef.current !== 'exam' || submittingRef.current) return;
      try {
        if (showIndicator) setSavingText('Saving...');
        await api.saveProgress(attemptId, buildProgressPayload(statusOverride, true));
        if (showIndicator) {
          setSavingText('Saved');
          setTimeout(() => setSavingText(''), 1500);
        }
      } catch (_) {
        if (showIndicator) setSavingText('Save pending');
      }
    },
    [attemptId, buildProgressPayload]
  );

  const finalizeSubmit = useCallback(
    async (commitCurrentDraft = false) => {
      if (submittingRef.current) return;
      flushActiveQuestionTime();
      const rem = syncRemainingFromClock();
      setSubmitting(true);
      submittingRef.current = true;

      let finalItems = itemsRef.current;
      const currentDraft = draftOptionRef.current;
      if (commitCurrentDraft && currentDraft) {
        const idx = indexRef.current;
        finalItems = itemsRef.current.map((it, i) => {
          if (i !== idx) return it;
          const nextStatus =
            it.palette_status === 'marked' || it.palette_status === 'answered_marked'
              ? 'answered_marked'
              : 'answered';
          return {
            ...it,
            selected_option: currentDraft,
            first_selected_option: it.first_selected_option || currentDraft,
            palette_status: nextStatus
          };
        });
      }

      try {
        await api.submitAttempt(attemptId, {
          timeRemainingSeconds: rem,
          answers: finalItems.map((it) => ({
            question_id: it.question_id,
            selected_option: it.selected_option,
            first_selected_option: it.first_selected_option,
            palette_status: it.palette_status,
            time_spent_seconds: it.time_spent_seconds,
            visit_count: it.visit_count,
            answer_change_count: it.answer_change_count
          }))
        });
        onNavigate({ page: 'results', attemptId });
      } catch (err) {
        setSubmitting(false);
        submittingRef.current = false;
        setError(`Submission failed: ${err.message}`);
      }
    },
    [attemptId, onNavigate, flushActiveQuestionTime, syncRemainingFromClock]
  );

  // Wall-clock exam countdown + active per-question time tracker (zero drift, immune to option clicks)
  useEffect(() => {
    if (phase !== 'exam') return;
    if (endTimeMsRef.current === null) {
      initWallClockRefs(timeRef.current);
    }

    const tick = () => {
      if (submittingRef.current) return;
      flushActiveQuestionTime();
      const rem = syncRemainingFromClock();
      if (rem <= 0) {
        finalizeSubmit(true);
      }
    };

    const timer = setInterval(tick, 250);
    window.addEventListener('focus', tick);

    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', tick);
    };
  }, [phase, initWallClockRefs, flushActiveQuestionTime, syncRemainingFromClock, finalizeSubmit]);

  // Periodic auto-save every 5 seconds + immediate beacon on tab hide / pagehide / beforeunload
  useEffect(() => {
    if (phase !== 'exam') return;
    const autoSave = setInterval(() => {
      persistProgress('in_progress', false);
    }, 5000);

    const sendBeaconSnapshot = () => {
      if (phaseRef.current !== 'exam' || submittingRef.current) return;
      try {
        const payload = JSON.stringify(buildProgressPayload('in_progress', true));
        const blob = new Blob([payload], { type: 'application/json' });
        navigator.sendBeacon(`/api/attempts/${attemptId}/progress`, blob);
      } catch (_) {
        // ignore
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        sendBeaconSnapshot();
      } else if (document.visibilityState === 'visible') {
        flushActiveQuestionTime();
        syncRemainingFromClock();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', sendBeaconSnapshot);
    window.addEventListener('beforeunload', sendBeaconSnapshot);
    return () => {
      clearInterval(autoSave);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', sendBeaconSnapshot);
      window.removeEventListener('beforeunload', sendBeaconSnapshot);
    };
  }, [phase, attemptId, persistProgress, buildProgressPayload, flushActiveQuestionTime, syncRemainingFromClock]);

  const handleBeginExam = async () => {
    initWallClockRefs(timeRef.current);
    setPhase('exam');
    phaseRef.current = 'exam';
    try {
      await api.saveProgress(attemptId, buildProgressPayload('in_progress', true));
    } catch (_) {
      // non-fatal
    }
  };

  const goToQuestion = (targetIdx, updatedList = null) => {
    flushActiveQuestionTime();
    questionCarryMsRef.current = 0;
    questionLastTickMsRef.current = Date.now();

    const base = updatedList || itemsRef.current;
    if (targetIdx < 0 || targetIdx >= base.length) return;

    const nextList = base.map((it, i) => {
      if (i !== targetIdx) return it;
      return {
        ...it,
        palette_status: it.palette_status === 'not_visited' ? 'not_answered' : it.palette_status,
        visit_count: (Number(it.visit_count) || 0) + 1
      };
    });

    setItems(nextList);
    itemsRef.current = nextList;
    setCurrentIndex(targetIdx);
    indexRef.current = targetIdx;
    const nextDraft = nextList[targetIdx]?.selected_option || null;
    setDraftOption(nextDraft);
    draftOptionRef.current = nextDraft;
    persistProgress('in_progress', false);
  };

  const handleSelectRadio = (optKey) => {
    setDraftOption(optKey);
    draftOptionRef.current = optKey;
    const current = itemsRef.current[currentIndex];
    if (!current) return;

    const qId = current.question_id;
    const prevChosen = lastChosenRef.current.get(qId) || null;
    const isChange = prevChosen !== null && prevChosen !== optKey;
    lastChosenRef.current.set(qId, optKey);

    const nextList = itemsRef.current.map((it, i) => {
      if (i !== currentIndex) return it;
      return {
        ...it,
        first_selected_option: it.first_selected_option || optKey,
        answer_change_count: (Number(it.answer_change_count) || 0) + (isChange ? 1 : 0)
      };
    });
    itemsRef.current = nextList;
    setItems(nextList);

    if (radioSaveTimeoutRef.current) {
      clearTimeout(radioSaveTimeoutRef.current);
    }
    radioSaveTimeoutRef.current = setTimeout(() => {
      persistProgress('in_progress', false);
    }, 400);
  };

  const handleSaveAndNext = () => {
    const idx = currentIndex;
    const nextList = itemsRef.current.map((it, i) => {
      if (i !== idx) return it;
      if (draftOption) {
        return {
          ...it,
          selected_option: draftOption,
          first_selected_option: it.first_selected_option || draftOption,
          palette_status: 'answered'
        };
      }
      return {
        ...it,
        selected_option: null,
        palette_status: 'not_answered'
      };
    });

    setItems(nextList);
    itemsRef.current = nextList;

    if (idx + 1 < nextList.length) {
      goToQuestion(idx + 1, nextList);
    } else {
      persistProgress('in_progress', true);
    }
  };

  const handleMarkForReviewAndNext = () => {
    const idx = currentIndex;
    const nextList = itemsRef.current.map((it, i) => {
      if (i !== idx) return it;
      if (draftOption) {
        return {
          ...it,
          selected_option: draftOption,
          first_selected_option: it.first_selected_option || draftOption,
          palette_status: 'answered_marked'
        };
      }
      return {
        ...it,
        selected_option: null,
        palette_status: 'marked'
      };
    });

    setItems(nextList);
    itemsRef.current = nextList;

    if (idx + 1 < nextList.length) {
      goToQuestion(idx + 1, nextList);
    } else {
      persistProgress('in_progress', true);
    }
  };

  const handleClearResponse = () => {
    setDraftOption(null);
    draftOptionRef.current = null;
    const idx = currentIndex;
    const nextList = itemsRef.current.map((it, i) => {
      if (i !== idx) return it;
      return {
        ...it,
        selected_option: null,
        palette_status: 'not_answered'
      };
    });
    setItems(nextList);
    itemsRef.current = nextList;
    persistProgress('in_progress', true);
  };

  const handleSaveForLater = async () => {
    try {
      setSavingText('Saving...');
      await api.saveProgress(attemptId, buildProgressPayload('saved_for_later', true));
      onNavigate({ page: 'home' });
    } catch (err) {
      setError(`Could not save progress: ${err.message}`);
    }
  };

  if (phase === 'loading') {
    return <div className="nta-loading">Loading examination paper...</div>;
  }

  if (phase === 'error') {
    return (
      <div className="page-container">
        <div className="alert-error">{error || 'Unable to load examination.'}</div>
        <button type="button" className="btn-secondary mt-14" onClick={() => onNavigate({ page: 'home' })}>
          Back to Home
        </button>
      </div>
    );
  }

  // ---------- PRE-EXAM NTA INSTRUCTIONS SCREEN ----------
  if (phase === 'instructions') {
    return (
      <div className="nta-inst-page">
        <div className="nta-topbar">
          <div className="nta-topbar-title">Examnexa — SCQP09 ({attempt?.title})</div>
          <button
            type="button"
            className="nta-topbar-btn"
            onClick={() => onNavigate({ page: 'home' })}
          >
            Back to Home
          </button>
        </div>

        <div className="nta-inst-card">
          <InstructionsContent attempt={attempt} />
          <div className="nta-inst-footer">
            <label className="nta-inst-declaration">
              <input
                type="checkbox"
                checked={declared}
                onChange={(e) => setDeclared(e.target.checked)}
              />
              <span>
                I have read and understood the instructions. I agree to begin this CUET PG SCQP09
                practice examination.
              </span>
            </label>
            <div className="nta-inst-actions">
              <button
                type="button"
                className="nta-btn-gray"
                onClick={() => onNavigate({ page: 'home' })}
              >
                Cancel
              </button>
              <button
                type="button"
                className="nta-btn-blue"
                disabled={!declared}
                onClick={handleBeginExam}
              >
                I am ready to begin
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ---------- ACTIVE NTA EXAM DESK ----------
  const currentQ = items[currentIndex];
  const counts = {
    answered: 0,
    not_answered: 0,
    marked: 0,
    not_visited: 0,
    answered_marked: 0
  };
  items.forEach((it) => {
    if (counts[it.palette_status] !== undefined) {
      counts[it.palette_status] += 1;
    }
  });

  const hasUnsavedDraft =
    draftOption !== null &&
    (draftOption !== currentQ?.selected_option ||
      (currentQ?.palette_status !== 'answered' && currentQ?.palette_status !== 'answered_marked'));

  return (
    <div className="nta-exam-root">
      {/* Top Dark Bar */}
      <header className="nta-topbar">
        <div className="nta-topbar-title">
          SCQP09 — {attempt?.title}
        </div>
        <div className="nta-topbar-right">
          <button
            type="button"
            className="nta-topbar-btn"
            onClick={() => setShowPaperModal(true)}
          >
            <span className="nta-dot-green">
              <FileText size={11} />
            </span>
            Question Paper
          </button>
          <button
            type="button"
            className="nta-topbar-btn"
            onClick={() => setShowInstructionsModal(true)}
          >
            <span className="nta-dot-blue">
              <Info size={11} />
            </span>
            Instructions
          </button>
        </div>
      </header>

      {/* Main Split Body */}
      <div className="nta-body-split">
        {/* Left Exam Pane */}
        <div className="nta-left-pane">
          {/* Section Bar 1 */}
          <div className="nta-section-strip">
            <span className="nta-arrow-muted">
              <ChevronLeft size={16} />
            </span>
            <div className="nta-section-pill">
              <span>SCQP09</span>
              <span className="nta-pill-info" title={`Answered: ${counts.answered + counts.answered_marked} / ${items.length}`}>
                i
              </span>
            </div>
            <span className="nta-arrow-muted ml-auto">
              <ChevronRight size={16} />
            </span>
          </div>

          {/* Question Type & Countdown Timer Strip */}
          <div className="nta-meta-strip">
            <span className="nta-qtype">Question Type : MCQ</span>
            <div className="nta-timer-wrap">
              <span>Time Left: </span>
              <span className={`nta-timer-clock ${timeRemaining <= 300 ? 'nta-timer-urgent' : ''}`}>
                {formatClock(timeRemaining)}
              </span>
            </div>
          </div>

          {/* Section Sub-Strip (authentic NTA double strip) */}
          <div className="nta-section-strip nta-section-strip-sm">
            <span className="nta-arrow-muted">
              <ChevronLeft size={15} />
            </span>
            <div className="nta-section-pill nta-section-pill-sm">
              <span>SCQP09</span>
              <span className="nta-pill-info">i</span>
            </div>
            <span className="nta-arrow-muted ml-auto">
              <ChevronRight size={15} />
            </span>
          </div>

          {/* Question No Blue Bar (NO language selector!) */}
          <div className="nta-qno-bar">
            <span>Question No.{currentIndex + 1}</span>
            {savingText && <span className="nta-save-indicator">{savingText}</span>}
          </div>

          {/* Scrollable Question & Options */}
          <div className="nta-q-scroll">
            {currentQ && (
              <>
                <div className="nta-q-text">
                  <MathText text={currentQ.question_text} />
                </div>
                <CodeBlock code={currentQ.code_snippet} />

                <div className="nta-options-list">
                  {['A', 'B', 'C', 'D'].map((optKey) => {
                    const optText = currentQ[`option_${optKey.toLowerCase()}`];
                    const checked = draftOption === optKey;
                    return (
                      <label
                        key={optKey}
                        className={`nta-option-row ${checked ? 'nta-option-selected' : ''}`}
                      >
                        <input
                          type="radio"
                          name={`q-${currentQ.question_id}`}
                          checked={checked}
                          onChange={() => handleSelectRadio(optKey)}
                        />
                        <span className="nta-option-text">
                          <MathText text={optText} />
                        </span>
                      </label>
                    );
                  })}
                </div>

                {hasUnsavedDraft && (
                  <div className="nta-draft-hint">
                    Option <strong>{draftOption}</strong> selected — click{' '}
                    <strong>Save &amp; Next</strong> or <strong>Mark for Review &amp; Next</strong>{' '}
                    to save your response.
                  </div>
                )}
              </>
            )}
          </div>

          {/* Bottom Action Bar */}
          <div className="nta-bottom-bar">
            <div className="nta-bottom-left">
              <button
                type="button"
                className="nta-btn-gray"
                onClick={handleMarkForReviewAndNext}
              >
                Mark for Review &amp; Next
              </button>
              <button
                type="button"
                className="nta-btn-gray"
                onClick={handleClearResponse}
              >
                Clear Response
              </button>
            </div>
            <button
              type="button"
              className="nta-btn-blue"
              onClick={handleSaveAndNext}
            >
              Save &amp; Next
            </button>
          </div>
        </div>

        {/* Collapse Sidebar Toggle Tab */}
        <button
          type="button"
          className="nta-collapse-tab"
          onClick={() => setSidebarOpen((o) => !o)}
          title={sidebarOpen ? 'Hide Question Palette' : 'Show Question Palette'}
        >
          {sidebarOpen ? <ChevronRight size={14} /> : <ChevronLeft size={14} />}
        </button>

        {/* Right Sidebar Palette */}
        {sidebarOpen && (
          <aside className="nta-right-sidebar">
            {/* Candidate Avatar */}
            <div className="nta-profile-box">
              <div className="nta-avatar-circle">
                <User size={34} color="#ffffff" strokeWidth={1.8} />
              </div>
              <div className="nta-candidate-meta">
                <div className="nta-candidate-name">SCQP09 Candidate</div>
                <div className="nta-candidate-sub">Examnexa CBT</div>
              </div>
            </div>

            {/* 5-Status Live Legend */}
            <div className="nta-legend-box">
              <div className="nta-legend-item">
                <NtaBadge status="answered" label={counts.answered} size="sm" />
                <span>Answered</span>
              </div>
              <div className="nta-legend-item">
                <NtaBadge status="not_answered" label={counts.not_answered} size="sm" />
                <span>Not Answered</span>
              </div>
              <div className="nta-legend-item">
                <NtaBadge status="marked" label={counts.marked} size="sm" />
                <span>Marked</span>
              </div>
              <div className="nta-legend-item">
                <NtaBadge status="not_visited" label={counts.not_visited} size="sm" />
                <span>Not Visited</span>
              </div>
              <div className="nta-legend-item nta-legend-wide">
                <NtaBadge status="answered_marked" label={counts.answered_marked} size="sm" />
                <span>Answered &amp; Mark for Review</span>
              </div>
            </div>

            {/* Blue Palette Section Header */}
            <div className="nta-palette-header">SCQP09</div>

            {/* Ice-Blue Question Grid */}
            <div className="nta-palette-body">
              <div className="nta-palette-title">Choose a Question</div>
              <div className="nta-palette-grid">
                {items.map((it, idx) => (
                  <NtaBadge
                    key={it.question_id}
                    status={it.palette_status}
                    label={idx + 1}
                    size="md"
                    active={idx === currentIndex}
                    onClick={() => goToQuestion(idx)}
                    title={`Question ${idx + 1} (${it.palette_status.replace('_', ' ')})`}
                  />
                ))}
              </div>
            </div>

            {/* Bottom Sidebar Actions */}
            <div className="nta-sidebar-footer">
              <button
                type="button"
                className="nta-btn-gray"
                onClick={handleSaveForLater}
              >
                Save For Later
              </button>
              <button
                type="button"
                className="nta-btn-submit"
                onClick={() => setShowSubmitModal(true)}
              >
                Submit
              </button>
            </div>
          </aside>
        )}
      </div>

      {/* Instructions Modal */}
      {showInstructionsModal && (
        <div className="modal-backdrop" onClick={() => setShowInstructionsModal(false)}>
          <div className="modal-card modal-lg" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Examination Instructions</h3>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setShowInstructionsModal(false)}
              >
                <X size={18} />
              </button>
            </div>
            <div className="modal-body">
              <InstructionsContent attempt={attempt} />
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="nta-btn-blue"
                onClick={() => setShowInstructionsModal(false)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Question Paper Modal (No answers shown!) */}
      {showPaperModal && (
        <div className="modal-backdrop" onClick={() => setShowPaperModal(false)}>
          <div className="modal-card modal-lg" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Question Paper — {attempt?.title}</h3>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setShowPaperModal(false)}
              >
                <X size={18} />
              </button>
            </div>
            <div className="modal-body nta-paper-list">
              {items.map((q, idx) => (
                <div key={q.question_id} className="nta-paper-item">
                  <div className="nta-paper-qhead">
                    <strong>Question {idx + 1}:</strong>
                    <button
                      type="button"
                      className="btn-ghost-sm"
                      onClick={() => {
                        setShowPaperModal(false);
                        goToQuestion(idx);
                      }}
                    >
                      Jump to Q.{idx + 1}
                    </button>
                  </div>
                  <div className="nta-paper-qtext">
                    <MathText text={q.question_text} />
                    <CodeBlock code={q.code_snippet} />
                  </div>
                  <ol className="nta-paper-opts" type="A">
                    <li><MathText text={q.option_a} /></li>
                    <li><MathText text={q.option_b} /></li>
                    <li><MathText text={q.option_c} /></li>
                    <li><MathText text={q.option_d} /></li>
                  </ol>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Exam Summary Submit Confirmation Modal */}
      {showSubmitModal && (
        <div className="modal-backdrop" onClick={() => !submitting && setShowSubmitModal(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>Exam Summary — Confirm Submission</h3>
              <button
                type="button"
                className="icon-btn"
                onClick={() => !submitting && setShowSubmitModal(false)}
              >
                <X size={18} />
              </button>
            </div>
            <div className="modal-body">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Section</th>
                    <th>Total</th>
                    <th>Answered</th>
                    <th>Not Answered</th>
                    <th>Marked</th>
                    <th>Ans &amp; Marked</th>
                    <th>Not Visited</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td><strong>SCQP09</strong></td>
                    <td>{items.length}</td>
                    <td className="text-green"><strong>{counts.answered}</strong></td>
                    <td className="text-red"><strong>{counts.not_answered}</strong></td>
                    <td className="text-purple"><strong>{counts.marked}</strong></td>
                    <td className="text-purple"><strong>{counts.answered_marked}</strong></td>
                    <td>{counts.not_visited}</td>
                  </tr>
                </tbody>
              </table>

              <p className="muted-sm mt-14">
                Total responses evaluated for scoring:{' '}
                <strong>{counts.answered + counts.answered_marked}</strong> of {items.length}{' '}
                (includes both <em>Answered</em> and <em>Answered &amp; Marked for Review</em>).
              </p>

              {hasUnsavedDraft && (
                <div className="alert-warn mt-12">
                  You selected option <strong>{draftOption}</strong> on Question{' '}
                  <strong>{currentIndex + 1}</strong> without clicking Save &amp; Next. You can
                  include it using <strong>Save Q.{currentIndex + 1} &amp; Submit</strong> below.
                </div>
              )}

              <div className="modal-footer">
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={submitting}
                  onClick={() => setShowSubmitModal(false)}
                >
                  Return to Exam
                </button>
                {hasUnsavedDraft && (
                  <button
                    type="button"
                    className="btn-primary"
                    disabled={submitting}
                    onClick={() => finalizeSubmit(true)}
                  >
                    {submitting ? 'Submitting...' : `Save Q.${currentIndex + 1} & Submit`}
                  </button>
                )}
                <button
                  type="button"
                  className={hasUnsavedDraft ? 'btn-secondary' : 'btn-primary'}
                  disabled={submitting}
                  onClick={() => finalizeSubmit(false)}
                >
                  {submitting ? 'Submitting...' : 'Submit Exam'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
