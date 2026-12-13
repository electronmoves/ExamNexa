import React, { useEffect, useState, useRef } from 'react';
import {
  Play,
  Upload,
  Trash2,
  Clock,
  CheckCircle2,
  PauseCircle,
  Download,
  RotateCcw,
  BookOpen,
  SlidersHorizontal,
  BarChart3,
  AlertCircle,
  X
} from 'lucide-react';
import { api } from '../utils/api';
import { formatClock, formatDateTime, formatDurationCompact } from '../utils/formatters';

export function HomePage({ onNavigate }) {
  const [sets, setSets] = useState([]);
  const [attempts, setAttempts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Exam config modal state
  const [selectedSet, setSelectedSet] = useState(null);
  const [config, setConfig] = useState({
    questionCount: 75,
    durationMinutes: 90,
    marksCorrect: 4,
    marksWrong: 1,
    shuffle: false
  });
  const [starting, setStarting] = useState(false);

  const fileInputRef = useRef(null);

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const [setsRes, attemptsRes] = await Promise.all([api.getSets(), api.getAttempts()]);
      setSets(setsRes.sets || []);
      setAttempts(attemptsRes.attempts || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const openStartModal = (setItem) => {
    const maxQ = Math.min(75, Number(setItem.question_count) || 1);
    const defaultMins = maxQ === 75 ? 90 : Math.max(5, Math.round((maxQ / 75) * 90));
    setSelectedSet(setItem);
    setConfig({
      questionCount: maxQ,
      durationMinutes: defaultMins,
      marksCorrect: 4,
      marksWrong: 1,
      shuffle: false
    });
  };

  const handleStartExam = async (e) => {
    e.preventDefault();
    if (!selectedSet) return;
    setStarting(true);
    setError('');
    try {
      const res = await api.createAttempt({
        setId: selectedSet.id,
        title: selectedSet.title,
        mode: 'normal',
        questionCount: Number(config.questionCount),
        durationMinutes: Number(config.durationMinutes),
        marksCorrect: Number(config.marksCorrect),
        marksWrong: -Math.abs(Number(config.marksWrong)),
        shuffle: config.shuffle
      });
      setSelectedSet(null);
      onNavigate({ page: 'exam', attemptId: res.attemptId });
    } catch (err) {
      setError(err.message);
    } finally {
      setStarting(false);
    }
  };

  const handleDeleteSet = async (setItem) => {
    if (
      !window.confirm(
        `Remove "${setItem.title}" from your active sets?\n(Any completed test results and analytics from this set will be preserved.)`
      )
    ) {
      return;
    }
    try {
      const res = await api.deleteSet(setItem.id);
      setNotice(
        res.archived
          ? `Archived "${setItem.title}" (past test results and analytics preserved).`
          : `Deleted "${setItem.title}".`
      );
      loadData();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleDeleteAttempt = async (attempt) => {
    if (!window.confirm(`Delete attempt "${attempt.title}"?`)) return;
    try {
      await api.deleteAttempt(attempt.id);
      loadData();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleDownloadBackup = () => {
    window.location.href = '/api/backup/export';
  };

  const handleRestoreFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    if (
      !window.confirm(
        'Restore this backup? Your current local database will be replaced (a safety snapshot is saved automatically in /data).'
      )
    ) {
      return;
    }
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const res = await api.restoreBackup(parsed);
      setNotice(
        `Backup restored: ${res.restored.sets} sets, ${res.restored.questions} questions, ${res.restored.attempts} tests.`
      );
      loadData();
    } catch (err) {
      setError(`Restore failed: ${err.message}`);
    }
  };

  const pausedAttempts = attempts.filter((a) => a.status !== 'completed');
  const completedAttempts = attempts.filter((a) => a.status === 'completed');
  const totalQuestionsBank = sets.reduce((acc, s) => acc + Number(s.question_count || 0), 0);

  return (
    <div className="page-container">
      <div className="page-header-row">
        <div>
          <h1 className="page-title">CUET PG SCQP09 Examination Desk</h1>
          <p className="page-subtitle">
            Import AI-generated question sets, practice on an authentic NTA interface, and track every second and mistake.
          </p>
        </div>
        <div className="header-actions">
          <button type="button" className="btn-secondary" onClick={handleDownloadBackup}>
            <Download size={15} />
            Backup DB
          </button>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => fileInputRef.current?.click()}
          >
            <RotateCcw size={15} />
            Restore
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            style={{ display: 'none' }}
            onChange={handleRestoreFile}
          />
          <button
            type="button"
            className="btn-primary"
            onClick={() => onNavigate({ page: 'import' })}
          >
            <Upload size={15} />
            Import Questions
          </button>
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

      {/* Quick Summary Bar */}
      <div className="kpi-grid-4">
        <div className="kpi-card">
          <div className="kpi-label">Saved Question Sets</div>
          <div className="kpi-value">{sets.length}</div>
          <div className="kpi-sub">{totalQuestionsBank} total questions in bank</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Tests Completed</div>
          <div className="kpi-value">{completedAttempts.length}</div>
          <div className="kpi-sub">
            {pausedAttempts.length > 0 ? `${pausedAttempts.length} paused / in progress` : 'All sessions finished'}
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Default Pattern</div>
          <div className="kpi-value">75 Q / 90m</div>
          <div className="kpi-sub">+4 Correct, −1 Incorrect (customizable)</div>
        </div>
        <div
          className="kpi-card kpi-card-clickable"
          onClick={() => onNavigate({ page: 'analytics' })}
        >
          <div className="kpi-label">Performance Analytics</div>
          <div className="kpi-value-row">
            <BarChart3 size={22} className="text-blue" />
            <span>Open Dashboard</span>
          </div>
          <div className="kpi-sub">Accuracy, speed trends & weak questions</div>
        </div>
      </div>

      {/* Paused / Saved For Later Section */}
      {pausedAttempts.length > 0 && (
        <section className="section-block">
          <div className="section-heading">
            <PauseCircle size={18} className="text-amber" />
            <h2>Resume Paused / In-Progress Tests</h2>
          </div>
          <div className="card-list">
            {pausedAttempts.map((a) => (
              <div key={a.id} className="resume-card">
                <div>
                  <div className="card-title-row">
                    <strong>{a.title}</strong>
                    <span className="pill pill-amber">
                      {a.status === 'saved_for_later' ? 'Saved For Later' : 'In Progress'}
                    </span>
                  </div>
                  <div className="muted-sm">
                    {a.total_questions} Questions • Time Left:{' '}
                    <strong>{formatClock(a.time_remaining_seconds)}</strong> • Started{' '}
                    {formatDateTime(a.started_at)}
                  </div>
                </div>
                <div className="row-actions">
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={() => onNavigate({ page: 'exam', attemptId: a.id })}
                  >
                    <Play size={14} />
                    Resume Test
                  </button>
                  <button
                    type="button"
                    className="btn-icon-danger"
                    onClick={() => handleDeleteAttempt(a)}
                    title="Delete incomplete test"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Imported Question Sets */}
      <section className="section-block">
        <div className="section-heading">
          <BookOpen size={18} className="text-blue" />
          <h2>Imported Question Sets</h2>
        </div>

        {loading ? (
          <div className="empty-card">Loading your question sets...</div>
        ) : sets.length === 0 ? (
          <div className="empty-card">
            <h3>No question sets imported yet</h3>
            <p className="muted-sm">
              Copy the universal SCQP09 AI prompt from the Import page, generate up to 75 questions in ChatGPT / Gemini / Claude, and paste the JSON here.
            </p>
            <button
              type="button"
              className="btn-primary"
              onClick={() => onNavigate({ page: 'import' })}
            >
              <Upload size={15} />
              Go to Import Page
            </button>
          </div>
        ) : (
          <div className="sets-grid">
            {sets.map((s) => {
              const subjectList = (s.subjects || '')
                .split(',')
                .map((x) => x.trim())
                .filter(Boolean);
              return (
                <div key={s.id} className="set-card">
                  <div className="set-card-top">
                    <h3 className="set-title">{s.title}</h3>
                    <span className="pill pill-blue">{s.question_count} Qs</span>
                  </div>
                  <div className="tag-row">
                    {subjectList.slice(0, 4).map((sub) => (
                      <span key={sub} className="pill pill-slate">
                        {sub}
                      </span>
                    ))}
                    {subjectList.length > 4 && (
                      <span className="pill pill-slate">+{subjectList.length - 4}</span>
                    )}
                  </div>
                  <div className="set-meta">
                    <span>Added {formatDateTime(s.created_at)}</span>
                    {s.completed_attempts > 0 ? (
                      <span>
                        {s.completed_attempts} attempt{s.completed_attempts > 1 ? 's' : ''} • Last:{' '}
                        <strong>
                          {s.last_net_score}/{s.last_max_score}
                        </strong>
                      </span>
                    ) : (
                      <span>Not attempted yet</span>
                    )}
                  </div>
                  <div className="set-card-actions">
                    <button
                      type="button"
                      className="btn-primary btn-full"
                      onClick={() => openStartModal(s)}
                    >
                      <SlidersHorizontal size={14} />
                      Configure & Start Test
                    </button>
                    <button
                      type="button"
                      className="btn-icon-danger"
                      onClick={() => handleDeleteSet(s)}
                      title="Delete question set"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Previous Completed Tests */}
      <section className="section-block">
        <div className="section-heading">
          <Clock size={18} className="text-green" />
          <h2>Previous Completed Tests</h2>
        </div>

        {completedAttempts.length === 0 ? (
          <div className="empty-card">
            <p className="muted-sm">Your completed tests and scorecards will appear here.</p>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Test Name</th>
                  <th>Date</th>
                  <th>Score</th>
                  <th>Normalized</th>
                  <th>Accuracy</th>
                  <th>C / W / S</th>
                  <th>Time Taken</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {completedAttempts.map((a) => (
                  <tr key={a.id}>
                    <td>
                      <strong>{a.title}</strong>
                      {a.mode !== 'normal' && (
                        <span className="pill pill-purple ml-6">{a.mode.replace('_', ' ')}</span>
                      )}
                    </td>
                    <td className="muted-sm">{formatDateTime(a.completed_at)}</td>
                    <td>
                      <strong>{a.net_score}</strong> / {a.max_score}
                    </td>
                    <td>
                      <span className="pill pill-blue">{a.normalized_score_pct}%</span>
                    </td>
                    <td>
                      <strong className={a.accuracy_pct >= 75 ? 'text-green' : a.accuracy_pct >= 50 ? 'text-amber' : 'text-red'}>
                        {a.accuracy_pct}%
                      </strong>
                    </td>
                    <td className="mono-sm">
                      <span className="text-green">{a.correct_count}</span> /{' '}
                      <span className="text-red">{a.wrong_count}</span> /{' '}
                      <span className="muted-sm">{a.unattempted_count}</span>
                    </td>
                    <td>{formatDurationCompact(a.total_time_spent_seconds)}</td>
                    <td>
                      <div className="row-actions">
                        <button
                          type="button"
                          className="btn-secondary-sm"
                          onClick={() => onNavigate({ page: 'results', attemptId: a.id })}
                        >
                          View Results
                        </button>
                        <button
                          type="button"
                          className="btn-icon-danger"
                          onClick={() => handleDeleteAttempt(a)}
                          title="Delete attempt"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Configure & Start Exam Modal */}
      {selectedSet && (
        <div className="modal-backdrop" onClick={() => setSelectedSet(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h3>Configure Examination</h3>
                <p className="muted-sm">{selectedSet.title}</p>
              </div>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setSelectedSet(null)}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleStartExam} className="modal-body">
              <div className="grid-2">
                <div className="field-group">
                  <label className="field-label">
                    Number of Questions (1 – {Math.min(75, selectedSet.question_count)})
                  </label>
                  <input
                    type="number"
                    className="input-field"
                    min={1}
                    max={Math.min(75, selectedSet.question_count)}
                    value={config.questionCount}
                    onChange={(e) =>
                      setConfig((c) => ({ ...c, questionCount: e.target.value }))
                    }
                    required
                  />
                </div>
                <div className="field-group">
                  <label className="field-label">Duration (Minutes)</label>
                  <input
                    type="number"
                    className="input-field"
                    min={1}
                    max={300}
                    value={config.durationMinutes}
                    onChange={(e) =>
                      setConfig((c) => ({ ...c, durationMinutes: e.target.value }))
                    }
                    required
                  />
                </div>
              </div>

              <div className="grid-2">
                <div className="field-group">
                  <label className="field-label">Marks for Correct (+)</label>
                  <input
                    type="number"
                    step="0.25"
                    min="0.25"
                    className="input-field"
                    value={config.marksCorrect}
                    onChange={(e) =>
                      setConfig((c) => ({ ...c, marksCorrect: e.target.value }))
                    }
                    required
                  />
                </div>
                <div className="field-group">
                  <label className="field-label">Negative Deduction (−)</label>
                  <input
                    type="number"
                    step="0.25"
                    min="0"
                    className="input-field"
                    value={config.marksWrong}
                    onChange={(e) =>
                      setConfig((c) => ({ ...c, marksWrong: e.target.value }))
                    }
                    required
                  />
                </div>
              </div>

              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={config.shuffle}
                  onChange={(e) => setConfig((c) => ({ ...c, shuffle: e.target.checked }))}
                />
                <span>Shuffle question order before starting</span>
              </label>

              <div className="config-summary">
                <span>
                  Max Score:{' '}
                  <strong>
                    {Number(config.questionCount || 0) * Number(config.marksCorrect || 0)}
                  </strong>
                </span>
                <span>
                  Scheme:{' '}
                  <strong>
                    +{config.marksCorrect} / −{Math.abs(Number(config.marksWrong || 0))}
                  </strong>
                </span>
              </div>

              <div className="modal-footer">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setSelectedSet(null)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn-primary" disabled={starting}>
                  <Play size={15} />
                  {starting ? 'Preparing Exam...' : 'Proceed to Instructions'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
