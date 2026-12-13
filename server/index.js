const express = require('express');
const fs = require('fs');
const path = require('path');
const {
  DATA_DIR,
  getDb,
  computeQuestionHash,
  regradeAttempt
} = require('./db');

const app = express();
const PORT = Number(process.env.PORT) || 5000;
const HOST = process.env.HOST || '127.0.0.1';
const MAX_IMPORT_QUESTIONS = 75;

// Block cross-site requests from external websites visiting localhost in the user's browser
app.use('/api', (req, res, next) => {
  const origin = req.headers.origin;
  if (origin) {
    try {
      const parsed = new URL(origin);
      const allowedHosts = new Set(['localhost', '127.0.0.1', '[::1]']);
      if (!allowedHosts.has(parsed.hostname)) {
        return res.status(403).json({ error: 'Cross-origin request blocked.' });
      }
    } catch (_) {
      return res.status(403).json({ error: 'Invalid Origin header.' });
    }
  }
  next();
});

app.use(express.json({ limit: '15mb' }));
app.use(express.text({ type: 'text/plain', limit: '15mb' }));

function stripCodeFences(raw) {
  if (typeof raw !== 'string') return raw;
  let cleaned = raw.trim();
  const fenceMatch = cleaned.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fenceMatch) {
    cleaned = fenceMatch[1].trim();
  }
  return cleaned;
}

function parseAndValidateImportPayload(rawInput, overrideTitle = '') {
  let parsed = rawInput;
  if (typeof rawInput === 'string') {
    const cleaned = stripCodeFences(rawInput);
    try {
      parsed = JSON.parse(cleaned);
    } catch (err) {
      return {
        valid: false,
        errors: [`Invalid JSON syntax: ${err.message}`],
        warnings: [],
        setTitle: '',
        questions: []
      };
    }
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return {
      valid: false,
      errors: ['Root JSON must be an object with "setTitle" and "questions" array.'],
      warnings: [],
      setTitle: '',
      questions: []
    };
  }

  const setTitle = String(overrideTitle || parsed.setTitle || '').trim() || `Practice Set (${new Date().toLocaleDateString()})`;
  const rawQuestions = parsed.questions;

  if (!Array.isArray(rawQuestions) || rawQuestions.length === 0) {
    return {
      valid: false,
      errors: ['"questions" must be a non-empty array.'],
      warnings: [],
      setTitle,
      questions: []
    };
  }

  if (rawQuestions.length > MAX_IMPORT_QUESTIONS) {
    return {
      valid: false,
      errors: [`Too many questions (${rawQuestions.length}). Maximum allowed per import is ${MAX_IMPORT_QUESTIONS} questions.`],
      warnings: [],
      setTitle,
      questions: []
    };
  }

  const db = getDb();
  const existingHashes = new Set(
    db.prepare(`
      SELECT q.normalized_hash
      FROM questions q
      JOIN question_sets qs ON qs.id = q.set_id
      WHERE qs.is_archived = 0
    `).all().map((r) => r.normalized_hash)
  );

  const batchHashes = new Map();
  const errors = [];
  const warnings = [];
  const normalizedQuestions = [];

  rawQuestions.forEach((item, idx) => {
    const qNum = idx + 1;
    if (!item || typeof item !== 'object') {
      errors.push(`Q${qNum}: Question item must be an object.`);
      return;
    }

    const questionText = String(item.question || '').trim();
    if (!questionText) {
      errors.push(`Q${qNum}: Missing "question" text.`);
    }

    const opts = item.options;
    if (!opts || typeof opts !== 'object') {
      errors.push(`Q${qNum}: Missing "options" object with keys A, B, C, D.`);
      return;
    }

    const optA = String(opts.A ?? '').trim();
    const optB = String(opts.B ?? '').trim();
    const optC = String(opts.C ?? '').trim();
    const optD = String(opts.D ?? '').trim();

    if (!optA || !optB || !optC || !optD) {
      errors.push(`Q${qNum}: All four options (A, B, C, D) must be non-empty.`);
    } else {
      const distinctSet = new Set([optA, optB, optC, optD].map((o) => o.toLowerCase()));
      if (distinctSet.size < 4) {
        warnings.push(`Q${qNum}: Has duplicate option text among A–D.`);
      }
    }

    const correctOption = String(item.correctOption || '').trim().toUpperCase();
    if (!['A', 'B', 'C', 'D'].includes(correctOption)) {
      errors.push(`Q${qNum}: "correctOption" must be "A", "B", "C", or "D" (found "${item.correctOption ?? ''}").`);
    }

    const code = typeof item.code === 'string' ? item.code : '';
    const subject = String(item.subject || 'General').trim() || 'General';
    const topic = String(item.topic || 'General').trim() || 'General';
    const rawDiff = String(item.difficulty || 'Medium').trim();
    const difficulty = ['Easy', 'Medium', 'Hard'].includes(rawDiff)
      ? rawDiff
      : rawDiff.charAt(0).toUpperCase() + rawDiff.slice(1).toLowerCase();
    const explanation = String(item.explanation || '').trim();

    const normHash = computeQuestionHash({
      question: questionText,
      code,
      options: { A: optA, B: optB, C: optC, D: optD }
    });
    let duplicateType = null;
    if (normHash && batchHashes.has(normHash)) {
      duplicateType = 'in_batch';
      warnings.push(`Q${qNum}: Duplicate of Q${batchHashes.get(normHash)} inside this import.`);
    } else if (normHash && existingHashes.has(normHash)) {
      duplicateType = 'in_database';
      warnings.push(`Q${qNum}: Already exists in your saved question bank.`);
    }
    if (normHash && !batchHashes.has(normHash)) {
      batchHashes.set(normHash, qNum);
    }

    normalizedQuestions.push({
      index: qNum,
      question: questionText,
      normalizedHash: normHash,
      code,
      options: { A: optA, B: optB, C: optC, D: optD },
      correctOption,
      subject,
      topic,
      difficulty: ['Easy', 'Medium', 'Hard'].includes(difficulty) ? difficulty : 'Medium',
      explanation,
      duplicateType
    });
  });

  const duplicateCount = normalizedQuestions.filter((q) => q.duplicateType !== null).length;

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    duplicateCount,
    setTitle,
    questions: normalizedQuestions
  };
}

