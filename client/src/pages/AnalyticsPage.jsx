import React, { useEffect, useState, useRef } from 'react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  AreaChart,
  Area
} from 'recharts';
import {
  Play,
  Flag,
  Edit3,
  Download,
  RotateCcw,
  CheckCircle2,
  AlertCircle,
  Search
} from 'lucide-react';
import { api } from '../utils/api';
import { formatPracticeHours } from '../utils/formatters';
import { MathText } from '../components/MathText';
import { EditQuestionModal } from '../components/EditQuestionModal';

export function AnalyticsPage({ onNavigate }) {
  const [analytics, setAnalytics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Question bank filters
  const [statusFilter, setStatusFilter] = useState('all');
  const [subjectFilter, setSubjectFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [editingQuestion, setEditingQuestion] = useState(null);
  const [launching, setLaunching] = useState(false);

  const fileInputRef = useRef(null);

  const loadAnalytics = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.getAnalytics();
      setAnalytics(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAnalytics();
  }, []);

  const startPracticeFromIds = async (ids, title, mode) => {
    if (!ids.length) return;
    const capped = ids.slice(0, 75);
    setLaunching(true);
    try {
      const durationMins = Math.max(5, Math.round((capped.length / 75) * 90));
      const res = await api.createAttempt({
        questionIds: capped,
        title,
        mode,
        questionCount: capped.length,
        durationMinutes: durationMins,
        marksCorrect: 4,
        marksWrong: -1,
        shuffle: true
      });
      onNavigate({ page: 'exam', attemptId: res.attemptId });
    } catch (err) {
      setError(err.message);
    } finally {
      setLaunching(false);
    }
  };

  const handleRestoreFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    if (!window.confirm('Restore this backup? Current local database will be replaced.')) return;
    try {
      const parsed = JSON.parse(await file.text());
      const res = await api.restoreBackup(parsed);
      setNotice(
        `Restored ${res.restored.sets} sets, ${res.restored.questions} questions, ${res.restored.attempts} tests.`
      );
      loadAnalytics();
    } catch (err) {
      setError(`Restore failed: ${err.message}`);
    }
  };

  if (loading) {
    return <div className="page-container"><div className="empty-card">Calculating performance analytics...</div></div>;
  }

  if (error && !analytics) {
    return <div className="page-container"><div className="alert-error">{error}</div></div>;
  }

  const { summary, newVsRepeated, transitions, trends, subjectStats, topicStats, questionBank } =
    analytics;

  const weakIds = questionBank
    .filter((q) => q.mastery_status === 'weak')
    .map((q) => q.id);
  const flaggedIds = questionBank
    .filter((q) => Boolean(q.is_flagged))
    .map((q) => q.id);

  const uniqueSubjects = [...new Set(questionBank.map((q) => q.subject))].sort();

  const filteredBank = questionBank.filter((q) => {
    if (statusFilter === 'flagged' && !q.is_flagged) return false;
    if (statusFilter !== 'all' && statusFilter !== 'flagged' && q.mastery_status !== statusFilter) {
      return false;
    }
    if (subjectFilter !== 'all' && q.subject !== subjectFilter) return false;
    if (searchQuery.trim()) {
      const needle = searchQuery.toLowerCase();
      const hay = `${q.question_text} ${q.subject} ${q.topic} ${q.set_title}`.toLowerCase();
      if (!hay.includes(needle)) return false;
    }
    return true;
  });

  const getBarColor = (pct) => {
    if (pct >= 80) return '#16a34a';
    if (pct >= 60) return '#2563eb';
    if (pct >= 45) return '#d97706';
    return '#dc2626';
  };

  return (
    <div className="page-container">
      <div className="page-header-row">
        <div>
          <h1 className="page-title">My Preparation Analytics</h1>
          <p className="page-subtitle">
            Weighted historical accuracy, speed trends, new vs. repeated breakdown, and question-level mastery.
          </p>
        </div>
        <div className="header-actions">
          {weakIds.length > 0 && (
            <button
              type="button"
              className="btn-primary"
              disabled={launching}
              onClick={() =>
                startPracticeFromIds(
                  weakIds,
                  `Weak Questions Practice (${Math.min(75, weakIds.length)} Qs)`,
                  'weak_retry'
                )
              }
            >
              <Play size={14} />
              Practice Weak ({Math.min(75, weakIds.length)})
            </button>
          )}
          <button
            type="button"
            className="btn-secondary"
            onClick={() => (window.location.href = '/api/backup/export')}
          >
            <Download size={14} />
            Backup DB
          </button>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => fileInputRef.current?.click()}
          >
            <RotateCcw size={14} />
            Restore
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            style={{ display: 'none' }}
            onChange={handleRestoreFile}
          />
        </div>
      </div>

      {error && (
        <div className="alert-error">
          <AlertCircle size={16} />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="alert-success">
          <CheckCircle2 size={16} />
          <span>{notice}</span>
        </div>
      )}

      {/* Top 6 KPI Cards */}
      <div className="kpi-grid-6">
        <div className="kpi-card">
          <div className="kpi-label">Tests Completed</div>
          <div className="kpi-value">{summary.testsCompleted}</div>
          <div className="kpi-sub">{summary.totalQuestionsInBank} Qs in bank</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Questions Attempted</div>
          <div className="kpi-value">{summary.questionsAttempted.toLocaleString()}</div>
          <div className="kpi-sub">
            {summary.totalCorrect} C / {summary.totalWrong} W
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Overall Accuracy</div>
          <div className="kpi-value text-blue">{summary.overallAccuracyPct}%</div>
          <div className="kpi-sub">Total correct ÷ total attempted</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Overall Avg Time</div>
          <div className="kpi-value">{Math.round(summary.overallAvgAnswerTime)} sec</div>
          <div className="kpi-sub">
            {Math.round(summary.avgTimeCorrect)}s correct / {Math.round(summary.avgTimeWrong)}s wrong
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">
            {summary.bestFullMock ? 'Best Full Mock (75 Q)' : 'Best Normalized Score'}
          </div>
          <div className="kpi-value text-green">
            {summary.bestFullMock
              ? `${summary.bestFullMock.netScore}/${summary.bestFullMock.maxScore}`
              : summary.bestNormalized
                ? `${summary.bestNormalized.normalizedScorePct}%`
                : '—'}
          </div>
          <div className="kpi-sub">
            {summary.bestNormalized
              ? `Best %: ${summary.bestNormalized.normalizedScorePct}%`
              : 'Complete a test to track'}
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Total Practice Time</div>
          <div className="kpi-value">{formatPracticeHours(summary.totalPracticeSeconds)}</div>
          <div className="kpi-sub">−{summary.totalNegativeMarksLost} total neg. marks</div>
        </div>
      </div>

      {/* New vs Repeated & Overthinking Analysis */}
      <div className="grid-2 section-block">
        <div className="card-box">
          <h3 className="card-heading">New Questions vs. Repeated Questions</h3>
          <p className="muted-sm mb-12">
            Separates genuine first-time exam readiness from memorized repeat attempts.
          </p>
          <div className="split-stat-grid">
            <div className="split-stat-box">
              <div className="kpi-label">New (First-Time Seen)</div>
              <div className="split-stat-val text-blue">
                {newVsRepeated.newQuestions.accuracyPct !== null
                  ? `${newVsRepeated.newQuestions.accuracyPct}%`
                  : '—'}
              </div>
              <div className="muted-sm">
                {newVsRepeated.newQuestions.correct}/{newVsRepeated.newQuestions.attempted} attempted •
                Avg {newVsRepeated.newQuestions.avgTime}s
              </div>
            </div>
            <div className="split-stat-box">
              <div className="kpi-label">Repeated Attempts</div>
              <div className="split-stat-val text-purple">
                {newVsRepeated.repeatedQuestions.accuracyPct !== null
                  ? `${newVsRepeated.repeatedQuestions.accuracyPct}%`
                  : '—'}
              </div>
              <div className="muted-sm">
                {newVsRepeated.repeatedQuestions.correct}/{newVsRepeated.repeatedQuestions.attempted}{' '}
                attempted • Avg {newVsRepeated.repeatedQuestions.avgTime}s
              </div>
            </div>
          </div>
        </div>

        <div className="card-box">
          <h3 className="card-heading">Answer Transitions &amp; Speed Profile</h3>
          <p className="muted-sm mb-12">
            Tracks answer changes across all tests to catch overthinking patterns.
          </p>
          <div className="transition-grid">
            <div className="transition-box transition-bad">
              <div className="kpi-label">Right → Wrong</div>
              <div className="transition-val">{transitions.rightToWrong}</div>
              <div className="muted-sm">Second-guessed right ans</div>
            </div>
            <div className="transition-box transition-good">
              <div className="kpi-label">Wrong → Right</div>
              <div className="transition-val">{transitions.wrongToRight}</div>
              <div className="muted-sm">Fixed mistakes</div>
            </div>
            <div className="transition-box transition-neutral">
              <div className="kpi-label">Wrong → Wrong</div>
              <div className="transition-val">{transitions.wrongToWrong}</div>
              <div className="muted-sm">Changed, still wrong</div>
            </div>
          </div>
        </div>
      </div>

      {/* Charts Section */}
      {trends.length === 0 ? (
        <div className="empty-card section-block">
          <h3>No completed tests yet</h3>
          <p className="muted-sm">
            Complete at least one test to unlock accuracy, normalized score, and answering speed charts.
          </p>
        </div>
      ) : (
        <>
          <div className="grid-2 section-block">
            <div className="card-box">
              <h3 className="card-heading">Accuracy Improvement Trend (%)</h3>
              <div className="chart-wrap">
                <ResponsiveContainer width="100%" height={240}>
                  <LineChart data={trends}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="label" tick={{ fontSize: 12 }} />
                    <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 12 }} />
                    <Tooltip
                      formatter={(val) => [`${val}%`, 'Accuracy']}
                      labelFormatter={(lbl, payload) => payload?.[0]?.payload?.title || lbl}
                    />
                    <Line
                      type="monotone"
                      dataKey="accuracyPct"
                      stroke="#2563eb"
                      strokeWidth={2.5}
                      dot={{ r: 4 }}
                      activeDot={{ r: 6 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="card-box">
              <h3 className="card-heading">Normalized Score Trend (%)</h3>
              <div className="chart-wrap">
                <ResponsiveContainer width="100%" height={240}>
                  <AreaChart data={trends}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="label" tick={{ fontSize: 12 }} />
                    <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 12 }} />
                    <Tooltip
                      formatter={(val, _name, props) => [
                        `${val}% (${props.payload.netScore}/${props.payload.maxScore})`,
                        'Normalized Score'
                      ]}
                      labelFormatter={(lbl, payload) => payload?.[0]?.payload?.title || lbl}
                    />
                    <Area
                      type="monotone"
                      dataKey="normalizedScorePct"
                      stroke="#16a34a"
                      fill="#dcfce7"
                      strokeWidth={2.5}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          <div className="grid-2 section-block">
            <div className="card-box">
              <h3 className="card-heading">Subject-Wise Accuracy</h3>
              {subjectStats.length === 0 ? (
                <p className="muted-sm">No subject data yet.</p>
              ) : (
                <div className="subject-bars">
                  {subjectStats.map((s) => (
                    <div key={s.subject} className="subject-bar-row">
                      <div className="subject-bar-top">
                        <strong>{s.subject}</strong>
                        <span>
                          <strong>{s.accuracyPct}%</strong>{' '}
                          <span className="muted-sm">
                            ({s.correct}/{s.attempted} • {s.avgTime}s avg)
                          </span>
                        </span>
                      </div>
                      <div className="progress-track">
                        <div
                          className="progress-fill"
                          style={{
                            width: `${Math.min(100, s.accuracyPct)}%`,
                            backgroundColor: getBarColor(s.accuracyPct)
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="card-box">
              <h3 className="card-heading">Average Answering Time Trend (sec)</h3>
              <div className="chart-wrap">
                <ResponsiveContainer width="100%" height={240}>
                  <LineChart data={trends}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="label" tick={{ fontSize: 12 }} />
                    <YAxis unit="s" tick={{ fontSize: 12 }} />
                    <Tooltip
                      formatter={(val, name) => [
                        `${val} sec`,
                        name === 'avgTimeAttempted'
                          ? 'Avg Attempted'
                          : name === 'avgTimeCorrect'
                            ? 'Avg Correct'
                            : 'Avg Wrong'
                      ]}
                      labelFormatter={(lbl, payload) => payload?.[0]?.payload?.title || lbl}
                    />
                    <Line
                      type="monotone"
                      dataKey="avgTimeAttempted"
                      stroke="#0f172a"
                      strokeWidth={2.5}
                      dot={{ r: 3.5 }}
                    />
                    <Line
                      type="monotone"
                      dataKey="avgTimeCorrect"
                      stroke="#16a34a"
                      strokeWidth={1.8}
                      strokeDasharray="4 4"
                      dot={false}
                    />
                    <Line
                      type="monotone"
                      dataKey="avgTimeWrong"
                      stroke="#dc2626"
                      strokeWidth={1.8}
                      strokeDasharray="4 4"
                      dot={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Topic-Wise Accuracy Breakdown */}
          {topicStats.length > 0 && (
            <section className="section-block">
              <h2 className="section-title mb-12">Topic-Wise Accuracy (Weakest First)</h2>
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Subject</th>
                      <th>Topic</th>
                      <th>Attempted</th>
                      <th>Correct</th>
                      <th>Wrong</th>
                      <th>Accuracy</th>
                      <th>Avg Time</th>
                    </tr>
                  </thead>
                  <tbody>
                    {topicStats.map((t) => (
                      <tr key={`${t.subject}-${t.topic}`}>
                        <td><span className="pill pill-blue">{t.subject}</span></td>
                        <td><strong>{t.topic}</strong></td>
                        <td>{t.attempted}</td>
                        <td className="text-green">{t.correct}</td>
                        <td className="text-red">{t.wrong}</td>
                        <td>
                          <strong style={{ color: getBarColor(t.accuracyPct) }}>
                            {t.accuracyPct}%
                          </strong>
                        </td>
                        <td>{t.avgTime}s</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </>
      )}

      {/* Historical Question Bank & Mastery Tracker */}
      <section className="section-block">
        <div className="form-row-between mb-12 flex-wrap">
          <div>
            <h2 className="section-title">Question-Level Mastery Bank ({questionBank.length})</h2>
            <p className="muted-sm">
              Track historical accuracy, speed, and flag/fix any erroneous AI question.
            </p>
          </div>
          <div className="row-actions">
            {flaggedIds.length > 0 && (
              <button
                type="button"
                className="btn-secondary-sm"
                disabled={launching}
                onClick={() =>
                  startPracticeFromIds(
                    flaggedIds,
                    `Flagged Questions Review (${Math.min(75, flaggedIds.length)} Qs)`,
                    'flagged_retry'
                  )
                }
              >
                <Flag size={13} />
                Practice Flagged ({flaggedIds.length})
              </button>
            )}
          </div>
        </div>

        <div className="bank-toolbar">
          <div className="search-input-wrap">
            <Search size={15} className="muted-icon" />
            <input
              type="text"
              className="input-field search-input"
              placeholder="Search question, subject, topic, or set..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>

          <select
            className="input-field select-compact"
            value={subjectFilter}
            onChange={(e) => setSubjectFilter(e.target.value)}
          >
            <option value="all">All Subjects</option>
            {uniqueSubjects.map((sub) => (
              <option key={sub} value={sub}>
                {sub}
              </option>
            ))}
          </select>

          <div className="filter-pills">
            {[
              { id: 'all', label: 'All' },
              { id: 'weak', label: `Weak (${weakIds.length})` },
              { id: 'learning', label: 'Learning' },
              { id: 'needs_speed', label: 'Slow' },
              { id: 'mastered', label: 'Mastered' },
              { id: 'unseen', label: 'Unseen' },
              { id: 'flagged', label: `Flagged (${flaggedIds.length})` }
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                className={`filter-pill ${statusFilter === f.id ? 'filter-pill-active' : ''}`}
                onClick={() => setStatusFilter(f.id)}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {filteredBank.length === 0 ? (
          <div className="empty-card">No questions match your current filters.</div>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th style={{ width: '44%' }}>Question</th>
                  <th>Subject / Topic</th>
                  <th>Status</th>
                  <th>Attempts</th>
                  <th>Accuracy</th>
                  <th>Avg Time</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {filteredBank.slice(0, 150).map((q) => (
                  <tr key={q.id}>
                    <td>
                      <div className="bank-q-text">
                        <MathText text={q.question_text} />
                      </div>
                      <div className="muted-xs">
                        Set: {q.set_title} • Ans: <strong>{q.correct_option}</strong>
                        {Boolean(q.is_flagged) && (
                          <span className="pill pill-amber ml-6">
                            <Flag size={10} /> Flagged
                          </span>
                        )}
                      </div>
                    </td>
                    <td>
                      <div><strong>{q.subject}</strong></div>
                      <div className="muted-xs">{q.topic}</div>
                    </td>
                    <td>
                      <span
                        className={`pill ${
                          q.mastery_status === 'mastered'
                            ? 'pill-green'
                            : q.mastery_status === 'learning'
                              ? 'pill-blue'
                              : q.mastery_status === 'weak'
                                ? 'pill-red'
                                : q.mastery_status === 'needs_speed'
                                  ? 'pill-amber'
                                  : 'pill-slate'
                        }`}
                      >
                        {q.mastery_status.replace('_', ' ')}
                      </span>
                    </td>
                    <td>
                      {q.total_attempts}
                      {q.wrong_count > 0 && (
                        <span className="muted-xs"> ({q.wrong_count}W)</span>
                      )}
                    </td>
                    <td>
                      {q.historical_accuracy_pct !== null ? (
                        <strong style={{ color: getBarColor(q.historical_accuracy_pct) }}>
                          {q.historical_accuracy_pct}%
                        </strong>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td>{q.total_attempts > 0 ? `${q.avg_time_seconds}s` : '—'}</td>
                    <td>
                      <button
                        type="button"
                        className="btn-ghost-sm"
                        onClick={() => setEditingQuestion(q)}
                      >
                        <Edit3 size={13} />
                        Edit
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {filteredBank.length > 150 && (
              <div className="table-footnote">
                Showing first 150 of {filteredBank.length} matching questions. Use search or filters to narrow down.
              </div>
            )}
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
                `Question fixed and ${res.regradedAttemptIds.length} completed test(s) re-graded.`
              );
            } else {
              setNotice('Question updated.');
            }
            loadAnalytics();
          }}
        />
      )}
    </div>
  );
}
