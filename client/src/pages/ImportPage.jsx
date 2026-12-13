import React, { useState } from 'react';
import {
  Copy,
  Check,
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
  Upload,
  FileJson,
  Sparkles
} from 'lucide-react';
import { api } from '../utils/api';
import { UNIVERSAL_AI_PROMPT, SAMPLE_JSON } from '../utils/formatters';
import { MathText, CodeBlock } from '../components/MathText';

export function ImportPage({ onNavigate }) {
  const [rawJson, setRawJson] = useState('');
  const [setTitleOverride, setSetTitleOverride] = useState('');
  const [copied, setCopied] = useState(false);
  const [showPrompt, setShowPrompt] = useState(false);
  const [validation, setValidation] = useState(null);
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [successInfo, setSuccessInfo] = useState(null);

  const handleCopyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(UNIVERSAL_AI_PROMPT);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch (_) {
      setShowPrompt(true);
    }
  };

  const handleValidate = async () => {
    if (!rawJson.trim()) {
      setError('Paste your AI-generated JSON first.');
      return;
    }
    setLoading(true);
    setError('');
    setSuccessInfo(null);
    try {
      const res = await api.validateImport(rawJson, setTitleOverride);
      setValidation(res);
      if (res.setTitle && !setTitleOverride) {
        setSetTitleOverride(res.setTitle);
      }
    } catch (err) {
      setError(err.message);
      setValidation(null);
    } finally {
      setLoading(false);
    }
  };

  const handleSaveImport = async () => {
    setSaving(true);
    setError('');
    try {
      const res = await api.importSet(rawJson, setTitleOverride, skipDuplicates);
      setSuccessInfo(res);
      setRawJson('');
      setSetTitleOverride('');
      setValidation(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleLoadSample = () => {
    setRawJson(SAMPLE_JSON);
    setSetTitleOverride('');
    setValidation(null);
    setError('');
    setSuccessInfo(null);
  };

  return (
    <div className="page-container">
      <div className="page-header-row">
        <div>
          <h1 className="page-title">Import Questions</h1>
          <p className="page-subtitle">
            Generate up to <strong>75 questions</strong> per import using ChatGPT, Gemini, or Claude, then paste the JSON below.
          </p>
        </div>
        <div className="header-actions">
          <button type="button" className="btn-secondary" onClick={() => setShowPrompt((s) => !s)}>
            <FileJson size={15} />
            {showPrompt ? 'Hide Prompt' : 'View AI Prompt'}
          </button>
          <button type="button" className="btn-primary" onClick={handleCopyPrompt}>
            {copied ? <Check size={15} /> : <Copy size={15} />}
            {copied ? 'Prompt Copied!' : 'Copy AI Prompt'}
          </button>
        </div>
      </div>

      {showPrompt && (
        <div className="prompt-card">
          <div className="prompt-card-header">
            <strong>Universal CUET PG SCQP09 AI Prompt</strong>
            <span className="muted-sm">
              Just edit the count (max 75), Subject, Topic, and Difficulty before sending to AI.
            </span>
          </div>
          <pre className="prompt-pre">{UNIVERSAL_AI_PROMPT}</pre>
        </div>
      )}

      {error && (
        <div className="alert-error">
          <AlertCircle size={16} />
          <div className="pre-wrap">{error}</div>
        </div>
      )}

      {successInfo && (
        <div className="alert-success-box">
          <div>
            <div className="card-title-row">
              <CheckCircle2 size={18} className="text-green" />
              <strong>
                Imported {successInfo.importedCount} questions into "{successInfo.setTitle}"
              </strong>
            </div>
            {successInfo.skippedDuplicates > 0 && (
              <p className="muted-sm">
                Skipped {successInfo.skippedDuplicates} duplicate question(s).
              </p>
            )}
          </div>
          <button
            type="button"
            className="btn-primary"
            onClick={() => onNavigate({ page: 'home' })}
          >
            Go to Home & Start Test
          </button>
        </div>
      )}

      <div className="card-box">
        <div className="form-row-between">
          <label className="field-label">
            Question Set Title (optional — overrides <code>setTitle</code> from JSON)
          </label>
          <button type="button" className="btn-ghost-sm" onClick={handleLoadSample}>
            <Sparkles size={13} />
            Load 3-Question Sample (Math + Code)
          </button>
        </div>
        <input
          type="text"
          className="input-field"
          placeholder="Leave blank to use setTitle from the pasted JSON"
          value={setTitleOverride}
          onChange={(e) => setSetTitleOverride(e.target.value)}
        />

        <div className="form-row-between mt-14">
          <label className="field-label">
            Paste JSON Output (Max 75 questions per import — markdown ```json fences are stripped automatically)
          </label>
          {rawJson && (
            <button
              type="button"
              className="btn-ghost-sm"
              onClick={() => {
                setRawJson('');
                setValidation(null);
                setError('');
              }}
            >
              Clear
            </button>
          )}
        </div>
        <textarea
          className="textarea-field mono-field"
          rows={12}
          placeholder={`{\n  "setTitle": "Operating Systems - Practice Set 01",\n  "questions": [\n    {\n      "question": "...",\n      "code": "",\n      "options": { "A": "...", "B": "...", "C": "...", "D": "..." },\n      "correctOption": "A",\n      "subject": "Operating Systems",\n      "topic": "CPU Scheduling",\n      "difficulty": "Medium",\n      "explanation": "..."\n    }\n  ]\n}`}
          value={rawJson}
          onChange={(e) => {
            setRawJson(e.target.value);
            if (validation) setValidation(null);
          }}
        />

        <div className="import-action-bar">
          <button
            type="button"
            className="btn-secondary"
            onClick={handleValidate}
            disabled={loading || !rawJson.trim()}
          >
            <CheckCircle2 size={15} />
            {loading ? 'Validating...' : 'Validate & Preview JSON'}
          </button>

          {validation?.valid && (
            <button
              type="button"
              className="btn-primary"
              onClick={handleSaveImport}
              disabled={saving}
            >
              <Upload size={15} />
              {saving
                ? 'Saving to Database...'
                : `Save ${
                    skipDuplicates
                      ? validation.questions.length - validation.duplicateCount
                      : validation.questions.length
                  } Questions to Database`}
            </button>
          )}
        </div>
      </div>

      {/* Validation Result & Live Math/Code Preview */}
      {validation && (
        <div className="section-block">
          {validation.errors?.length > 0 && (
            <div className="alert-error-list">
              <div className="card-title-row">
                <AlertCircle size={16} />
                <strong>Validation Failed ({validation.errors.length} error{validation.errors.length > 1 ? 's' : ''})</strong>
              </div>
              <ul>
                {validation.errors.map((e, i) => (
                  <li key={i}>{e}</li>
                ))}
              </ul>
            </div>
          )}

          {validation.warnings?.length > 0 && (
            <div className="alert-warn-list">
              <div className="form-row-between">
                <div className="card-title-row">
                  <AlertTriangle size={16} />
                  <strong>
                    Warnings & Duplicate Detection ({validation.warnings.length})
                  </strong>
                </div>
                {validation.duplicateCount > 0 && (
                  <label className="checkbox-row">
                    <input
                      type="checkbox"
                      checked={skipDuplicates}
                      onChange={(e) => setSkipDuplicates(e.target.checked)}
                    />
                    <span>Skip {validation.duplicateCount} duplicate(s) on save</span>
                  </label>
                )}
              </div>
              <ul>
                {validation.warnings.slice(0, 12).map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
                {validation.warnings.length > 12 && (
                  <li>...and {validation.warnings.length - 12} more warnings.</li>
                )}
              </ul>
            </div>
          )}

          {validation.valid && (
            <div className="card-box">
              <div className="form-row-between mb-12">
                <div>
                  <h3>
                    Preview: {setTitleOverride || validation.setTitle} ({validation.questions.length} / 75)
                  </h3>
                  <p className="muted-sm">
                    Verify that math notation and code blocks render properly before saving.
                  </p>
                </div>
                <span className="pill pill-green">JSON Valid</span>
              </div>

              <div className="preview-list">
                {validation.questions.map((q) => (
                  <div
                    key={q.index}
                    className={`preview-q-card ${q.duplicateType ? 'preview-q-dup' : ''}`}
                  >
                    <div className="preview-q-header">
                      <div className="tag-row">
                        <strong>Q{q.index}.</strong>
                        <span className="pill pill-blue">{q.subject}</span>
                        <span className="pill pill-slate">{q.topic}</span>
                        <span className="pill pill-slate">{q.difficulty}</span>
                        {q.duplicateType && (
                          <span className="pill pill-amber">
                            Duplicate ({q.duplicateType === 'in_database' ? 'already in DB' : 'in batch'})
                          </span>
                        )}
                      </div>
                      <span className="pill pill-green">Ans: {q.correctOption}</span>
                    </div>

                    <div className="preview-q-body">
                      <MathText text={q.question} />
                      <CodeBlock code={q.code} />
                    </div>

                    <div className="preview-opts-grid">
                      {['A', 'B', 'C', 'D'].map((optKey) => (
                        <div
                          key={optKey}
                          className={`preview-opt ${q.correctOption === optKey ? 'preview-opt-correct' : ''}`}
                        >
                          <strong>{optKey}.</strong> <MathText text={q.options[optKey]} />
                        </div>
                      ))}
                    </div>

                    {q.explanation && (
                      <div className="preview-explanation">
                        <strong>Explanation:</strong> <MathText text={q.explanation} />
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