// ---------- HEALTH ----------
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, app: 'Examnexa' });
});

// ---------- QUESTION SETS & IMPORT ----------
app.get('/api/sets', (_req, res) => {
  const db = getDb();
  const sets = db.prepare(`
    SELECT
      qs.id,
      qs.title,
      qs.created_at,
      COUNT(DISTINCT q.id) AS question_count,
      GROUP_CONCAT(DISTINCT q.subject) AS subjects,
      (SELECT COUNT(*) FROM attempts a WHERE a.set_id = qs.id AND a.status = 'completed') AS completed_attempts,
      (SELECT net_score FROM attempts a WHERE a.set_id = qs.id AND a.status = 'completed' ORDER BY a.completed_at DESC LIMIT 1) AS last_net_score,
      (SELECT max_score FROM attempts a WHERE a.set_id = qs.id AND a.status = 'completed' ORDER BY a.completed_at DESC LIMIT 1) AS last_max_score
    FROM question_sets qs
    LEFT JOIN questions q ON q.set_id = qs.id
    WHERE qs.is_archived = 0
    GROUP BY qs.id
    ORDER BY qs.created_at DESC, qs.id DESC
  `).all();

  res.json({ sets });
});

app.post('/api/sets/validate', (req, res) => {
  const { rawJson, setTitle } = req.body || {};
  const result = parseAndValidateImportPayload(rawJson, setTitle);
  res.json(result);
});

