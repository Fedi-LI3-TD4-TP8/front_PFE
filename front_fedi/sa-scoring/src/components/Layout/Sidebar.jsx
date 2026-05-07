import React, { useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  LayoutDashboard, FileText, BarChart3, History,
  Settings, ChevronLeft, ChevronRight,
  TrendingUp, Brain, Clock,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';

const NAV_ITEMS = [
  { to: '/', label: 'Tableau de bord', icon: LayoutDashboard, end: true },
  {
    label: 'Scoring',
    icon: FileText,
    children: [
      { to: '/scoring/octroi',     label: "Scoring d'Octroi",       icon: TrendingUp },
      { to: '/scoring/behavioral', label: 'Scoring Comportemental', icon: Brain },
      { to: '/scoring/retard',     label: 'Prédiction Retard 30j',  icon: Clock },
    ],
  },
  { to: '/analytics', label: 'Analytiques', icon: BarChart3 },
  { to: '/history',   label: 'Historique',  icon: History },
  { to: '/settings',  label: 'Paramètres',  icon: Settings },
];

/* ── ML/BI Logo SVG ── */
function MLBILogo({ size = 36 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
      {/* Background */}
      <rect width="36" height="36" rx="10" fill="url(#logoGrad)" />
      {/* Neural network nodes */}
      <circle cx="9"  cy="12" r="2.8" fill="rgba(255,255,255,0.9)" />
      <circle cx="9"  cy="24" r="2.8" fill="rgba(255,255,255,0.9)" />
      <circle cx="18" cy="9"  r="2.8" fill="rgba(255,255,255,0.9)" />
      <circle cx="18" cy="18" r="2.8" fill="#c9a84c" />
      <circle cx="18" cy="27" r="2.8" fill="rgba(255,255,255,0.9)" />
      <circle cx="27" cy="14" r="2.8" fill="rgba(255,255,255,0.9)" />
      <circle cx="27" cy="22" r="2.8" fill="rgba(255,255,255,0.9)" />
      {/* Connections */}
      <line x1="9"  y1="12" x2="18" y2="9"  stroke="rgba(255,255,255,0.4)" strokeWidth="1.2" />
      <line x1="9"  y1="12" x2="18" y2="18" stroke="rgba(255,255,255,0.6)" strokeWidth="1.2" />
      <line x1="9"  y1="12" x2="18" y2="27" stroke="rgba(255,255,255,0.3)" strokeWidth="1.2" />
      <line x1="9"  y1="24" x2="18" y2="9"  stroke="rgba(255,255,255,0.3)" strokeWidth="1.2" />
      <line x1="9"  y1="24" x2="18" y2="18" stroke="rgba(255,255,255,0.6)" strokeWidth="1.2" />
      <line x1="9"  y1="24" x2="18" y2="27" stroke="rgba(255,255,255,0.4)" strokeWidth="1.2" />
      <line x1="18" y1="9"  x2="27" y2="14" stroke="rgba(255,255,255,0.5)" strokeWidth="1.2" />
      <line x1="18" y1="9"  x2="27" y2="22" stroke="rgba(255,255,255,0.3)" strokeWidth="1.2" />
      <line x1="18" y1="18" x2="27" y2="14" stroke="#c9a84c" strokeWidth="1.6" />
      <line x1="18" y1="18" x2="27" y2="22" stroke="#c9a84c" strokeWidth="1.6" />
      <line x1="18" y1="27" x2="27" y2="14" stroke="rgba(255,255,255,0.3)" strokeWidth="1.2" />
      <line x1="18" y1="27" x2="27" y2="22" stroke="rgba(255,255,255,0.5)" strokeWidth="1.2" />
      <defs>
        <linearGradient id="logoGrad" x1="0" y1="0" x2="36" y2="36" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#0a1e42" />
          <stop offset="100%" stopColor="#1e3a5f" />
        </linearGradient>
      </defs>
    </svg>
  );
}

function NavItem({ item, collapsed }) {
  const location = useLocation();
  const [open, setOpen] = useState(() =>
    item.children?.some((c) => location.pathname.startsWith(c.to))
  );

  if (item.children) {
    const isActive = item.children.some((c) => location.pathname.startsWith(c.to));
    return (
      <div>
        <button
          onClick={() => setOpen((v) => !v)}
          className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all duration-200 ${
            isActive
              ? 'bg-white/10 text-white'
              : 'text-slate-400 hover:bg-white/6 hover:text-slate-200'
          }`}
        >
          <item.icon size={17} className="shrink-0" />
          {!collapsed && (
            <>
              <span className="flex-1 text-left">{item.label}</span>
              <ChevronRight
                size={13}
                className={`transition-transform duration-200 ${open ? 'rotate-90' : ''} text-slate-500`}
              />
            </>
          )}
        </button>
        {!collapsed && open && (
          <div className="ml-4 mt-1 space-y-0.5 border-l border-white/10 pl-3">
            {item.children.map((child) => (
              <NavLink
                key={child.to}
                to={child.to}
                className={({ isActive }) =>
                  `flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium transition-all duration-200 ${
                    isActive
                      ? 'bg-gradient-to-r from-yellow-500/20 to-yellow-400/10 text-yellow-300 border border-yellow-500/20'
                      : 'text-slate-400 hover:bg-white/6 hover:text-slate-200'
                  }`
                }
              >
                <child.icon size={13} className="shrink-0" />
                {child.label}
              </NavLink>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <NavLink
      to={item.to}
      end={item.end}
      className={({ isActive }) =>
        `flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all duration-200 ${
          isActive
            ? 'bg-gradient-to-r from-yellow-500/20 to-yellow-400/10 text-yellow-300 border border-yellow-500/20 shadow-sm'
            : 'text-slate-400 hover:bg-white/6 hover:text-slate-200'
        }`
      }
      title={collapsed ? item.label : undefined}
    >
      <item.icon size={17} className="shrink-0" />
      {!collapsed && <span>{item.label}</span>}
    </NavLink>
  );
}

export default function Sidebar() {
  const [collapsed, setCollapsed] = useState(false);
  const { models } = useApp();
  const activeModels = models.filter((m) => m.available).length;

  return (
    <aside
      className={`flex flex-col transition-all duration-300 shrink-0 ${
        collapsed ? 'w-16' : 'w-64'
      }`}
      style={{
        minHeight: '100vh',
        background: 'linear-gradient(180deg, #0a1e42 0%, #0d2347 60%, #0a1e42 100%)',
        borderRight: '1px solid rgba(255,255,255,0.07)',
      }}
    >
      {/* Logo */}
      <div className={`flex items-center gap-3 border-b border-white/8 transition-all duration-300 ${collapsed ? 'px-3 py-4 justify-center' : 'px-4 py-5'}`}>
        <div className="shrink-0 relative">
          <MLBILogo size={collapsed ? 32 : 38} />
          <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 bg-yellow-400 rounded-full border-2 border-[#0a1e42]" />
        </div>
        {!collapsed && (
          <div className="min-w-0">
            <p className="text-sm font-bold text-white leading-none tracking-tight">SA Scoring</p>
            <p className="text-xs text-yellow-400/80 mt-0.5 font-medium">Risque Crédit · ML</p>
            <p className="text-[10px] text-slate-500 mt-0.5">TeamWill — PFE 2026</p>
          </div>
        )}
      </div>

      {/* Nav */}
      <nav className="flex-1 px-2.5 py-4 space-y-0.5 overflow-y-auto">
        {NAV_ITEMS.map((item, i) => (
          <NavItem key={item.to || i} item={item} collapsed={collapsed} />
        ))}
      </nav>

      {/* Footer */}
      {!collapsed && (
        <div className="px-4 py-3 border-t border-white/8">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-500">
              {activeModels} modèle{activeModels !== 1 ? 's' : ''} actif{activeModels !== 1 ? 's' : ''}
            </span>
            <span className="text-slate-600">v1.0.0</span>
          </div>
        </div>
      )}

      {/* Collapse toggle */}
      <button
        onClick={() => setCollapsed((v) => !v)}
        className="flex items-center justify-center py-3 border-t border-white/8 text-slate-500 hover:text-slate-300 hover:bg-white/5 transition-all duration-200"
        title={collapsed ? 'Développer' : 'Réduire'}
      >
        {collapsed ? <ChevronRight size={15} /> : <ChevronLeft size={15} />}
      </button>
    </aside>
  );
}
