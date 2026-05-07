import React, { useEffect, useRef } from 'react';
import { X, CheckCircle, AlertCircle, Info, AlertTriangle } from 'lucide-react';

// ── KPICard ──────────────────────────────────────────────────────────────────
/**
 * @param {{ title: string, value: string|number, subtitle?: string, icon: React.ReactNode, trend?: number, color?: string, loading?: boolean }} props
 */
export function KPICard({ title, value, subtitle, icon, trend, color = 'blue', loading = false }) {
  const colorMap = {
    blue:   'bg-blue-50 text-blue-600 dark:bg-blue-900/20 dark:text-blue-400',
    green:  'bg-emerald-50 text-emerald-600 dark:bg-emerald-900/20 dark:text-emerald-400',
    yellow: 'bg-amber-50 text-amber-600 dark:bg-amber-900/20 dark:text-amber-400',
    red:    'bg-red-50 text-red-600 dark:bg-red-900/20 dark:text-red-400',
    purple: 'bg-purple-50 text-purple-600 dark:bg-purple-900/20 dark:text-purple-400',
  };

  return (
    <div className="card p-5 flex items-start gap-4 animate-fade-in">
      <div className={`p-3 rounded-xl ${colorMap[color] || colorMap.blue}`}>
        {icon}
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm text-gray-500 dark:text-gray-400 font-medium truncate">{title}</p>
        {loading ? (
          <div className="h-7 w-24 bg-gray-200 dark:bg-gray-700 rounded animate-pulse mt-1" />
        ) : (
          <p className="text-2xl font-bold text-gray-900 dark:text-gray-100 mt-0.5">{value}</p>
        )}
        {subtitle && (
          <p className="text-xs text-gray-400 dark:text-gray-500 mt-0.5">{subtitle}</p>
        )}
        {typeof trend === 'number' && (
          <p className={`text-xs font-medium mt-1 ${trend >= 0 ? 'text-emerald-600' : 'text-red-500'}`}>
            {trend >= 0 ? '▲' : '▼'} {Math.abs(trend).toFixed(1)}% ce mois
          </p>
        )}
      </div>
    </div>
  );
}

// ── RiskBadge ────────────────────────────────────────────────────────────────
const RISK_STYLES = {
  'Faible risque': 'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-900/30 dark:text-emerald-300 dark:border-emerald-700',
  'Risque moyen':  'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-900/30 dark:text-amber-300 dark:border-amber-700',
  'Risque eleve':  'bg-red-100 text-red-800 border-red-200 dark:bg-red-900/30 dark:text-red-300 dark:border-red-700',
};

const RISK_DOTS = {
  'Faible risque': 'bg-emerald-500',
  'Risque moyen':  'bg-amber-500',
  'Risque eleve':  'bg-red-500',
};

/**
 * @param {{ label: string, size?: 'sm'|'md'|'lg' }} props
 */
export function RiskBadge({ label, size = 'md' }) {
  const style = RISK_STYLES[label] || 'bg-gray-100 text-gray-700 border-gray-200 dark:bg-gray-700 dark:text-gray-300';
  const dot   = RISK_DOTS[label]  || 'bg-gray-400';
  const sizeClass = size === 'sm' ? 'text-xs px-2 py-0.5' : size === 'lg' ? 'text-base px-4 py-1.5' : 'text-sm px-3 py-1';

  return (
    <span className={`inline-flex items-center gap-1.5 font-medium rounded-full border ${style} ${sizeClass}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${dot}`} />
      {label || 'Inconnu'}
    </span>
  );
}

// ── ScoreGauge ───────────────────────────────────────────────────────────────
/**
 * Animated SVG arc gauge showing a 0-100 score.
 * @param {{ score: number, label?: string, size?: number }} props
 */
export function ScoreGauge({ score = 0, label = 'Score', size = 160 }) {
  const clampedScore = Math.max(0, Math.min(100, score));
  const radius = 70;
  const circumference = 2 * Math.PI * radius;
  // We only use the top 75% of the circle (270°)
  const arcLength = circumference * 0.75;
  const offset = arcLength - (clampedScore / 100) * arcLength;

  const color =
    clampedScore < 33 ? '#10b981' :
    clampedScore < 66 ? '#f59e0b' :
                        '#ef4444';

  const arcRef = useRef(null);

  useEffect(() => {
    if (!arcRef.current) return;
    arcRef.current.style.strokeDashoffset = arcLength.toString();
    // Trigger reflow
    void arcRef.current.getBoundingClientRect();
    arcRef.current.style.transition = 'stroke-dashoffset 1s ease-out';
    arcRef.current.style.strokeDashoffset = offset.toString();
  }, [clampedScore, arcLength, offset]);

  return (
    <div className="flex flex-col items-center gap-2">
      <svg width={size} height={size * 0.75} viewBox="0 0 160 120">
        {/* Background arc */}
        <circle
          cx="80" cy="90" r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth="12"
          strokeDasharray={`${arcLength} ${circumference}`}
          strokeDashoffset="0"
          strokeLinecap="round"
          transform="rotate(135 80 90)"
          className="text-gray-200 dark:text-gray-700"
        />
        {/* Foreground arc */}
        <circle
          ref={arcRef}
          cx="80" cy="90" r={radius}
          fill="none"
          stroke={color}
          strokeWidth="12"
          strokeDasharray={`${arcLength} ${circumference}`}
          strokeDashoffset={arcLength}
          strokeLinecap="round"
          transform="rotate(135 80 90)"
        />
        {/* Score text */}
        <text x="80" y="85" textAnchor="middle" className="fill-gray-900 dark:fill-gray-100" fontSize="28" fontWeight="700" fill="currentColor">
          {clampedScore.toFixed(0)}
        </text>
        <text x="80" y="105" textAnchor="middle" fontSize="11" fill="#6b7280">
          {label}
        </text>
      </svg>
      {/* Tick labels */}
      <div className="flex justify-between w-full px-2 -mt-2 text-xs text-gray-400">
        <span>0</span>
        <span>50</span>
        <span>100</span>
      </div>
    </div>
  );
}

