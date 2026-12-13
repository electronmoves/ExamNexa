import React from 'react';

/**
 * Exact NTA / TCS iON Question Palette Status Icons:
 * 1. not_visited     -> Light gray rounded square
 * 2. not_answered    -> Red/Orange downward pentagon (shield)
 * 3. answered        -> Green upward pentagon (house)
 * 4. marked          -> Purple circle
 * 5. answered_marked -> Purple circle with green checkmark badge
 */
export function NtaBadge({ status = 'not_visited', label, size = 'md', active = false, onClick, title }) {
  const dims = size === 'sm' ? { w: 28, h: 26, font: 11 } : { w: 34, h: 31, font: 12 };

  const renderShape = () => {
    switch (status) {
      case 'answered':
        return (
          <svg width={dims.w} height={dims.h} viewBox="0 0 36 32" aria-hidden="true">
            <defs>
              <linearGradient id="ntaGreen" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#7ad13c" />
                <stop offset="100%" stopColor="#4c9d1d" />
              </linearGradient>
            </defs>
            <path
              d="M3 12 L12 2 L24 2 L33 12 L33 29 Q33 30 32 30 L4 30 Q3 30 3 29 Z"
              fill="url(#ntaGreen)"
              stroke="#3b7e14"
              strokeWidth="1.2"
            />
          </svg>
        );
      case 'not_answered':
        return (
          <svg width={dims.w} height={dims.h} viewBox="0 0 36 32" aria-hidden="true">
            <defs>
              <linearGradient id="ntaRed" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#f05a28" />
                <stop offset="100%" stopColor="#c42c11" />
              </linearGradient>
            </defs>
            <path
              d="M3 3 Q3 2 4 2 L32 2 Q33 2 33 3 L33 20 L24 30 L12 30 L3 20 Z"
              fill="url(#ntaRed)"
              stroke="#a2210b"
              strokeWidth="1.2"
            />
          </svg>
        );
      case 'marked':
        return (
          <svg width={dims.w} height={dims.h} viewBox="0 0 36 32" aria-hidden="true">
            <defs>
              <linearGradient id="ntaPurple" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#946ec9" />
                <stop offset="100%" stopColor="#5e3a94" />
              </linearGradient>
            </defs>
            <circle cx="18" cy="16" r="14" fill="url(#ntaPurple)" stroke="#4c2c7c" strokeWidth="1.2" />
          </svg>
        );
      case 'answered_marked':
        return (
          <svg width={dims.w} height={dims.h} viewBox="0 0 36 32" aria-hidden="true">
            <defs>
              <linearGradient id="ntaPurple2" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#946ec9" />
                <stop offset="100%" stopColor="#5e3a94" />
              </linearGradient>
            </defs>
            <circle cx="18" cy="16" r="14" fill="url(#ntaPurple2)" stroke="#4c2c7c" strokeWidth="1.2" />
            <circle cx="28" cy="7" r="6" fill="#58b92a" stroke="#ffffff" strokeWidth="1.3" />
            <path
              d="M25.2 7.2 L27.1 9.1 L31 5.2"
              fill="none"
              stroke="#ffffff"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        );
      default:
        return (
          <svg width={dims.w} height={dims.h} viewBox="0 0 36 32" aria-hidden="true">
            <defs>
              <linearGradient id="ntaGray" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#f8f9fa" />
                <stop offset="100%" stopColor="#d7dbe0" />
              </linearGradient>
            </defs>
            <rect
              x="3"
              y="2"
              width="30"
              height="28"
              rx="4"
              fill="url(#ntaGray)"
              stroke="#9da4ae"
              strokeWidth="1.2"
            />
          </svg>
        );
    }
  };

  const textColor = status === 'not_visited' ? '#222222' : '#ffffff';

  const content = (
    <span
      className={`nta-badge-wrap ${active ? 'nta-badge-active' : ''}`}
      style={{ width: dims.w, height: dims.h }}
      title={title}
    >
      {renderShape()}
      <span
        className="nta-badge-label"
        style={{ color: textColor, fontSize: `${dims.font}px` }}
      >
        {label}
      </span>
    </span>
  );

  if (onClick) {
    return (
      <button type="button" className="nta-badge-btn" onClick={onClick} title={title}>
        {content}
      </button>
    );
  }
  return content;
}
