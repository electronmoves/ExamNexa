export const UNIVERSAL_AI_PROMPT = `Generate 40 CUET PG SCQP09 level multiple-choice questions.

Subject: Operating Systems
Topic: CPU Scheduling
Difficulty: Mixed (Easy, Medium and Hard)

Requirements:
- Follow the CUET PG SCQP09 syllabus and examination difficulty.
- Include conceptual, numerical and application-based questions wherever relevant.
- Every question must have exactly four distinct options and one correct answer.
- Verify all answers and numerical calculations before generating the final output.
- Avoid duplicate and ambiguous questions.
- Randomize correct answer positions across A, B, C and D.
- Include a clear explanation for every correct answer.
- Use LaTeX notation for mathematical expressions where required (use $...$ for inline math and $$...$$ for display math).
- Do not falsely label generated questions as actual previous-year questions.
- Return only valid JSON without additional text.

Follow this exact JSON structure:

{
  "setTitle": "Practice Set Name",
  "questions": [
    {
      "question": "Question text",
      "code": "",
      "options": {
        "A": "Option A",
        "B": "Option B",
        "C": "Option C",
        "D": "Option D"
      },
      "correctOption": "A",
      "subject": "Subject name",
      "topic": "Topic name",
      "difficulty": "Medium",
      "explanation": "Explanation of the correct answer"
    }
  ]
}

Use an empty string for the code field when no code is required. Generate exactly the requested number of questions, not exceeding 75.`;

export const SAMPLE_JSON = JSON.stringify(
  {
    setTitle: 'SCQP09 Sample — OS, DS & Discrete Math',
    questions: [
      {
        question: 'Which CPU scheduling algorithm may cause starvation of low-priority processes?',
        code: '',
        options: {
          A: 'First Come First Serve (FCFS)',
          B: 'Round Robin (RR)',
          C: 'Priority Scheduling',
          D: 'None of these'
        },
        correctOption: 'C',
        subject: 'Operating Systems',
        topic: 'CPU Scheduling',
        difficulty: 'Easy',
        explanation:
          'In Priority Scheduling, low-priority processes may wait indefinitely if higher-priority processes continuously arrive. Aging solves this problem.'
      },
      {
        question: 'Evaluate the definite integral $\\int_{0}^{1} x e^{x^2} \\, dx$.',
        code: '',
        options: {
          A: '$\\frac{e - 1}{2}$',
          B: '$e - 1$',
          C: '$\\frac{e + 1}{2}$',
          D: '$\\frac{e}{2}$'
        },
        correctOption: 'A',
        subject: 'Mathematics',
        topic: 'Calculus',
        difficulty: 'Medium',
        explanation:
          'Let $u = x^2$, so $du = 2x \\, dx \\Rightarrow x \\, dx = \\frac{du}{2}$. The limits stay $0$ to $1$: $\\frac{1}{2}\\int_0^1 e^u \\, du = \\frac{e - 1}{2}$.'
      },
      {
        question: 'What is the worst-case time complexity of the following C function for input $n$?',
        code: 'int fun(int n) {\n  int count = 0;\n  for (int i = n; i > 0; i /= 2) {\n    for (int j = 0; j < i; j++) {\n      count++;\n    }\n  }\n  return count;\n}',
        options: {
          A: '$O(n \\log n)$',
          B: '$O(n)$',
          C: '$O(\\log n)$',
          D: '$O(n^2)$'
        },
        correctOption: 'B',
        subject: 'Data Structures',
        topic: 'Time Complexity',
        difficulty: 'Medium',
        explanation:
          'The inner loop runs $n + \\frac{n}{2} + \\frac{n}{4} + \\dots \\le 2n$ times, which is $O(n)$.'
      }
    ]
  },
  null,
  2
);

export function formatClock(totalSeconds) {
  const s = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatDurationCompact(totalSeconds) {
  const s = Math.max(0, Math.round(Number(totalSeconds) || 0));
  if (s < 60) return `${s}s`;
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) return `${hrs}h ${mins}m`;
  return `${mins}m ${secs}s`;
}

export function formatPracticeHours(totalSeconds) {
  const s = Math.max(0, Number(totalSeconds) || 0);
  if (s < 3600) {
    return `${Math.round(s / 60)} min`;
  }
  return `${(s / 3600).toFixed(1)} hrs`;
}

export function formatDateTime(isoString) {
  if (!isoString) return '—';
  const normalized = isoString.includes('T') ? isoString : isoString.replace(' ', 'T') + 'Z';
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return isoString;
  return d.toLocaleString(undefined, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

export function formatTransitionLabel(transition) {
  switch (transition) {
    case 'right_to_wrong':
      return 'Right → Wrong';
    case 'wrong_to_right':
      return 'Wrong → Right';
    case 'wrong_to_wrong':
      return 'Wrong → Wrong';
    default:
      return 'No Change';
  }
}