// ── Toast ────────────────────────────────────────────────────────────────────
const TOAST_STYLES = {
  success: { bg: 'bg-emerald-50 border-emerald-200 dark:bg-emerald-900/30 dark:border-emerald-700', text: 'text-emerald-800 dark:text-emerald-200', icon: <CheckCircle size={16} className="text-emerald-500" /> },
  error:   { bg: 'bg-red-50 border-red-200 dark:bg-red-900/30 dark:border-red-700',                text: 'text-red-800 dark:text-red-200',         icon: <AlertCircle size={16} className="text-red-500" /> },
  warning: { bg: 'bg-amber-50 border-amber-200 dark:bg-amber-900/30 dark:border-amber-700',        text: 'text-amber-800 dark:text-amber-200',     icon: <AlertTriangle size={16} className="text-amber-500" /> },
  info:    { bg: 'bg-blue-50 border-blue-200 dark:bg-blue-900/30 dark:border-blue-700',            text: 'text-blue-800 dark:text-blue-200',       icon: <Info size={16} className="text-blue-500" /> },
};

/**
 * @param {{ id: number, message: string, type: 'success'|'error'|'warning'|'info', onClose: (id:number)=>void }} props
 */
export function Toast({ id, message, type = 'info', onClose }) {
  const s = TOAST_STYLES[type] || TOAST_STYLES.info;
  return (
    <div className={`flex items-start gap-3 px-4 py-3 rounded-xl border shadow-lg animate-slide-up max-w-sm w-full ${s.bg}`}>
      <span className="mt-0.5 shrink-0">{s.icon}</span>
      <p className={`text-sm font-medium flex-1 ${s.text}`}>{message}</p>
      <button onClick={() => onClose(id)} className={`shrink-0 ${s.text} opacity-60 hover:opacity-100 transition-opacity`}>
        <X size={14} />
      </button>
    </div>
  );
}

/**
 * Toast container — renders all active toasts.
 * @param {{ toasts: Array<{id,message,type}>, onClose: (id:number)=>void }} props
 */
export function ToastContainer({ toasts, onClose }) {
  if (!toasts.length) return null;
  return (
    <div className="fixed bottom-6 right-6 z-50 flex flex-col gap-2 items-end">
      {toasts.map((t) => (
        <Toast key={t.id} {...t} onClose={onClose} />
      ))}
    </div>
  );
}

// ── LoadingSpinner ────────────────────────────────────────────────────────────
export function LoadingSpinner({ size = 24, className = '' }) {
  return (
    <svg
      className={`animate-spin text-brand-600 ${className}`}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
    >
      <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" strokeOpacity="0.2" />
      <path d="M12 2a10 10 0 0 1 10 10" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

// ── EmptyState ────────────────────────────────────────────────────────────────
export function EmptyState({ icon, title, description, action }) {
  return (
    <div className="flex flex-col items-center justify-center py-16 text-center">
      {icon && <div className="mb-4 text-gray-300 dark:text-gray-600">{icon}</div>}
      <p className="text-base font-semibold text-gray-700 dark:text-gray-300">{title}</p>
      {description && <p className="text-sm text-gray-400 dark:text-gray-500 mt-1 max-w-xs">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

// ── ErrorAlert ────────────────────────────────────────────────────────────────
export function ErrorAlert({ message, onRetry }) {
  return (
    <div className="flex items-start gap-3 p-4 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-700 rounded-xl">
      <AlertCircle size={18} className="text-red-500 shrink-0 mt-0.5" />
      <div className="flex-1">
        <p className="text-sm font-medium text-red-800 dark:text-red-300">{message}</p>
      </div>
      {onRetry && (
        <button onClick={onRetry} className="text-xs text-red-600 dark:text-red-400 underline hover:no-underline shrink-0">
          Réessayer
        </button>
      )}
    </div>
  );
}

// ── SectionHeader ─────────────────────────────────────────────────────────────
export function SectionHeader({ title, subtitle, action }) {
  return (
    <div className="flex items-start justify-between gap-4 mb-4">
      <div>
        <h2 className="section-title">{title}</h2>
        {subtitle && <p className="text-sm text-gray-500 dark:text-gray-400 mt-0.5">{subtitle}</p>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}
