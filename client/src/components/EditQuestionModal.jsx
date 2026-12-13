import React, { useState } from 'react';
import { X, Flag, Save, AlertTriangle } from 'lucide-react';
import { api } from '../utils/api';
import { MathText, CodeBlock } from './MathText';

export function EditQuestionModal({ question, onClose, onSaved }) {
  const [form, setForm] = useState({
    question_text: question.question_text || '',
    code_snippet: question.code_snippet || '',
    option_a: question.option_a || '',
    option_b: question.option_b || '',
    option_c: question.option_c || '',
    option_d: question.option_d || '',
    correct_option: question.correct_option || 'A',
    subject: question.subject || 'General',
    topic: question.topic || 'General',
    difficulty: question.difficulty || 'Medium',
    explanation: question.explanation || '',
    is_flagged: Boolean(question.is_flagged),
    flag_note: question.flag_note || ''
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [showPreview, setShowPreview] = useState(false);

  const answerChanged = form.correct_option !== question.correct_option;

  const handleChange = (field, value) => {
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const res = await api.updateQuestion(question.question_id || question.id, form);
      onSaved(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card modal-lg" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h3>Flag or Fix Imported Question</h3>
            <p className="muted-sm">
              Correct AI errors, update explanations, or flag a question for review.
            </p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSave} className="modal-body">
          {error && <div className="alert-error">{error}</div>}

          {answerChanged && (
            <div className="alert-warn">
              <AlertTriangle size={16} />
              <span>
                Changing the correct option from <strong>{question.correct_option}</strong> to{' '}
                <strong>{form.correct_option}</strong> will automatically re-grade all past completed
                tests containing this question.
              </span>
            </div>
          )}

          <div className="flag-box">
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={form.is_flagged}
                onChange={(e) => handleChange('is_flagged', e.target.checked)}
              />
              <Flag size={15} className="text-amber" />
              <strong>Flag this question as erroneous / needs review</strong>
            </label>
            {form.is_flagged && (
              <input
                type="text"
                className="input-field"
                placeholder="Note (e.g., AI miscalculated integral, ambiguous wording...)"
                value={form.flag_note}
                onChange={(e) => handleChange('flag_note', e.target.value)}
              />
            )}
          </div>

          <div className="form-row-between">
            <label className="field-label">Question Text (supports LaTeX $...$)</label>
            <button
              type="button"
              className="btn-ghost-sm"
              onClick={() => setShowPreview((p) => !p)}
            >
              {showPreview ? 'Hide Preview' : 'Preview Math & Code'}
            </button>
          </div>
          <textarea
            className="textarea-field"
            rows={3}
            value={form.question_text}
            onChange={(e) => handleChange('question_text', e.target.value)}
            required
          />

          <label className="field-label">Code Snippet (optional)</label>
          <textarea
            className="textarea-field mono-field"
            rows={3}
            value={form.code_snippet}
            onChange={(e) => handleChange('code_snippet', e.target.value)}
            placeholder="Leave empty if no code snippet"
          />

          {showPreview && (
            <div className="preview-mini-box">
              <div className="preview-mini-label">Rendered Preview</div>
              <MathText text={form.question_text} />
              <CodeBlock code={form.code_snippet} />
            </div>
          )}

          <div className="grid-2">
            {['A', 'B', 'C', 'D'].map((key) => {
              const field = `option_${key.toLowerCase()}`;
              return (
                <div key={key} className="field-group">
                  <label className="field-label">Option {key}</label>
                  <input
                    type="text"
                    className="input-field"
                    value={form[field]}
                    onChange={(e) => handleChange(field, e.target.value)}
                    required
                  />
                </div>
              );
            })}
          </div>

          <div className="grid-4">
            <div className="field-group">
              <label className="field-label">Correct Option</label>
              <select
                className="input-field"
                value={form.correct_option}
                onChange={(e) => handleChange('correct_option', e.target.value)}
              >
                <option value="A">A</option>
                <option value="B">B</option>
                <option value="C">C</option>
                <option value="D">D</option>
              </select>
            </div>
            <div className="field-group">
              <label className="field-label">Subject</label>
              <input
                type="text"
                className="input-field"
                value={form.subject}
                onChange={(e) => handleChange('subject', e.target.value)}
              />
            </div>
            <div className="field-group">
              <label className="field-label">Topic</label>
              <input
                type="text"
                className="input-field"
                value={form.topic}
                onChange={(e) => handleChange('topic', e.target.value)}
              />
            </div>
            <div className="field-group">
              <label className="field-label">Difficulty</label>
              <select
                className="input-field"
                value={form.difficulty}
                onChange={(e) => handleChange('difficulty', e.target.value)}
              >
                <option value="Easy">Easy</option>
                <option value="Medium">Medium</option>
                <option value="Hard">Hard</option>
              </select>
            </div>
          </div>

          <label className="field-label">Explanation</label>
          <textarea
            className="textarea-field"
            rows={3}
            value={form.explanation}
            onChange={(e) => handleChange('explanation', e.target.value)}
          />

          <div className="modal-footer">
            <button type="button" className="btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn-primary" disabled={saving}>
              <Save size={15} />
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