app.post('/api/sets/import', (req, res) => {
  const { rawJson, setTitle, skipDuplicates = true } = req.body || {};
  const validation = parseAndValidateImportPayload(rawJson, setTitle);

  if (!validation.valid) {
    return res.status(400).json(validation);
  }

  const questionsToInsert = skipDuplicates
    ? validation.questions.filter((q) => q.duplicateType === null)
    : validation.questions;

  if (questionsToInsert.length === 0) {
    return res.status(400).json({
      valid: false,
      errors: ['All questions in this import were flagged as duplicates. Nothing new to save.']
    });
  }

  const db = getDb();
  db.exec('BEGIN');
  try {
    const insertSet = db.prepare('INSERT INTO question_sets (title) VALUES (?)');
    const setRes = insertSet.run(validation.setTitle);
    const setId = Number(setRes.lastInsertRowid);

    const insertQ = db.prepare(`
      INSERT INTO questions (
        set_id, question_text, normalized_hash, code_snippet,
        option_a, option_b, option_c, option_d,
        correct_option, subject, topic, difficulty, explanation
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (const q of questionsToInsert) {
      insertQ.run(
        setId,
        q.question,
        q.normalizedHash,
        q.code,
        q.options.A,
        q.options.B,
        q.options.C,
        q.options.D,
        q.correctOption,
        q.subject,
        q.topic,
        q.difficulty,
        q.explanation
      );
    }

    db.exec('COMMIT');
    res.status(201).json({
      ok: true,
      setId,
      setTitle: validation.setTitle,
      importedCount: questionsToInsert.length,
      skippedDuplicates: validation.questions.length - questionsToInsert.length
    });
  } catch (err) {
    db.exec('ROLLBACK');
    res.status(500).json({ error: `Failed to save question set: ${err.message}` });
  }
});

app.delete('/api/sets/:id', (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT id, is_archived FROM question_sets WHERE id = ?').get(id);
  if (!existing || existing.is_archived) {
    return res.status(404).json({ error: 'Question set not found' });
  }

  const refRow = db.prepare(`
    SELECT COUNT(*) AS cnt
    FROM attempt_answers aa
    JOIN questions q ON q.id = aa.question_id
    WHERE q.set_id = ?
  `).get(id);

  if (Number(refRow?.cnt || 0) > 0) {
    // Soft-archive so historical test answers, reviews, and analytics stay 100% intact
    db.prepare('UPDATE question_sets SET is_archived = 1 WHERE id = ?').run(id);
    return res.json({ ok: true, archived: true });
  }

  db.prepare('DELETE FROM question_sets WHERE id = ?').run(id);
  res.json({ ok: true, archived: false });
});

// ---------- QUESTIONS (FLAG & EDIT WITH AUTO-REGRADE) ----------
app.patch('/api/questions/:id', (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM questions WHERE id = ?').get(id);
  if (!existing) {
    return res.status(404).json({ error: 'Question not found' });
  }

  const body = req.body || {};
  const questionText = body.question_text !== undefined ? String(body.question_text).trim() : existing.question_text;
  const codeSnippet = body.code_snippet !== undefined ? String(body.code_snippet) : existing.code_snippet;
  const optionA = body.option_a !== undefined ? String(body.option_a).trim() : existing.option_a;
  const optionB = body.option_b !== undefined ? String(body.option_b).trim() : existing.option_b;
  const optionC = body.option_c !== undefined ? String(body.option_c).trim() : existing.option_c;
  const optionD = body.option_d !== undefined ? String(body.option_d).trim() : existing.option_d;
  const correctOption = body.correct_option !== undefined
    ? String(body.correct_option).trim().toUpperCase()
    : existing.correct_option;
  const subject = body.subject !== undefined ? String(body.subject).trim() || 'General' : existing.subject;
  const topic = body.topic !== undefined ? String(body.topic).trim() || 'General' : existing.topic;
  const difficulty = body.difficulty !== undefined ? String(body.difficulty).trim() || 'Medium' : existing.difficulty;
  const explanation = body.explanation !== undefined ? String(body.explanation) : existing.explanation;
  const isFlagged = body.is_flagged !== undefined ? (body.is_flagged ? 1 : 0) : existing.is_flagged;
  const flagNote = body.flag_note !== undefined ? String(body.flag_note) : existing.flag_note;

  if (!['A', 'B', 'C', 'D'].includes(correctOption)) {
    return res.status(400).json({ error: 'correct_option must be A, B, C, or D' });
  }
  if (!questionText || !optionA || !optionB || !optionC || !optionD) {
    return res.status(400).json({ error: 'Question text and all 4 options must be non-empty' });
  }

  const normHash = computeQuestionHash({
    question: questionText,
    code: codeSnippet,
    options: { A: optionA, B: optionB, C: optionC, D: optionD }
  });
  const answerChanged = correctOption !== existing.correct_option;

  db.exec('BEGIN');
  try {
    db.prepare(`
      UPDATE questions
      SET
        question_text = ?,
        normalized_hash = ?,
        code_snippet = ?,
        option_a = ?,
        option_b = ?,
        option_c = ?,
        option_d = ?,
        correct_option = ?,
        subject = ?,
        topic = ?,
        difficulty = ?,
        explanation = ?,
        is_flagged = ?,
        flag_note = ?,
        updated_at = datetime('now')
      WHERE id = ?
    `).run(
      questionText,
      normHash,
      codeSnippet,
      optionA,
      optionB,
      optionC,
      optionD,
      correctOption,
      subject,
      topic,
      difficulty,
      explanation,
      isFlagged,
      flagNote,
      id
    );

    let regradedAttemptIds = [];
    if (answerChanged) {
      const affected = db.prepare(`
        SELECT DISTINCT a.id
        FROM attempts a
        JOIN attempt_answers aa ON aa.attempt_id = a.id
        WHERE aa.question_id = ? AND a.status = 'completed'
        ORDER BY a.id ASC
      `).all(id);

      for (const row of affected) {
        regradeAttempt(db, row.id);
        regradedAttemptIds.push(row.id);
      }
    }

    db.exec('COMMIT');
    const updated = db.prepare('SELECT * FROM questions WHERE id = ?').get(id);
    res.json({ ok: true, question: updated, regradedAttemptIds });
  } catch (err) {
    db.exec('ROLLBACK');
    res.status(500).json({ error: `Failed to update question: ${err.message}` });
  }
});

// ---------- ATTEMPTS & EXAM ----------
app.post('/api/attempts', (req, res) => {
  const db = getDb();
  const {
    setId = null,
    questionIds = null,
    title = '',
    mode = 'normal',
    questionCount = 75,
    shuffle = false,
    durationMinutes = 90,
    marksCorrect = 4,
    marksWrong = -1
  } = req.body || {};

  let selectedQuestions = [];
  let resolvedTitle = String(title || '').trim();

  if (Array.isArray(questionIds) && questionIds.length > 0) {
    const cleanIds = [...new Set(questionIds.map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, 75);
    if (cleanIds.length === 0) {
      return res.status(400).json({ error: 'No valid question IDs provided.' });
    }
    const placeholders = cleanIds.map(() => '?').join(',');
    selectedQuestions = db.prepare(`SELECT id FROM questions WHERE id IN (${placeholders})`).all(...cleanIds);
    if (!resolvedTitle) {
      resolvedTitle = mode === 'wrong_retry'
        ? 'Retry Wrong & Unattempted'
        : mode === 'weak_retry'
          ? 'Weak Questions Practice'
          : mode === 'flagged_retry'
            ? 'Flagged Questions Review'
            : 'Custom Practice Test';
    }
  } else if (setId) {
    const setRow = db.prepare('SELECT * FROM question_sets WHERE id = ? AND is_archived = 0').get(Number(setId));
    if (!setRow) {
      return res.status(404).json({ error: 'Question set not found.' });
    }
    selectedQuestions = db.prepare('SELECT id FROM questions WHERE set_id = ? ORDER BY id ASC').all(Number(setId));
    if (!resolvedTitle) {
      resolvedTitle = setRow.title;
    }
  } else {
    return res.status(400).json({ error: 'Provide either setId or questionIds.' });
  }

  if (selectedQuestions.length === 0) {
    return res.status(400).json({ error: 'No questions available to start test.' });
  }

  if (shuffle) {
    for (let i = selectedQuestions.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [selectedQuestions[i], selectedQuestions[j]] = [selectedQuestions[j], selectedQuestions[i]];
    }
  }

  const desiredCount = Math.max(1, Math.min(Number(questionCount) || selectedQuestions.length, selectedQuestions.length, 75));
  selectedQuestions = selectedQuestions.slice(0, desiredCount);

  const durationSeconds = Math.max(60, Math.round((Number(durationMinutes) || 90) * 60));
  const mc = Number(marksCorrect) || 4;
  const mw = Number(marksWrong);
  const resolvedMarksWrong = Number.isFinite(mw) ? -Math.abs(mw) : -1;
  const maxScore = Number((selectedQuestions.length * mc).toFixed(2));

  db.exec('BEGIN');
  try {
    const attemptRes = db.prepare(`
      INSERT INTO attempts (
        set_id, title, mode, status, total_questions,
        duration_seconds, time_remaining_seconds,
        marks_correct, marks_wrong, max_score
      ) VALUES (?, ?, ?, 'in_progress', ?, ?, ?, ?, ?, ?)
    `).run(
      setId ? Number(setId) : null,
      resolvedTitle,
      mode,
      selectedQuestions.length,
      durationSeconds,
      durationSeconds,
      mc,
      resolvedMarksWrong,
      maxScore
    );

    const attemptId = Number(attemptRes.lastInsertRowid);
    const insertAns = db.prepare(`
      INSERT INTO attempt_answers (
        attempt_id, question_id, question_order, palette_status, visit_count
      ) VALUES (?, ?, ?, ?, ?)
    `);

    selectedQuestions.forEach((q, idx) => {
      insertAns.run(attemptId, q.id, idx + 1, idx === 0 ? 'not_answered' : 'not_visited', idx === 0 ? 1 : 0);
    });

    db.exec('COMMIT');
    res.status(201).json({ ok: true, attemptId });
  } catch (err) {
    db.exec('ROLLBACK');
    res.status(500).json({ error: `Failed to create attempt: ${err.message}` });
  }
});

app.get('/api/attempts', (_req, res) => {
  const db = getDb();
  const attempts = db.prepare(`
    SELECT *
    FROM attempts
    ORDER BY
      CASE WHEN status != 'completed' THEN 0 ELSE 1 END ASC,
      started_at DESC,
      id DESC
  `).all();
  res.json({ attempts });
});

app.get('/api/attempts/:id', (req, res) => {
  const db = getDb();
  const attemptId = Number(req.params.id);
  const attempt = db.prepare('SELECT * FROM attempts WHERE id = ?').get(attemptId);
  if (!attempt) {
    return res.status(404).json({ error: 'Attempt not found' });
  }

  if (attempt.status !== 'completed') {
    // STRICTLY HIDE correct_option and explanation while test is not completed!
    const items = db.prepare(`
      SELECT
        aa.id AS answer_row_id,
        aa.question_id,
        aa.question_order,
        aa.selected_option,
        aa.first_selected_option,
        aa.palette_status,
        aa.time_spent_seconds,
        aa.visit_count,
        aa.answer_change_count,
        q.question_text,
        q.code_snippet,
        q.option_a,
        q.option_b,
        q.option_c,
        q.option_d,
        q.subject,
        q.topic,
        q.difficulty
      FROM attempt_answers aa
      JOIN questions q ON q.id = aa.question_id
      WHERE aa.attempt_id = ?
      ORDER BY aa.question_order ASC
    `).all(attemptId);

    return res.json({ attempt, items });
  }

  // Completed attempt: include full review + historical per-question stats!
  const items = db.prepare(`
    SELECT
      aa.*,
      q.question_text,
      q.code_snippet,
      q.option_a,
      q.option_b,
      q.option_c,
      q.option_d,
      q.correct_option,
      q.subject,
      q.topic,
      q.difficulty,
      q.explanation,
      q.is_flagged,
      q.flag_note
    FROM attempt_answers aa
    JOIN questions q ON q.id = aa.question_id
    WHERE aa.attempt_id = ?
    ORDER BY aa.question_order ASC
  `).all(attemptId);

  const histStmt = db.prepare(`
    SELECT
      COUNT(*) AS total_historical_attempts,
      SUM(CASE WHEN aa2.is_evaluated = 1 THEN 1 ELSE 0 END) AS historical_evaluated,
      SUM(CASE WHEN aa2.is_correct = 1 THEN 1 ELSE 0 END) AS historical_correct,
      AVG(aa2.time_spent_seconds) AS historical_avg_time
    FROM attempt_answers aa2
    JOIN attempts a2 ON a2.id = aa2.attempt_id
    WHERE aa2.question_id = ? AND a2.status = 'completed'
  `);

  let newTotal = 0;
  let newAttempted = 0;
  let newCorrect = 0;
  let newTimeSum = 0;

  let repTotal = 0;
  let repAttempted = 0;
  let repCorrect = 0;
  let repTimeSum = 0;

  let rightToWrong = 0;
  let wrongToRight = 0;
  let wrongToWrong = 0;

  const enrichedItems = items.map((item) => {
    const h = histStmt.get(item.question_id);
    const histEval = Number(h?.historical_evaluated || 0);
    const histCorrect = Number(h?.historical_correct || 0);

    if (item.is_repeated) {
      repTotal += 1;
      if (item.is_evaluated) {
        repAttempted += 1;
        if (item.is_correct === 1) repCorrect += 1;
        repTimeSum += Number(item.time_spent_seconds || 0);
      }
    } else {
      newTotal += 1;
      if (item.is_evaluated) {
        newAttempted += 1;
        if (item.is_correct === 1) newCorrect += 1;
        newTimeSum += Number(item.time_spent_seconds || 0);
      }
    }

    if (item.answer_transition === 'right_to_wrong') rightToWrong += 1;
    else if (item.answer_transition === 'wrong_to_right') wrongToRight += 1;
    else if (item.answer_transition === 'wrong_to_wrong') wrongToWrong += 1;

    return {
      ...item,
      historical_attempts: Number(h?.total_historical_attempts || 0),
      historical_evaluated: histEval,
      historical_accuracy_pct: histEval > 0 ? Number(((histCorrect / histEval) * 100).toFixed(1)) : null,
      historical_avg_time: h?.historical_avg_time != null ? Math.round(Number(h.historical_avg_time)) : 0
    };
  });

  res.json({
    attempt,
    items: enrichedItems,
    breakdown: {
      newQuestions: {
        total: newTotal,
        attempted: newAttempted,
        correct: newCorrect,
        accuracyPct: newAttempted > 0 ? Number(((newCorrect / newAttempted) * 100).toFixed(2)) : null,
        avgTime: newAttempted > 0 ? Number((newTimeSum / newAttempted).toFixed(1)) : 0
      },
      repeatedQuestions: {
        total: repTotal,
        attempted: repAttempted,
        correct: repCorrect,
        accuracyPct: repAttempted > 0 ? Number(((repCorrect / repAttempted) * 100).toFixed(2)) : null,
        avgTime: repAttempted > 0 ? Number((repTimeSum / repAttempted).toFixed(1)) : 0
      },
      transitions: {
        rightToWrong,
        wrongToRight,
        wrongToWrong
      }
    }
  });
});

function handleSaveProgress(req, res) {
  const db = getDb();
  const attemptId = Number(req.params.id);
  const attempt = db.prepare('SELECT * FROM attempts WHERE id = ?').get(attemptId);
  if (!attempt) {
    return res.status(404).json({ error: 'Attempt not found' });
  }
  if (attempt.status === 'completed') {
    return res.status(400).json({ error: 'Attempt is already completed' });
  }

  let body = req.body;
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch (_) {
      body = {};
    }
  }
  const {
    timeRemainingSeconds,
    currentIndex,
    instructionsAccepted,
    status,
    answers
  } = body || {};

  db.exec('BEGIN');
  try {
    const nextStatus = status === 'saved_for_later' ? 'saved_for_later' : 'in_progress';
    const nextRemaining = timeRemainingSeconds !== undefined
      ? Math.max(0, Math.round(Number(timeRemainingSeconds)))
      : attempt.time_remaining_seconds;
    const nextIndex = currentIndex !== undefined
      ? Math.max(0, Math.round(Number(currentIndex)))
      : attempt.current_index;
    const nextAccepted = instructionsAccepted !== undefined
      ? (instructionsAccepted ? 1 : 0)
      : attempt.instructions_accepted;

    db.prepare(`
      UPDATE attempts
      SET
        status = ?,
        time_remaining_seconds = ?,
        current_index = ?,
        instructions_accepted = ?
      WHERE id = ?
    `).run(nextStatus, nextRemaining, nextIndex, nextAccepted, attemptId);

    if (Array.isArray(answers) && answers.length > 0) {
      const updateAns = db.prepare(`
        UPDATE attempt_answers
        SET
          selected_option = ?,
          first_selected_option = ?,
          palette_status = ?,
          time_spent_seconds = ?,
          visit_count = ?,
          answer_change_count = ?
        WHERE attempt_id = ? AND question_id = ?
      `);

      for (const a of answers) {
        const sel = ['A', 'B', 'C', 'D'].includes(a.selected_option) ? a.selected_option : null;
        const firstSel = ['A', 'B', 'C', 'D'].includes(a.first_selected_option) ? a.first_selected_option : null;
        const pal = ['not_visited', 'not_answered', 'answered', 'marked', 'answered_marked'].includes(a.palette_status)
          ? a.palette_status
          : 'not_visited';
        updateAns.run(
          sel,
          firstSel,
          pal,
          Math.max(0, Math.round(Number(a.time_spent_seconds) || 0)),
          Math.max(0, Math.round(Number(a.visit_count) || 0)),
          Math.max(0, Math.round(Number(a.answer_change_count) || 0)),
          attemptId,
          Number(a.question_id)
        );
      }
    }

    db.exec('COMMIT');
    res.json({ ok: true });
  } catch (err) {
    db.exec('ROLLBACK');
    res.status(500).json({ error: `Failed to save progress: ${err.message}` });
  }
}

app.put('/api/attempts/:id/progress', handleSaveProgress);
app.post('/api/attempts/:id/progress', handleSaveProgress);

app.post('/api/attempts/:id/submit', (req, res) => {
  const db = getDb();
  const attemptId = Number(req.params.id);
  const attempt = db.prepare('SELECT * FROM attempts WHERE id = ?').get(attemptId);
  if (!attempt) {
    return res.status(404).json({ error: 'Attempt not found' });
  }
  if (attempt.status === 'completed') {
    return res.json({ ok: true, attempt });
  }

  const { timeRemainingSeconds, answers } = req.body || {};

  db.exec('BEGIN');
  try {
    if (timeRemainingSeconds !== undefined) {
      db.prepare('UPDATE attempts SET time_remaining_seconds = ? WHERE id = ?')
        .run(Math.max(0, Math.round(Number(timeRemainingSeconds))), attemptId);
    }

    if (Array.isArray(answers) && answers.length > 0) {
      const updateAns = db.prepare(`
        UPDATE attempt_answers
        SET
          selected_option = ?,
          first_selected_option = ?,
          palette_status = ?,
          time_spent_seconds = ?,
          visit_count = ?,
          answer_change_count = ?
        WHERE attempt_id = ? AND question_id = ?
      `);

      for (const a of answers) {
        const sel = ['A', 'B', 'C', 'D'].includes(a.selected_option) ? a.selected_option : null;
        const firstSel = ['A', 'B', 'C', 'D'].includes(a.first_selected_option) ? a.first_selected_option : null;
        const pal = ['not_visited', 'not_answered', 'answered', 'marked', 'answered_marked'].includes(a.palette_status)
          ? a.palette_status
          : 'not_visited';
        updateAns.run(
          sel,
          firstSel,
          pal,
          Math.max(0, Math.round(Number(a.time_spent_seconds) || 0)),
          Math.max(0, Math.round(Number(a.visit_count) || 0)),
          Math.max(0, Math.round(Number(a.answer_change_count) || 0)),
          attemptId,
          Number(a.question_id)
        );
      }
    }

    const graded = regradeAttempt(db, attemptId);
    db.exec('COMMIT');
    res.json({ ok: true, attempt: graded });
  } catch (err) {
    db.exec('ROLLBACK');
    res.status(500).json({ error: `Failed to submit attempt: ${err.message}` });
  }
});

app.delete('/api/attempts/:id', (req, res) => {
  const db = getDb();
  const id = Number(req.params.id);
  const info = db.prepare('DELETE FROM attempts WHERE id = ?').run(id);
  if (info.changes === 0) {
    return res.status(404).json({ error: 'Attempt not found' });
  }
  res.json({ ok: true });
});

// ---------- DEEP ANALYTICS ----------
app.get('/api/analytics', (_req, res) => {
  const db = getDb();

  const completedAttempts = db.prepare(`
    SELECT *
    FROM attempts
    WHERE status = 'completed'
    ORDER BY completed_at ASC, id ASC
  `).all();

  const evalRows = db.prepare(`
    SELECT
      aa.*,
      q.subject,
      q.topic,
      q.difficulty
    FROM attempt_answers aa
    JOIN attempts a ON a.id = aa.attempt_id
    JOIN questions q ON q.id = aa.question_id
    WHERE a.status = 'completed'
  `).all();

  let totalEvaluated = 0;
  let totalCorrect = 0;
  let totalWrong = 0;
  let totalUnattempted = 0;
  let totalTimeEvaluated = 0;
  let totalTimeCorrect = 0;
  let totalTimeWrong = 0;

  let newTotal = 0, newEvaluated = 0, newCorrect = 0, newTimeEval = 0;
  let repTotal = 0, repEvaluated = 0, repCorrect = 0, repTimeEval = 0;

  let rightToWrong = 0, wrongToRight = 0, wrongToWrong = 0, totalChanged = 0;

  const subjectMap = new Map();
  const topicMap = new Map();

  for (const r of evalRows) {
    const t = Number(r.time_spent_seconds || 0);

    if (!subjectMap.has(r.subject)) {
      subjectMap.set(r.subject, { subject: r.subject, total: 0, attempted: 0, correct: 0, wrong: 0, timeEval: 0 });
    }
    const subj = subjectMap.get(r.subject);
    subj.total += 1;

    const topicKey = `${r.subject}|||${r.topic}`;
    if (!topicMap.has(topicKey)) {
      topicMap.set(topicKey, { subject: r.subject, topic: r.topic, total: 0, attempted: 0, correct: 0, wrong: 0, timeEval: 0 });
    }
    const top = topicMap.get(topicKey);
    top.total += 1;

    if (r.is_repeated) repTotal += 1;
    else newTotal += 1;

    if (Number(r.answer_change_count || 0) > 0) totalChanged += 1;
    if (r.answer_transition === 'right_to_wrong') rightToWrong += 1;
    else if (r.answer_transition === 'wrong_to_right') wrongToRight += 1;
    else if (r.answer_transition === 'wrong_to_wrong') wrongToWrong += 1;

    if (r.is_evaluated) {
      totalEvaluated += 1;
      totalTimeEvaluated += t;
      subj.attempted += 1;
      subj.timeEval += t;
      top.attempted += 1;
      top.timeEval += t;

      if (r.is_repeated) {
        repEvaluated += 1;
        repTimeEval += t;
      } else {
        newEvaluated += 1;
        newTimeEval += t;
      }

      if (r.is_correct === 1) {
        totalCorrect += 1;
        totalTimeCorrect += t;
        subj.correct += 1;
        top.correct += 1;
        if (r.is_repeated) repCorrect += 1;
        else newCorrect += 1;
      } else {
        totalWrong += 1;
        totalTimeWrong += t;
        subj.wrong += 1;
        top.wrong += 1;
      }
    } else {
      totalUnattempted += 1;
    }
  }

  const totalPracticeSeconds = completedAttempts.reduce((acc, a) => acc + Number(a.total_time_spent_seconds || 0), 0);
  const totalNegativeMarksLost = Number(
    completedAttempts.reduce((acc, a) => acc + Number(a.negative_marks_lost || 0), 0).toFixed(2)
  );

  const fullMocks = completedAttempts.filter((a) => Number(a.total_questions) === 75);
  let bestFullMock = null;
  if (fullMocks.length > 0) {
    const best = fullMocks.reduce((a, b) => (Number(b.net_score) > Number(a.net_score) ? b : a));
    bestFullMock = {
      attemptId: best.id,
      netScore: best.net_score,
      maxScore: best.max_score,
      title: best.title
    };
  }

  let bestNormalized = null;
  if (completedAttempts.length > 0) {
    const bestN = completedAttempts.reduce((a, b) => (Number(b.normalized_score_pct) > Number(a.normalized_score_pct) ? b : a));
    bestNormalized = {
      attemptId: bestN.id,
      normalizedScorePct: bestN.normalized_score_pct,
      netScore: bestN.net_score,
      maxScore: bestN.max_score,
      title: bestN.title
    };
  }

  // True weighted overall accuracy = totalCorrect / totalEvaluated
  const overallAccuracyPct = totalEvaluated > 0 ? Number(((totalCorrect / totalEvaluated) * 100).toFixed(2)) : 0;
  const overallAvgAnswerTime = totalEvaluated > 0 ? Number((totalTimeEvaluated / totalEvaluated).toFixed(1)) : 0;
  const avgTimeCorrect = totalCorrect > 0 ? Number((totalTimeCorrect / totalCorrect).toFixed(1)) : 0;
  const avgTimeWrong = totalWrong > 0 ? Number((totalTimeWrong / totalWrong).toFixed(1)) : 0;

  const trends = completedAttempts.map((a, idx) => ({
    index: idx + 1,
    attemptId: a.id,
    label: `#${idx + 1}`,
    title: a.title,
    date: a.completed_at,
    totalQuestions: a.total_questions,
    netScore: a.net_score,
    grossScore: a.gross_score,
    negativeMarksLost: a.negative_marks_lost,
    maxScore: a.max_score,
    normalizedScorePct: a.normalized_score_pct,
    accuracyPct: a.accuracy_pct,
    avgTimeAttempted: a.avg_time_attempted,
    avgTimeCorrect: a.avg_time_correct,
    avgTimeWrong: a.avg_time_wrong
  }));

  const subjectStats = Array.from(subjectMap.values())
    .map((s) => ({
      ...s,
      accuracyPct: s.attempted > 0 ? Number(((s.correct / s.attempted) * 100).toFixed(1)) : 0,
      avgTime: s.attempted > 0 ? Math.round(s.timeEval / s.attempted) : 0
    }))
    .sort((a, b) => b.accuracyPct - a.accuracyPct);

  const topicStats = Array.from(topicMap.values())
    .map((t) => ({
      ...t,
      accuracyPct: t.attempted > 0 ? Number(((t.correct / t.attempted) * 100).toFixed(1)) : 0,
      avgTime: t.attempted > 0 ? Math.round(t.timeEval / t.attempted) : 0
    }))
    .sort((a, b) => a.accuracyPct - b.accuracyPct);

  // Per-question historical bank (includes active questions + any archived question with completed attempts)
  const questionBankRows = db.prepare(`
    SELECT
      q.*,
      qs.title AS set_title,
      qs.is_archived AS set_is_archived,
      COUNT(CASE WHEN a.status = 'completed' THEN aa.id END) AS total_attempts,
      SUM(CASE WHEN a.status = 'completed' AND aa.is_evaluated = 1 THEN 1 ELSE 0 END) AS evaluated_count,
      SUM(CASE WHEN a.status = 'completed' AND aa.is_correct = 1 THEN 1 ELSE 0 END) AS correct_count,
      SUM(CASE WHEN a.status = 'completed' AND aa.is_correct = 0 THEN 1 ELSE 0 END) AS wrong_count,
      SUM(CASE WHEN a.status = 'completed' AND aa.answer_transition = 'right_to_wrong' THEN 1 ELSE 0 END) AS r2w_count,
      AVG(CASE WHEN a.status = 'completed' THEN aa.time_spent_seconds END) AS avg_time_seconds,
      (
        SELECT aa_last.is_correct
        FROM attempt_answers aa_last
        JOIN attempts a_last ON a_last.id = aa_last.attempt_id
        WHERE aa_last.question_id = q.id AND a_last.status = 'completed'
        ORDER BY a_last.completed_at DESC, a_last.id DESC
        LIMIT 1
      ) AS last_is_correct
    FROM questions q
    JOIN question_sets qs ON qs.id = q.set_id
    LEFT JOIN attempt_answers aa ON aa.question_id = q.id
    LEFT JOIN attempts a ON a.id = aa.attempt_id
    GROUP BY q.id
    HAVING qs.is_archived = 0 OR total_attempts > 0
    ORDER BY q.id DESC
  `).all();

  let activeQuestionsInBank = 0;

  const questionBank = questionBankRows.map((q) => {
    const evalCount = Number(q.evaluated_count || 0);
    const correctCount = Number(q.correct_count || 0);
    const wrongCount = Number(q.wrong_count || 0);
    const totalAttempts = Number(q.total_attempts || 0);
    const avgTime = q.avg_time_seconds != null ? Math.round(Number(q.avg_time_seconds)) : 0;
    const accuracyPct = evalCount > 0 ? Number(((correctCount / evalCount) * 100).toFixed(1)) : null;
    const lastIsCorrect = q.last_is_correct;
    const isArchived = Number(q.set_is_archived || 0) === 1;

    if (!isArchived) {
      activeQuestionsInBank += 1;
    }

    let masteryStatus = 'unseen';
    if (totalAttempts > 0) {
      if (evalCount === 0 || lastIsCorrect !== 1 || accuracyPct === null || accuracyPct < 80) {
        masteryStatus = 'weak';
      } else if (avgTime > 90) {
        masteryStatus = 'needs_speed';
      } else if (correctCount < 2) {
        masteryStatus = 'learning';
      } else {
        masteryStatus = 'mastered';
      }
    }

    return {
      ...q,
      set_title: isArchived ? `${q.set_title} (Archived)` : q.set_title,
      total_attempts: totalAttempts,
      evaluated_count: evalCount,
      correct_count: correctCount,
      wrong_count: wrongCount,
      r2w_count: Number(q.r2w_count || 0),
      avg_time_seconds: avgTime,
      historical_accuracy_pct: accuracyPct,
      mastery_status: masteryStatus
    };
  });

  res.json({
    summary: {
      testsCompleted: completedAttempts.length,
      totalQuestionsInBank: activeQuestionsInBank,
      questionsAttempted: totalEvaluated,
      totalCorrect,
      totalWrong,
      totalUnattempted,
      overallAccuracyPct,
      overallAvgAnswerTime,
      avgTimeCorrect,
      avgTimeWrong,
      bestFullMock,
      bestNormalized,
      totalPracticeSeconds,
      totalNegativeMarksLost
    },
    newVsRepeated: {
      newQuestions: {
        total: newTotal,
        attempted: newEvaluated,
        correct: newCorrect,
        wrong: newEvaluated - newCorrect,
        accuracyPct: newEvaluated > 0 ? Number(((newCorrect / newEvaluated) * 100).toFixed(2)) : null,
        avgTime: newEvaluated > 0 ? Number((newTimeEval / newEvaluated).toFixed(1)) : 0
      },
      repeatedQuestions: {
        total: repTotal,
        attempted: repEvaluated,
        correct: repCorrect,
        wrong: repEvaluated - repCorrect,
        accuracyPct: repEvaluated > 0 ? Number(((repCorrect / repEvaluated) * 100).toFixed(2)) : null,
        avgTime: repEvaluated > 0 ? Number((repTimeEval / repEvaluated).toFixed(1)) : 0
      }
    },
    transitions: {
      rightToWrong,
      wrongToRight,
      wrongToWrong,
      totalChanged
    },
    trends,
    subjectStats,
    topicStats,
    questionBank
  });
});

