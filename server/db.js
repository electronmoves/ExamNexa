const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { DatabaseSync } = require('node:sqlite');

const DATA_DIR = path.join(__dirname, '..', 'data');
const DB_PATH = process.env.EXAMNEXA_DB_PATH || path.join(DATA_DIR, 'examnexa.db');

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

let db = null;

/**
 * Normalizes a text fragment while preserving mathematical symbols, LaTeX commands,
 * operators (+, -, *, /, ^, _, =, <, >, etc.), numbers, and structure.
 */
function normalizeQuestionText(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Computes a collision-resistant duplicate fingerprint across question text,
 * code snippet, and all four options (sorted so option order permutations still match,
 * while distinct questions sharing stems like "Which of the following is correct?" never collide).
 */
function computeQuestionHash({ question = '', code = '', options = {} }) {
  const qNorm = normalizeQuestionText(question);
  const cNorm = normalizeQuestionText(code);
  const optsList = [
    normalizeQuestionText(options.A ?? options.option_a ?? ''),
    normalizeQuestionText(options.B ?? options.option_b ?? ''),
    normalizeQuestionText(options.C ?? options.option_c ?? ''),
    normalizeQuestionText(options.D ?? options.option_d ?? '')
  ].sort();

  if (!qNorm && !cNorm && optsList.every((o) => !o)) {
    return '';
  }

  const canonical = JSON.stringify([qNorm, cNorm, optsList]);
  return crypto.createHash('sha256').update(canonical).digest('hex');
}

function initSchema(database) {
  database.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA journal_mode = WAL;

    CREATE TABLE IF NOT EXISTS question_sets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      is_archived INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS questions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      set_id INTEGER NOT NULL REFERENCES question_sets(id) ON DELETE CASCADE,
      question_text TEXT NOT NULL,
      normalized_hash TEXT NOT NULL,
      code_snippet TEXT NOT NULL DEFAULT '',
      option_a TEXT NOT NULL,
      option_b TEXT NOT NULL,
      option_c TEXT NOT NULL,
      option_d TEXT NOT NULL,
      correct_option TEXT NOT NULL CHECK (correct_option IN ('A', 'B', 'C', 'D')),
      subject TEXT NOT NULL DEFAULT 'General',
      topic TEXT NOT NULL DEFAULT 'General',
      difficulty TEXT NOT NULL DEFAULT 'Medium',
      explanation TEXT NOT NULL DEFAULT '',
      is_flagged INTEGER NOT NULL DEFAULT 0,
      flag_note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_questions_set_id ON questions(set_id);
    CREATE INDEX IF NOT EXISTS idx_questions_norm_hash ON questions(normalized_hash);
    CREATE INDEX IF NOT EXISTS idx_questions_subject_topic ON questions(subject, topic);

    CREATE TABLE IF NOT EXISTS attempts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      set_id INTEGER REFERENCES question_sets(id) ON DELETE SET NULL,
      title TEXT NOT NULL,
      mode TEXT NOT NULL DEFAULT 'normal',
      status TEXT NOT NULL DEFAULT 'in_progress',
      total_questions INTEGER NOT NULL,
      duration_seconds INTEGER NOT NULL DEFAULT 5400,
      time_remaining_seconds INTEGER NOT NULL DEFAULT 5400,
      marks_correct REAL NOT NULL DEFAULT 4,
      marks_wrong REAL NOT NULL DEFAULT -1,
      max_score REAL NOT NULL DEFAULT 300,
      gross_score REAL NOT NULL DEFAULT 0,
      net_score REAL NOT NULL DEFAULT 0,
      negative_marks_lost REAL NOT NULL DEFAULT 0,
      normalized_score_pct REAL NOT NULL DEFAULT 0,
      correct_count INTEGER NOT NULL DEFAULT 0,
      wrong_count INTEGER NOT NULL DEFAULT 0,
      unattempted_count INTEGER NOT NULL DEFAULT 0,
      accuracy_pct REAL NOT NULL DEFAULT 0,
      attempt_rate_pct REAL NOT NULL DEFAULT 0,
      total_time_spent_seconds INTEGER NOT NULL DEFAULT 0,
      avg_time_attempted REAL NOT NULL DEFAULT 0,
      avg_time_correct REAL NOT NULL DEFAULT 0,
      avg_time_wrong REAL NOT NULL DEFAULT 0,
      current_index INTEGER NOT NULL DEFAULT 0,
      instructions_accepted INTEGER NOT NULL DEFAULT 0,
      started_at TEXT NOT NULL DEFAULT (datetime('now')),
      completed_at TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_attempts_status ON attempts(status);
    CREATE INDEX IF NOT EXISTS idx_attempts_completed_at ON attempts(completed_at);

    CREATE TABLE IF NOT EXISTS attempt_answers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      attempt_id INTEGER NOT NULL REFERENCES attempts(id) ON DELETE CASCADE,
      question_id INTEGER NOT NULL REFERENCES questions(id) ON DELETE RESTRICT,
      question_order INTEGER NOT NULL,
      selected_option TEXT,
      first_selected_option TEXT,
      palette_status TEXT NOT NULL DEFAULT 'not_visited',
      is_evaluated INTEGER NOT NULL DEFAULT 0,
      is_correct INTEGER,
      marks_awarded REAL NOT NULL DEFAULT 0,
      time_spent_seconds INTEGER NOT NULL DEFAULT 0,
      visit_count INTEGER NOT NULL DEFAULT 0,
      answer_change_count INTEGER NOT NULL DEFAULT 0,
      answer_transition TEXT NOT NULL DEFAULT 'none',
      is_repeated INTEGER NOT NULL DEFAULT 0,
      UNIQUE(attempt_id, question_id)
    );

    CREATE INDEX IF NOT EXISTS idx_attempt_answers_attempt ON attempt_answers(attempt_id);
    CREATE INDEX IF NOT EXISTS idx_attempt_answers_question ON attempt_answers(question_id);
  `);

  // Non-destructive schema migrations for existing databases
  const setCols = database
    .prepare("PRAGMA table_info('question_sets')")
    .all()
    .map((c) => c.name);
  if (!setCols.includes('is_archived')) {
    database.exec('ALTER TABLE question_sets ADD COLUMN is_archived INTEGER NOT NULL DEFAULT 0;');
  }

  const versionRow = database.prepare('PRAGMA user_version').get();
  const currentVersion = Number(versionRow?.user_version || 0);

  if (currentVersion < 2) {
    // Recompute all question hashes with math-preserving + option-aware hashing
    const allQuestions = database
      .prepare('SELECT id, question_text, code_snippet, option_a, option_b, option_c, option_d FROM questions')
      .all();
    const updHash = database.prepare('UPDATE questions SET normalized_hash = ? WHERE id = ?');

    database.exec('BEGIN');
    try {
      for (const q of allQuestions) {
        const nextHash = computeQuestionHash({
          question: q.question_text,
          code: q.code_snippet,
          options: q
        });
        updHash.run(nextHash, q.id);
      }
      database.exec('PRAGMA user_version = 2; COMMIT;');
    } catch (err) {
      database.exec('ROLLBACK');
      throw err;
    }
  }
}

function getDb() {
  if (!db) {
    db = new DatabaseSync(DB_PATH);
    initSchema(db);
  }
  return db;
}

function closeDb() {
  if (db) {
    try {
      db.close();
    } catch (_) {
      // ignore close errors
    }
    db = null;
  }
}

function regradeAttempt(database, attemptId) {
  const attempt = database.prepare('SELECT * FROM attempts WHERE id = ?').get(attemptId);
  if (!attempt) return null;

  const rows = database.prepare(`
    SELECT
      aa.*,
      q.correct_option
    FROM attempt_answers aa
    JOIN questions q ON q.id = aa.question_id
    WHERE aa.attempt_id = ?
    ORDER BY aa.question_order ASC
  `).all(attemptId);

  const priorCompletedCheck = database.prepare(`
    SELECT 1
    FROM attempt_answers aa2
    JOIN attempts a2 ON a2.id = aa2.attempt_id
    WHERE aa2.question_id = ?
      AND a2.status = 'completed'
      AND a2.id < ?
    LIMIT 1
  `);

  const updateAnswerStmt = database.prepare(`
    UPDATE attempt_answers
    SET
      is_evaluated = ?,
      is_correct = ?,
      marks_awarded = ?,
      answer_transition = ?,
      is_repeated = ?
    WHERE id = ?
  `);

  let correctCount = 0;
  let wrongCount = 0;
  let unattemptedCount = 0;
  let grossScore = 0;
  let negativeMarksLost = 0;
  let totalTimeOnAttempted = 0;
  let totalTimeOnCorrect = 0;
  let totalTimeOnWrong = 0;
  let totalQuestionTime = 0;

  const marksCorrect = Number(attempt.marks_correct);
  const marksWrong = Number(attempt.marks_wrong);

  for (const row of rows) {
    const validSelected =
      row.selected_option &&
      ['A', 'B', 'C', 'D'].includes(row.selected_option) &&
      (row.palette_status === 'answered' || row.palette_status === 'answered_marked');

    const timeSpent = Math.max(0, Number(row.time_spent_seconds) || 0);
    totalQuestionTime += timeSpent;

    const wasSeenBefore = priorCompletedCheck.get(row.question_id, attemptId) ? 1 : 0;

    let isEvaluated = 0;
    let isCorrect = null;
    let marksAwarded = 0;
    let transition = 'none';

    if (validSelected) {
      isEvaluated = 1;
      totalTimeOnAttempted += timeSpent;
      if (row.selected_option === row.correct_option) {
        isCorrect = 1;
        correctCount += 1;
        marksAwarded = marksCorrect;
        grossScore += marksCorrect;
        totalTimeOnCorrect += timeSpent;
      } else {
        isCorrect = 0;
        wrongCount += 1;
        marksAwarded = marksWrong;
        negativeMarksLost += Math.abs(marksWrong);
        totalTimeOnWrong += timeSpent;
      }

      if (
        row.first_selected_option &&
        ['A', 'B', 'C', 'D'].includes(row.first_selected_option) &&
        row.first_selected_option !== row.selected_option
      ) {
        const firstRight = row.first_selected_option === row.correct_option;
        const finalRight = row.selected_option === row.correct_option;
        if (firstRight && !finalRight) {
          transition = 'right_to_wrong';
        } else if (!firstRight && finalRight) {
          transition = 'wrong_to_right';
        } else if (!firstRight && !finalRight) {
          transition = 'wrong_to_wrong';
        }
      }
    } else {
      unattemptedCount += 1;
    }

    updateAnswerStmt.run(
      isEvaluated,
      isCorrect,
      marksAwarded,
      transition,
      wasSeenBefore,
      row.id
    );
  }

  const totalQuestions = rows.length || attempt.total_questions;
  const attemptedCount = correctCount + wrongCount;
  const netScore = Number((grossScore - negativeMarksLost).toFixed(2));
  const maxScore = Number((totalQuestions * marksCorrect).toFixed(2));
  const normalizedScorePct = maxScore > 0 ? Number(((netScore / maxScore) * 100).toFixed(2)) : 0;
  const accuracyPct = attemptedCount > 0 ? Number(((correctCount / attemptedCount) * 100).toFixed(2)) : 0;
  const attemptRatePct = totalQuestions > 0 ? Number(((attemptedCount / totalQuestions) * 100).toFixed(2)) : 0;

  const avgTimeAttempted = attemptedCount > 0 ? Number((totalTimeOnAttempted / attemptedCount).toFixed(1)) : 0;
  const avgTimeCorrect = correctCount > 0 ? Number((totalTimeOnCorrect / correctCount).toFixed(1)) : 0;
  const avgTimeWrong = wrongCount > 0 ? Number((totalTimeOnWrong / wrongCount).toFixed(1)) : 0;

  const elapsedByTimer = Math.max(0, Number(attempt.duration_seconds) - Number(attempt.time_remaining_seconds));
  const totalTimeSpent = Math.max(elapsedByTimer, totalQuestionTime);

  database.prepare(`
    UPDATE attempts
    SET
      status = 'completed',
      max_score = ?,
      gross_score = ?,
      net_score = ?,
      negative_marks_lost = ?,
      normalized_score_pct = ?,
      correct_count = ?,
      wrong_count = ?,
      unattempted_count = ?,
      accuracy_pct = ?,
      attempt_rate_pct = ?,
      total_time_spent_seconds = ?,
      avg_time_attempted = ?,
      avg_time_correct = ?,
      avg_time_wrong = ?,
      completed_at = COALESCE(completed_at, datetime('now'))
    WHERE id = ?
  `).run(
    maxScore,
    Number(grossScore.toFixed(2)),
    netScore,
    Number(negativeMarksLost.toFixed(2)),
    normalizedScorePct,
    correctCount,
    wrongCount,
    unattemptedCount,
    accuracyPct,
    attemptRatePct,
    totalTimeSpent,
    avgTimeAttempted,
    avgTimeCorrect,
    avgTimeWrong,
    attemptId
  );

  return database.prepare('SELECT * FROM attempts WHERE id = ?').get(attemptId);
}

module.exports = {
  DB_PATH,
  DATA_DIR,
  getDb,
  closeDb,
  normalizeQuestionText,
  computeQuestionHash,
  regradeAttempt
};
