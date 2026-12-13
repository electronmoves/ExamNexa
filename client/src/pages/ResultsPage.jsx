import React, { useEffect, useState, useCallback } from 'react';
import {
  ArrowLeft,
  RotateCcw,
  Flag,
  Edit3,
  BarChart3,
  CheckCircle2,
  XCircle,
  MinusCircle,
  AlertTriangle,
  Clock
} from 'lucide-react';
import { api } from '../utils/api';
import {
  formatDurationCompact,
  formatDateTime,
  formatTransitionLabel
} from '../utils/formatters';
import { MathText, CodeBlock } from '../components/MathText';
import { EditQuestionModal } from '../components/EditQuestionModal';

export function ResultsPage({ attemptId, onNavigate }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [filter, setFilter] = useState('all');
  const [editingQuestion, setEditingQuestion] = useState(null);
  const [retrying, setRetrying] = useState(false);

  const loadResults = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.getAttempt(attemptId);
      if (res.attempt.status !== 'completed') {
        onNavigate({ page: 'exam', attemptId });
        return;
      }
      setData(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [attemptId, onNavigate]);

  useEffect(() => {
    loadResults();
  }, [loadResults]);

  const handleRetryWrongAndUnattempted = async () => {
    if (!data?.items) return;
    const targetIds = data.items
      .filter((it) => it.is_correct !== 1)
      .map((it) => it.question_id);

    if (targetIds.length === 0) {
      setNotice('Every question in this test was answered correctly!');
      return;
    }

    setRetrying(true);
    try {
      const durationMins = Math.max(5, Math.round((targetIds.length / 75) * 90));
      const res = await api.createAttempt({
        questionIds: targetIds,
        title: `Retry Wrong & Skipped — ${data.attempt.title}`,
        mode: 'wrong_retry',
        questionCount: targetIds.length,
        durationMinutes: durationMins,
        marksCorrect: data.attempt.marks_correct,
        marksWrong: data.attempt.marks_wrong,
        shuffle: false
      });
      onNavigate({ page: 'exam', attemptId: res.attemptId });
    } catch (err) {
      setError(err.message);
    } finally {
      setRetrying(false);
    }
  };

  if (loading) {
    return <div className="page-container"><div className="empty-card">Loading examination results...</div></div>;
  }

  if (error || !data) {
    return (
      <div className="page-container">
        <div className="alert-error">{error || 'Results not found.'}</div>
        <button type="button" className="btn-secondary mt-14" onClick={() => onNavigate({ page: 'home' })}>
          Back to Home
        </button>
      </div>
    );
  }

  const { attempt, items, breakdown } = data;
  const wrongAndSkippedCount = items.filter((it) => it.is_correct !== 1).length;

  const filteredItems = items.filter((it) => {
    switch (filter) {
      case 'incorrect':
        return it.is_evaluated === 1 && it.is_correct === 0;
      case 'correct':
        return it.is_correct === 1;
      case 'skipped':
        return it.is_evaluated === 0;
      case 'marked':
        return it.palette_status === 'marked' || it.palette_status === 'answered_marked';
      case 'r2w':
        return it.answer_transition === 'right_to_wrong';
      case 'slow':
        return Number(it.time_spent_seconds || 0) >= 90;
      case 'flagged':
        return Boolean(it.is_flagged);
      default:
        return true;
    }
  });

  return (
    <div className="page-container">
      {/* Header */}
      <div className="page-header-row">
        <div>
          <div className="breadcrumb-row">
            <button
              type="button"
              className="btn-ghost-sm"
              onClick={() => onNavigate({ page: 'home' })}
            >
              <ArrowLeft size={14} />
              Home
            </button>
            <span className="muted-sm">Completed {formatDateTime(attempt.completed_at)}</span>
          </div>
          <h1 className="page-title">{attempt.title}</h1>
        </div>
        <div className="header-actions">
          {wrongAndSkippedCount > 0 && (
            <button
              type="button"
              className="btn-primary"
              disabled={retrying}
              onClick={handleRetryWrongAndUnattempted}
            >
              <RotateCcw size={15} />
              {retrying
                ? 'Creating Retry Test...'
                : `Retry Wrong & Skipped (${wrongAndSkippedCount})`}
            </button>
          )}
          <button
            type="button"
            className="btn-secondary"
            onClick={() => onNavigate({ page: 'analytics' })}
          >
            <BarChart3 size={15} />
            Overall Analytics
          </button>
        </div>
      </div>

      {notice && (
        <div className="alert-success">
          <CheckCircle2 size={16} />
          <span>{notice}</span>
        </div>
      )}

      {/* Primary Scorecard */}
      <div className="results-hero-grid">
        <div className="score-hero-card">
          <div className="kpi-label">Net Score</div>
          <div className="score-hero-main">
            <span className="score-hero-num">{attempt.net_score}</span>
            <span className="score-hero-max">/ {attempt.max_score}</span>
          </div>
          <div className="score-hero-sub">
            Normalized Score: <strong>{attempt.normalized_score_pct}%</strong> • Scheme: +
            {attempt.marks_correct} / {attempt.marks_wrong}
          </div>
          <div className="score-cws-row">
            <div className="cws-pill cws-green">
              <CheckCircle2 size={14} />
              <span>Correct</span>
              <strong>{attempt.correct_count}</strong>
            </div>
            <div className="cws-pill cws-red">
              <XCircle size={14} />
              <span>Incorrect</span>
              <strong>{attempt.wrong_count}</strong>
            </div>
            <div className="cws-pill cws-slate">
              <MinusCircle size={14} />
              <span>Skipped</span>
              <strong>{attempt.unattempted_count}</strong>
            </div>
          </div>
        </div>

        <div className="metrics-subgrid">
          <div className="kpi-card">
            <div className="kpi-label">Accuracy</div>
            <div className="kpi-value text-blue">{attempt.accuracy_pct}%</div>
            <div className="kpi-sub">Correct ÷ Attempted</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">Attempt Rate</div>
            <div className="kpi-value">{attempt.attempt_rate_pct}%</div>
            <div className="kpi-sub">
              {attempt.correct_count + attempt.wrong_count} / {attempt.total_questions} Qs
            </div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">Gross Score</div>
            <div className="kpi-value text-green">{attempt.gross_score}</div>
            <div className="kpi-sub">Before penalties</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">Negative Marking</div>
            <div className="kpi-value text-red">−{attempt.negative_marks_lost}</div>
            <div className="kpi-sub">Marks lost to wrong answers</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">Avg Time / Correct</div>
            <div className="kpi-value text-green">{Math.round(attempt.avg_time_correct)} sec</div>
            <div className="kpi-sub">Speed on accurate answers</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">Avg Time / Wrong</div>
            <div className="kpi-value text-red">{Math.round(attempt.avg_time_wrong)} sec</div>
            <div className="kpi-sub">Time spent on mistakes</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">Total Exam Time</div>
            <div className="kpi-value">{formatDurationCompact(attempt.total_time_spent_seconds)}</div>
            <div className="kpi-sub">of {Math.round(attempt.duration_seconds / 60)}m allowed</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">Avg Time / Attempted</div>
            <div className="kpi-value">{attempt.avg_time_attempted} sec</div>
            <div className="kpi-sub">Overall answering pace</div>
          </div>
        </div>
      </div>

      {/* New vs Repeated & Answer Transitions Strip */}
      <div className="grid-2 section-block">
        <div className="card-box">
          <h3 className="card-heading">New vs. Repeated Questions in This Test</h3>
          <div className="split-stat-grid">
            <div className="split-stat-box">
              <div className="kpi-label">New (First-Time Seen)</div>
              <div className="split-stat-val">
                {breakdown.newQuestions.accuracyPct !== null
                  ? `${breakdown.newQuestions.accuracyPct}%`
                  : '—'}
              </div>
              <div className="muted-sm">
                {breakdown.newQuestions.correct}/{breakdown.newQuestions.attempted} attempted (
                {breakdown.newQuestions.total} total) • Avg {breakdown.newQuestions.avgTime}s
              </div>
            </div>
            <div className="split-stat-box">
              <div className="kpi-label">Repeated Questions</div>
              <div className="split-stat-val">
                {breakdown.repeatedQuestions.accuracyPct !== null
                  ? `${breakdown.repeatedQuestions.accuracyPct}%`
                  : '—'}
              </div>
              <div className="muted-sm">
                {breakdown.repeatedQuestions.correct}/{breakdown.repeatedQuestions.attempted}{' '}
                attempted ({breakdown.repeatedQuestions.total} total) • Avg{' '}
                {breakdown.repeatedQuestions.avgTime}s
              </div>
            </div>
          </div>
        </div>

        <div className="card-box">
          <h3 className="card-heading">Answer Change &amp; Overthinking Analysis</h3>
          <div className="transition-grid">
            <div className="transition-box transition-bad">
              <div className="kpi-label">Right → Wrong</div>
              <div className="transition-val">{breakdown.transitions.rightToWrong}</div>
              <div className="muted-sm">Overthought &amp; lost marks</div>
            </div>
            <div className="transition-box transition-good">
              <div className="kpi-label">Wrong → Right</div>
              <div className="transition-val">{breakdown.transitions.wrongToRight}</div>
              <div className="muted-sm">Good corrections</div>
            </div>
            <div className="transition-box transition-neutral">
              <div className="kpi-label">Wrong → Wrong</div>
              <div className="transition-val">{breakdown.transitions.wrongToWrong}</div>
              <div className="muted-sm">Still incorrect</div>
            </div>
          </div>
        </div>
      </div>

      {/* Question-by-Question Review */}
      <section className="section-block">
        <div className="form-row-between mb-12 flex-wrap">
          <h2 className="section-title">Question-by-Question Review &amp; Telemetry</h2>
          <div className="filter-pills">
            {[
              { id: 'all', label: `All (${items.length})` },
              { id: 'incorrect', label: `Incorrect (${attempt.wrong_count})` },
              { id: 'correct', label: `Correct (${attempt.correct_count})` },
              { id: 'skipped', label: `Skipped (${attempt.unattempted_count})` },
              {
                id: 'marked',
                label: `Marked (${
                  items.filter(
                    (i) => i.palette_status === 'marked' || i.palette_status === 'answered_marked'
                  ).length
                })`
              },
              { id: 'r2w', label: `Right → Wrong (${breakdown.transitions.rightToWrong})` },
              {
                id: 'slow',
                label: `Slow ≥90s (${items.filter((i) => Number(i.time_spent_seconds) >= 90).length})`
              },
              {
                id: 'flagged',
                label: `Flagged (${items.filter((i) => i.is_flagged).length})`
              }
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                className={`filter-pill ${filter === tab.id ? 'filter-pill-active' : ''}`}
                onClick={() => setFilter(tab.id)}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {filteredItems.length === 0 ? (
          <div className="empty-card">No questions match this filter.</div>
        ) : (
          <div className="review-list">
            {filteredItems.map((item) => {
              const statusClass =
                item.is_correct === 1
                  ? 'review-card-correct'
                  : item.is_evaluated === 1
                    ? 'review-card-wrong'
                    : 'review-card-skipped';
              const statusLabel =
                item.is_correct === 1
                  ? `Correct (+${item.marks_awarded})`
                  : item.is_evaluated === 1
                    ? `Incorrect (${item.marks_awarded})`
                    : 'Skipped (0)';

              return (
                <div key={item.id} className={`review-card ${statusClass}`}>
                  <div className="review-card-head">
                    <div className="tag-row">
                      <strong>Q.{item.question_order}</strong>
                      <span
                        className={`pill ${
                          item.is_correct === 1
                            ? 'pill-green'
                            : item.is_evaluated === 1
                              ? 'pill-red'
                              : 'pill-slate'
                        }`}
                      >
                        {statusLabel}
                      </span>
                      <span className="pill pill-blue">{item.subject}</span>
                      <span className="pill pill-slate">{item.topic}</span>
                      <span className="pill pill-slate">{item.difficulty}</span>
                      {item.is_repeated ? (
                        <span className="pill pill-purple">Repeated</span>
                      ) : (
                        <span className="pill pill-teal">New</span>
                      )}
                      {item.answer_transition === 'right_to_wrong' && (
                        <span className="pill pill-red">
                          <AlertTriangle size={11} /> Right → Wrong
                        </span>
                      )}
                      {item.answer_transition === 'wrong_to_right' && (
                        <span className="pill pill-green">Wrong → Right</span>
                      )}
                      {Boolean(item.is_flagged) && (
                        <span className="pill pill-amber">
                          <Flag size={11} /> Flagged
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      className="btn-ghost-sm"
                      onClick={() => setEditingQuestion(item)}
                    >
                      <Edit3 size={13} />
                      Flag / Fix Answer
                    </button>
                  </div>

                  {Boolean(item.is_flagged) && item.flag_note && (
                    <div className="flag-note-banner">
                      <Flag size={13} /> Note: {item.flag_note}
                    </div>
                  )}

                  <div className="review-q-body">
                    <MathText text={item.question_text} />
                    <CodeBlock code={item.code_snippet} />
                  </div>

                  <div className="review-opts-grid">
                    {['A', 'B', 'C', 'D'].map((optKey) => {
                      const optText = item[`option_${optKey.toLowerCase()}`];
                      const isCorrectOpt = item.correct_option === optKey;
                      const isUserOpt = item.is_evaluated === 1 && item.selected_option === optKey;
                      let optClass = 'review-opt';
                      if (isCorrectOpt) optClass += ' review-opt-correct';
                      else if (isUserOpt && !isCorrectOpt) optClass += ' review-opt-wrong';

                      return (
                        <div key={optKey} className={optClass}>
                          <div className="review-opt-left">
                            <strong>{optKey}.</strong> <MathText text={optText} />
                          </div>
                          <div className="review-opt-badges">
                            {isCorrectOpt && <span className="pill pill-green">Correct</span>}
                            {isUserOpt && (
                              <span className={`pill ${isCorrectOpt ? 'pill-green' : 'pill-red'}`}>
                                Your Choice
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {item.explanation && (
                    <div className="review-explanation">
                      <strong>Explanation:</strong> <MathText text={item.explanation} />
                    </div>
                  )}

                  {/* Per-Question Deep Telemetry Strip */}
                  <div className="telemetry-strip">
                    <div className="tele-cell">
                      <span>Time Spent</span>
                      <strong>
                        <Clock size={12} /> {item.time_spent_seconds}s
                      </strong>
                    </div>
                    <div className="tele-cell">
                      <span>Visits</span>
                      <strong>{item.visit_count}</strong>
                    </div>
                    <div className="tele-cell">
                      <span>First Answer</span>
                      <strong>{item.first_selected_option || '—'}</strong>
                    </div>
                    <div className="tele-cell">
                      <span>Final Answer</span>
                      <strong>{item.is_evaluated ? item.selected_option : 'Skipped'}</strong>
                    </div>
                    <div className="tele-cell">
                      <span>Changes</span>
                      <strong>{item.answer_change_count}</strong>
                    </div>
                    <div className="tele-cell">
                      <span>Transition</span>
                      <strong
                        className={
                          item.answer_transition === 'right_to_wrong'
                            ? 'text-red'
                            : item.answer_transition === 'wrong_to_right'
                              ? 'text-green'
                              : ''
                        }
                      >
                        {formatTransitionLabel(item.answer_transition)}
                      </strong>
                    </div>
                    <div className="tele-cell">
                      <span>Hist. Attempts</span>
                      <strong>{item.historical_attempts}</strong>
                    </div>
                    <div className="tele-cell">
                      <span>Hist. Accuracy</span>
                      <strong>
                        {item.historical_accuracy_pct !== null
                          ? `${item.historical_accuracy_pct}%`
                          : '—'}
                      </strong>
                    </div>
                    <div className="tele-cell">
                      <span>Hist. Avg Time</span>
                      <strong>{item.historical_avg_time}s</strong>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {editingQuestion && (
        <EditQuestionModal
          question={editingQuestion}
          onClose={() => setEditingQuestion(null)}
          onSaved={(res) => {
            setEditingQuestion(null);
            if (res.regradedAttemptIds?.length > 0) {
              setNotice(
                `Question updated and ${res.regradedAttemptIds.length} completed test(s) were automatically re-graded.`
              );
            } else {
              setNotice('Question updated successfully.');
            }
            loadResults();
          }}
        />
      )}
    </div>
  );
}