// ---------- LOCAL DATABASE BACKUP & RESTORE ----------
app.get('/api/backup/export', (_req, res) => {
  const db = getDb();
  const payload = {
    app: 'Examnexa',
    version: 2,
    exportedAt: new Date().toISOString(),
    data: {
      question_sets: db.prepare('SELECT * FROM question_sets ORDER BY id ASC').all(),
      questions: db.prepare('SELECT * FROM questions ORDER BY id ASC').all(),
      attempts: db.prepare('SELECT * FROM attempts ORDER BY id ASC').all(),
      attempt_answers: db.prepare('SELECT * FROM attempt_answers ORDER BY id ASC').all()
    }
  };
  const dateStamp = new Date().toISOString().slice(0, 10);
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Content-Disposition', `attachment; filename="examnexa-backup-${dateStamp}.json"`);
  res.send(JSON.stringify(payload, null, 2));
});

app.post('/api/backup/restore', (req, res) => {
  const backup = req.body;
  if (
    !backup ||
    backup.app !== 'Examnexa' ||
    !backup.data ||
    !Array.isArray(backup.data.question_sets) ||
    !Array.isArray(backup.data.questions) ||
    !Array.isArray(backup.data.attempts) ||
    !Array.isArray(backup.data.attempt_answers)
  ) {
    return res.status(400).json({ error: 'Invalid Examnexa backup JSON file.' });
  }

  const db = getDb();

  // Save a local safety snapshot before overwriting
  try {
    const safety = {
      app: 'Examnexa',
      version: 2,
      exportedAt: new Date().toISOString(),
      data: {
        question_sets: db.prepare('SELECT * FROM question_sets ORDER BY id ASC').all(),
        questions: db.prepare('SELECT * FROM questions ORDER BY id ASC').all(),
        attempts: db.prepare('SELECT * FROM attempts ORDER BY id ASC').all(),
        attempt_answers: db.prepare('SELECT * FROM attempt_answers ORDER BY id ASC').all()
      }
    };
    fs.writeFileSync(path.join(DATA_DIR, 'pre-restore-safety-backup.json'), JSON.stringify(safety, null, 2));
  } catch (_) {
    // non-fatal
  }

  db.exec('PRAGMA foreign_keys = OFF; BEGIN;');
  try {
    db.exec(`
      DELETE FROM attempt_answers;
      DELETE FROM attempts;
      DELETE FROM questions;
      DELETE FROM question_sets;
    `);

    const insSet = db.prepare('INSERT INTO question_sets (id, title, is_archived, created_at) VALUES (?, ?, ?, ?)');
    for (const r of backup.data.question_sets) {
      insSet.run(r.id, r.title, r.is_archived ? 1 : 0, r.created_at);
    }

    const insQ = db.prepare(`
      INSERT INTO questions (
        id, set_id, question_text, normalized_hash, code_snippet,
        option_a, option_b, option_c, option_d, correct_option,
        subject, topic, difficulty, explanation, is_flagged, flag_note, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const r of backup.data.questions) {
      const computedHash = computeQuestionHash({
        question: r.question_text,
        code: r.code_snippet || '',
        options: r
      });
      insQ.run(
        r.id, r.set_id, r.question_text, computedHash,
        r.code_snippet || '', r.option_a, r.option_b, r.option_c, r.option_d, r.correct_option,
        r.subject || 'General', r.topic || 'General', r.difficulty || 'Medium',
        r.explanation || '', r.is_flagged ? 1 : 0, r.flag_note || '', r.created_at, r.updated_at || r.created_at
      );
    }

    const insA = db.prepare(`
      INSERT INTO attempts (
        id, set_id, title, mode, status, total_questions, duration_seconds, time_remaining_seconds,
        marks_correct, marks_wrong, max_score, gross_score, net_score, negative_marks_lost,
        normalized_score_pct, correct_count, wrong_count, unattempted_count, accuracy_pct,
        attempt_rate_pct, total_time_spent_seconds, avg_time_attempted, avg_time_correct,
        avg_time_wrong, current_index, instructions_accepted, started_at, completed_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const r of backup.data.attempts) {
      insA.run(
        r.id, r.set_id, r.title, r.mode, r.status, r.total_questions, r.duration_seconds,
        r.time_remaining_seconds, r.marks_correct, r.marks_wrong, r.max_score, r.gross_score,
        r.net_score, r.negative_marks_lost, r.normalized_score_pct, r.correct_count,
        r.wrong_count, r.unattempted_count, r.accuracy_pct, r.attempt_rate_pct,
        r.total_time_spent_seconds, r.avg_time_attempted, r.avg_time_correct,
        r.avg_time_wrong, r.current_index, r.instructions_accepted, r.started_at, r.completed_at
      );
    }

    const insAA = db.prepare(`
      INSERT INTO attempt_answers (
        id, attempt_id, question_id, question_order, selected_option, first_selected_option,
        palette_status, is_evaluated, is_correct, marks_awarded, time_spent_seconds,
        visit_count, answer_change_count, answer_transition, is_repeated
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const r of backup.data.attempt_answers) {
      insAA.run(
        r.id, r.attempt_id, r.question_id, r.question_order, r.selected_option,
        r.first_selected_option, r.palette_status, r.is_evaluated, r.is_correct,
        r.marks_awarded, r.time_spent_seconds, r.visit_count, r.answer_change_count,
        r.answer_transition, r.is_repeated
      );
    }

    db.exec('COMMIT; PRAGMA foreign_keys = ON;');
    res.json({
      ok: true,
      restored: {
        sets: backup.data.question_sets.length,
        questions: backup.data.questions.length,
        attempts: backup.data.attempts.length
      }
    });
  } catch (err) {
    db.exec('ROLLBACK; PRAGMA foreign_keys = ON;');
    res.status(500).json({ error: `Restore failed: ${err.message}` });
  }
});

// ---------- SERVE BUILT FRONTEND ----------
const CLIENT_DIST = path.join(__dirname, '..', 'client', 'dist');
if (fs.existsSync(CLIENT_DIST)) {
  app.use(express.static(CLIENT_DIST));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api')) return next();
    res.sendFile(path.join(CLIENT_DIST, 'index.html'));
  });
}

app.listen(PORT, HOST, () => {
  getDb();
  console.log(`Examnexa server running on http://${HOST}:${PORT}`);
});
