import React, { useState, useRef, useEffect, useCallback } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  Bell, BellOff, RefreshCw, Sun, Moon,
  Wifi, WifiOff, Loader2, X, CheckCircle,
  AlertTriangle, Info, ChevronRight, TrendingUp,
  Clock, CalendarDays,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';

/* ── helpers ── */
const BREADCRUMB_MAP = {
  '/':          ['TeamWill', 'SA Scoring', 'Tableau de bord'],
  '/analytics': ['TeamWill', 'SA Scoring', 'Analytiques'],
  '/history':   ['TeamWill', 'SA Scoring', 'Historique'],
  '/settings':  ['TeamWill', 'SA Scoring', 'Paramètres'],
};
function useBreadcrumb(pathname) {
  if (BREADCRUMB_MAP[pathname]) return BREADCRUMB_MAP[pathname];
  if (pathname.startsWith('/scoring/')) {
    const id = pathname.split('/')[2] || '';
    const labels = {
      octroi:     "Scoring d'Octroi",
      behavioral: 'Scoring Comportemental',
      retard:     'Prédiction Retard 30j',
    };
    return ['TeamWill', 'SA Scoring', 'Scoring', labels[id] || id];
  }
  return ['TeamWill', 'SA Scoring'];
}

/* ── live clock ── */
function LiveClock() {
  const [now, setNow] = useState(new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  const date = now.toLocaleDateString('fr-FR', { weekday: 'short', day: '2-digit', month: 'short' });
  const time = now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  return (
    <div className="hdr-clock">
      <CalendarDays size={12} className="hdr-clock__icon" />
      <span className="hdr-clock__date">{date}</span>
      <span className="hdr-clock__sep">·</span>
      <Clock size={12} className="hdr-clock__icon" />
      <span className="hdr-clock__time">{time}</span>
    </div>
  );
}

/* ── notification icons ── */
const NOTIF_ICONS = {
  success: <CheckCircle size={14} className="notif-icon notif-icon--success" />,
  error:   <AlertTriangle size={14} className="notif-icon notif-icon--error" />,
  warning: <AlertTriangle size={14} className="notif-icon notif-icon--warning" />,
  info:    <Info size={14} className="notif-icon notif-icon--info" />,
  scoring: <TrendingUp size={14} className="notif-icon notif-icon--scoring" />,
};

/* ── API Status Badge ── */
function ApiStatusBadge({ status, onRefresh }) {
  const cfg = {
    ok:      { cls: 'hdr-api-badge--ok',      dot: 'hdr-dot--ok',      label: 'API connectée',   icon: <Wifi size={12} /> },
    error:   { cls: 'hdr-api-badge--error',   dot: 'hdr-dot--error',   label: 'API déconnectée', icon: <WifiOff size={12} /> },
    loading: { cls: 'hdr-api-badge--loading', dot: 'hdr-dot--loading', label: 'Vérification…',   icon: <Loader2 size={12} className="hdr-spin" /> },
    unknown: { cls: 'hdr-api-badge--unknown', dot: 'hdr-dot--unknown', label: 'API inconnue',    icon: <Wifi size={12} /> },
  };
  const c = cfg[status] || cfg.unknown;
  return (
    <button type="button" onClick={onRefresh} title="Cliquer pour rafraîchir" className={`hdr-api-badge ${c.cls}`}>
      <span className={`hdr-dot ${c.dot}`} />
      {c.icon}
      <span className="hdr-api-label">{c.label}</span>
    </button>
  );
}

/* ── Notification Dropdown ── */
function NotificationDropdown({ notifications, onClose, onClearAll, notifEnabled }) {
  return (
    <div className="hdr-dropdown hdr-notif-dropdown">
      <div className="hdr-notif-header">
        <div className="hdr-notif-header__left">
          <Bell size={14} className="hdr-notif-header__icon" />
          <span className="hdr-notif-title">Notifications</span>
          {notifications.length > 0 && (
            <span className="hdr-notif-count">{notifications.length}</span>
          )}
        </div>
        {notifications.length > 0 && (
          <button onClick={onClearAll} className="hdr-notif-clear">Tout effacer</button>
        )}
      </div>

      <div className="hdr-notif-body">
        {!notifEnabled && (
          <div className="hdr-notif-muted">
            <BellOff size={16} />
            <span>Notifications désactivées dans Paramètres</span>
          </div>
        )}

        {notifEnabled && notifications.length === 0 && (
          <div className="hdr-notif-empty">
            <div className="hdr-notif-empty__icon">
              <CheckCircle size={20} />
            </div>
            <span className="hdr-notif-empty__text">Aucune notification</span>
            <span className="hdr-notif-empty__sub">Tout est en ordre</span>
          </div>
        )}

        {notifEnabled && notifications.map((n) => (
          <div key={n.id} className={`hdr-notif-item hdr-notif-item--${n.type || 'info'}`}>
            <div className="hdr-notif-item__icon">
              {NOTIF_ICONS[n.type] || NOTIF_ICONS.info}
            </div>
            <div className="hdr-notif-item__content">
              <p className="hdr-notif-msg">{n.message}</p>
              {n.time && <span className="hdr-notif-time">{n.time}</span>}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ── User Menu ── */
function UserMenu({ onClose }) {
  const navigate = useNavigate();
  const go = (path) => { navigate(path); onClose(); };
  return (
    <div className="hdr-dropdown hdr-user-dropdown">
      <div className="hdr-user-header">
        <div className="hdr-avatar hdr-avatar--lg">FB</div>
        <div className="hdr-user-info">
          <div className="hdr-user-name">Fedi Ben</div>
          <div className="hdr-user-role">Analyste Crédit</div>
          <div className="hdr-user-company">
            <span className="hdr-user-company__dot" />
            TeamWill
          </div>
        </div>
      </div>
      <div className="hdr-dropdown-divider" />
      <button onClick={() => go('/settings')} className="hdr-menu-item">
        <span>Paramètres</span><ChevronRight size={13} />
      </button>
      <button onClick={() => go('/history')} className="hdr-menu-item">
        <span>Historique</span><ChevronRight size={13} />
      </button>
    </div>
  );
}

/* ── MAIN HEADER ── */
export default function Header() {
  const { apiStatus, checkHealth, toggleDark, darkMode, history } = useApp();
  const { pathname } = useLocation();
  const crumbs = useBreadcrumb(pathname);

  /* notifications state */
  const [notifications, setNotifications] = useState([]);
  const notifEnabled = localStorage.getItem('sa_notif') !== 'false';

  /* track API status changes */
  const prevStatus = useRef(apiStatus);
  useEffect(() => {
    if (!notifEnabled) return;
    if (prevStatus.current === apiStatus) return;
    const now = new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    if (apiStatus === 'error' && prevStatus.current !== 'error') {
      setNotifications((prev) => [{
        id: Date.now(), type: 'error',
        message: 'API FastAPI déconnectée — vérifiez le backend',
        time: `Aujourd'hui à ${now}`,
      }, ...prev].slice(0, 20));
    }
    if (apiStatus === 'ok' && prevStatus.current === 'error') {
      setNotifications((prev) => [{
        id: Date.now(), type: 'success',
        message: 'API reconnectée avec succès ✓',
        time: `Aujourd'hui à ${now}`,
      }, ...prev].slice(0, 20));
    }
    prevStatus.current = apiStatus;
  }, [apiStatus, notifEnabled]);

  /* track new scoring results in history */
  const prevHistoryLen = useRef(history.length);
  useEffect(() => {
    if (!notifEnabled) return;
    if (history.length > prevHistoryLen.current) {
      const entry = history[0];
      const now = new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
      const modelLabels = {
        octroi: "Octroi",
        behavioral: "Comportemental",
        retard: "Retard 30j",
      };
      const modelLabel = modelLabels[entry?.model] || entry?.model || 'Scoring';
      const clientId = entry?.clientId || entry?.id || '';
      setNotifications((prev) => [{
        id: Date.now(), type: 'scoring',
        message: `Nouveau scoring ${modelLabel}${clientId ? ` — Client #${clientId}` : ''} effectué`,
        time: `Aujourd'hui à ${now}`,
      }, ...prev].slice(0, 20));
    }
    prevHistoryLen.current = history.length;
  }, [history, notifEnabled]);

  /* unread count */
  const unread = notifications.length;

  /* dropdowns */
  const [showNotif, setShowNotif] = useState(false);
  const [showUser,  setShowUser]  = useState(false);
  const notifRef = useRef(null);
  const userRef  = useRef(null);

  useEffect(() => {
    const handler = (e) => {
      if (notifRef.current && !notifRef.current.contains(e.target)) setShowNotif(false);
      if (userRef.current  && !userRef.current.contains(e.target))  setShowUser(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const handleClearAll = useCallback(() => setNotifications([]), []);

  return (
    <header className="hdr-root">
      {/* Left — Breadcrumb */}
      <nav className="hdr-breadcrumb">
        {crumbs.map((crumb, i) => (
          <React.Fragment key={`${crumb}-${i}`}>
            {i > 0 && <span className="hdr-breadcrumb-sep">›</span>}
            <span className={i === 0 ? 'hdr-breadcrumb-teamwill' : i === crumbs.length - 1 ? 'hdr-breadcrumb-active' : 'hdr-breadcrumb-item'}>
              {crumb}
            </span>
          </React.Fragment>
        ))}
      </nav>

      {/* Center — Live Clock */}
      <div className="hdr-center">
        <LiveClock />
      </div>

      {/* Right — Actions */}
      <div className="hdr-actions">
        {/* API Status */}
        <ApiStatusBadge status={apiStatus} onRefresh={checkHealth} />

        {/* Refresh */}
        <button type="button" onClick={checkHealth} title="Rafraîchir" className="hdr-icon-btn">
          <RefreshCw size={15} />
        </button>

        {/* Dark mode */}
        <button type="button" onClick={toggleDark} title={darkMode ? 'Mode clair' : 'Mode sombre'} className="hdr-icon-btn">
          {darkMode ? <Sun size={15} /> : <Moon size={15} />}
        </button>

        {/* Bell */}
        <div ref={notifRef} className="hdr-relative">
          <button
            type="button"
            onClick={() => { setShowNotif((v) => !v); setShowUser(false); }}
            className={`hdr-icon-btn ${showNotif ? 'hdr-icon-btn--active' : ''}`}
            title="Notifications"
          >
            {notifEnabled ? <Bell size={15} /> : <BellOff size={15} />}
            {notifEnabled && unread > 0 && (
              <span className="hdr-badge">{unread > 9 ? '9+' : unread}</span>
            )}
          </button>
          {showNotif && (
            <NotificationDropdown
              notifications={notifications}
              onClose={() => setShowNotif(false)}
              onClearAll={handleClearAll}
              notifEnabled={notifEnabled}
            />
          )}
        </div>

        {/* Avatar */}
        <div ref={userRef} className="hdr-relative">
          <button
            type="button"
            onClick={() => { setShowUser((v) => !v); setShowNotif(false); }}
            className="hdr-avatar-btn"
            title="Menu utilisateur"
          >
            FB
          </button>
          {showUser && <UserMenu onClose={() => setShowUser(false)} />}
        </div>
      </div>
    </header>
  );
}
