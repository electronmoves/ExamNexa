import React, { useMemo } from 'react';
import katex from 'katex';

/**
 * Renders plain text mixed with KaTeX math expressions:
 * - Display math: $$...$$ or \[...\]
 * - Inline math:  $...$ or \(...\)
 * - Inline code:  `...`
 */
function tokenizeMathAndCode(input) {
  const text = String(input ?? '');
  const tokens = [];
  // Order matters: display math first, then inline math, then inline code
  const regex = /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|\$(?:\\.|[^$\\])+\$|`[^`\n]+`)/g;
  let lastIndex = 0;
  let match;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ type: 'text', value: text.slice(lastIndex, match.index) });
    }
    const raw = match[0];
    if (raw.startsWith('$$') && raw.endsWith('$$')) {
      tokens.push({ type: 'math-display', value: raw.slice(2, -2).trim() });
    } else if (raw.startsWith('\\[') && raw.endsWith('\\]')) {
      tokens.push({ type: 'math-display', value: raw.slice(2, -2).trim() });
    } else if (raw.startsWith('\\(') && raw.endsWith('\\)')) {
      tokens.push({ type: 'math-inline', value: raw.slice(2, -2).trim() });
    } else if (raw.startsWith('$') && raw.endsWith('$')) {
      tokens.push({ type: 'math-inline', value: raw.slice(1, -1).trim() });
    } else if (raw.startsWith('`') && raw.endsWith('`')) {
      tokens.push({ type: 'code-inline', value: raw.slice(1, -1) });
    }
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < text.length) {
    tokens.push({ type: 'text', value: text.slice(lastIndex) });
  }
  return tokens;
}

export function MathText({ text, className = '' }) {
  const parts = useMemo(() => tokenizeMathAndCode(text), [text]);

  return (
    <span className={`math-text ${className}`}>
      {parts.map((part, idx) => {
        if (part.type === 'math-display' || part.type === 'math-inline') {
          const displayMode = part.type === 'math-display';
          let html = '';
          try {
            html = katex.renderToString(part.value, {
              displayMode,
              throwOnError: false,
              strict: false
            });
          } catch (_) {
            html = part.value;
          }
          return displayMode ? (
            <div
              key={idx}
              className="math-display-block"
              dangerouslySetInnerHTML={{ __html: html }}
            />
          ) : (
            <span
              key={idx}
              className="math-inline-span"
              dangerouslySetInnerHTML={{ __html: html }}
            />
          );
        }
        if (part.type === 'code-inline') {
          return (
            <code key={idx} className="inline-code">
              {part.value}
            </code>
          );
        }
        return (
          <React.Fragment key={idx}>
            {part.value.split('\n').map((line, lineIdx, arr) => (
              <React.Fragment key={lineIdx}>
                {line}
                {lineIdx < arr.length - 1 && <br />}
              </React.Fragment>
            ))}
          </React.Fragment>
        );
      })}
    </span>
  );
}

export function CodeBlock({ code }) {
  if (!code || !String(code).trim()) return null;
  return (
    <pre className="code-snippet-block">
      <code>{code}</code>
    </pre>
  );
}
