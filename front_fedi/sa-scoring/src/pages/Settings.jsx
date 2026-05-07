import React, { useState, useEffect, useCallback } from 'react';
import {
  Server, Moon, Sun, CheckCircle, Loader2,
  Info, BarChart2, RefreshCw, Globe, Settings2,
  Trash2, AlertTriangle, Shield, Database, Cpu,
  ChevronDown, ChevronUp, Zap, Bell, BellOff,
} from 'lucide-react';
import { useApp } from '../context/AppContext';

/* ─────────────────────────── Data ─────────────────────────── */
const MODEL_COMPARISON = [
  { name: 'GradientBoosting',   auc: 0.7490, precision: 0.82, recall: 0.71, f1: 0.76, status: 'Actif'  },
  { name: 'LogisticRegression', auc: 0.7386, precision: 0.79, recall: 0.68, f1: 0.73, status: 'Backup' },
  { name: 'RandomForest',       auc: 0.7389, precision: 0.80, recall: 0.69, f1: 0.74, status: 'Backup' },
];

const SYS_INFO = [
  { label: 'Application',     value: 'SA Scoring v1.0.0'            },
  { label: 'Organisation',    value: 'TeamWill'                      },
  { label: 'Backend',         value: 'FastAPI + Python 3.10'         },
  { label: 'Base de données', value: 'SQL Server (SSMS)'             },
  { label: 'Serveur',         value: 'localhost\\SQLEXPRESS'         },
  { label: 'Driver ODBC',     value: 'ODBC Driver 17 for SQL Server' },
  { label: 'Environnement',   value: 'Production'                    },
  { label: 'Projet',          value: 'PFE 2025-2026'                 },
];

const ENDPOINTS = [
  '/api/client/{id}/octroi',
  '/api/client/{id}/behavioral',
  '/api/client/{id}/retard',
  '/health',
];

/* ─────────────────────────── Toggle ─────────────────────────── */
function Toggle({ checked, onChange, disabled = false }) {
  return (
    <button
      type="button"
      onClick={() => !disabled && onChange(!checked)}
      disabled={disabled}
      aria-pressed={checked}
      className={`stg-toggle ${checked ? 'stg-toggle--on' : ''} ${disabled ? 'opacity-50 cursor-not-allowed' : ''}`}
    >
      <span className="stg-toggle__thumb" />
    </button>
  );
}

/* ─────────────────────────── Card ─────────────────────────── */
function SettingsCard({ icon, title, subtitle, children, delay = 0 }) {
  return (
    <div className="stg-card" style={{ animationDelay: `${delay}ms` }}>
      <div className="stg-card__header">
        <div className="stg-card__icon">
          {React.cloneElement(icon, { size: 18 })}
        </div>
        <div>
          <h2 className="stg-card__title">{title}</h2>
          {subtitle && <p className="stg-card__subtitle">{subtitle}</p>}
        </div>
      </div>
      <div className="stg-card__body">{children}</div>
    </div>
  );
}

/* ─────────────────────────── Confirm Modal ─────────────────────────── */
function ConfirmModal({ onConfirm, onCancel }) {
  return (
    <div className="stg-modal-overlay">
      <div className="stg-modal">
        <div className="stg-modal__header">
          <div className="stg-modal__icon">
            <AlertTriangle size={22} />
          </div>
          <div>
            <h3 className="stg-modal__title">Confirmer la suppression</h3>
            <p className="stg-modal__subtitle">Cette action est irréversible</p>
          </div>
        </div>
        <p className="stg-modal__body">
          Tous les résultats de scoring sauvegardés dans l'historique seront définitivement supprimés.
        </p>
        <div className="stg-modal__actions">
          <button onClick={onCancel} className="stg-btn stg-btn--outline">Annuler</button>
          <button onClick={onConfirm} className="stg-btn stg-btn--danger">
            <Trash2 size={14} /> Supprimer définitivement
          </button>
        </div>
      </div>
    </div>
  );
}

/* ─────────────────────────── AUC Bar ─────────────────────────── */
function AucBar({ value, animate }) {
  const pct = Math.round(value * 100);
  return (
    <div className="stg-auc-bar">
      <div
        className="stg-auc-bar__fill"
        style={{
          width: animate ? `${pct}%` : '0%',
          transition: 'width 0.8s cubic-bezier(0.4,0,0.2,1)',
        }}
      />
    </div>
  );
}

/* ─────────────────────────── MAIN ─────────────────────────── */
export default function Settings() {
  const { darkMode, toggleDark, clearHistory, setApiBase, apiBase, addToast } = useApp();

  const [notifications, setNotifications] = useState(() => localStorage.getItem('sa_notif') !== 'false');
  const [apiUrl, setApiUrl]               = useState(apiBase || 'http://127.0.0.1:8000');
  const [apiStatus, setApiStatus]         = useState('idle');
  const [showModal, setShowModal]         = useState(false);
  const [expandedModel, setExpandedModel] = useState(null);
  const [animBars, setAnimBars]           = useState(false);

  /* Sync notifications to localStorage */
  useEffect(() => {
    localStorage.setItem('sa_notif', notifications ? 'true' : 'false');
  }, [notifications]);

  /* Animate AUC bars when a model is expanded */
  useEffect(() => {
    if (expandedModel !== null) {
      setAnimBars(false);
      const t = setTimeout(() => setAnimBars(true), 60);
      return () => clearTimeout(t);
    }
  }, [expandedModel]);

  /* Test API connection */
  const testApi = useCallback(async () => {
    setApiStatus('testing');
    try {
      const res = await fetch(`${apiUrl}/health`, { signal: AbortSignal.timeout(4000) });
      const ok = res.ok;
      setApiStatus(ok ? 'ok' : 'error');
      addToast(ok ? 'API connectée avec succès !' : 'API répond avec une erreur', ok ? 'success' : 'error');
    } catch {
      setApiStatus('error');
      addToast('Impossible de joindre le serveur FastAPI', 'error');
    }
    setTimeout(() => setApiStatus('idle'), 5000);
  }, [apiUrl, addToast]);

  /* Save API URL to context */
  const handleSaveApiUrl = useCallback(() => {
    setApiBase(apiUrl);
    addToast('URL API sauvegardée', 'success');
  }, [apiUrl, setApiBase, addToast]);

  /* Clear history */
  const handleClear = useCallback(() => {
    clearHistory();
    setShowModal(false);
    addToast('Historique effacé avec succès', 'success');
  }, [clearHistory, addToast]);

  /* API button style */
  const apiBtnClass = apiStatus === 'ok' ? 'stg-btn stg-btn--success'
    : apiStatus === 'error' ? 'stg-btn stg-btn--danger-soft'
    : 'stg-btn stg-btn--primary';

  const apiBtnContent = apiStatus === 'testing' ? <><Loader2 size={14} className="stg-spin" /> Test en cours…</>
    : apiStatus === 'ok'      ? <><CheckCircle size={14} /> Connecté !</>
    : apiStatus === 'error'   ? <><AlertTriangle size={14} /> Échec de connexion</>
    : <><RefreshCw size={14} /> Tester la connexion</>;

  return (
    <div className="stg-page">
      {showModal && <ConfirmModal onConfirm={handleClear} onCancel={() => setShowModal(false)} />}

      <div className="stg-container">

        {/* Page Header */}
        <div className="stg-page-header">
          <div className="stg-page-header__left">
            <div className="stg-page-header__icon"><Settings2 size={22} /></div>
            <div>
              <h1 className="stg-page-header__title">Paramètres</h1>
              <p className="stg-page-header__sub">Configuration du système SA Scoring — TeamWill</p>
            </div>
          </div>
          <div className="stg-badge stg-badge--prod"><Zap size={11} /> Production</div>
        </div>

        {/* 1. Infos Système */}
        <SettingsCard icon={<Info />} title="Informations Système" subtitle="Détails techniques de l'application" delay={0}>
          <div className="stg-sys-grid">
            {SYS_INFO.map(({ label, value }) => (
              <div key={label} className="stg-sys-item">
                <span className="stg-sys-label">{label}</span>
                <span className="stg-sys-value">{value}</span>
              </div>
            ))}
          </div>
        </SettingsCard>

        {/* 2. Config API */}
        <SettingsCard icon={<Globe />} title="Configuration API" subtitle="Connexion au backend FastAPI" delay={80}>
          <div className="stg-api-row">
            <input
              value={apiUrl}
              onChange={e => setApiUrl(e.target.value)}
              className="stg-input"
              placeholder="http://127.0.0.1:8000"
            />
            <button onClick={handleSaveApiUrl} className="stg-btn stg-btn--outline" title="Sauvegarder l'URL">
              <CheckCircle size={14} /> Sauvegarder
            </button>
            <button onClick={testApi} disabled={apiStatus === 'testing'} className={apiBtnClass}>
              {apiBtnContent}
            </button>
          </div>
          <div className="stg-endpoint-list">
            {ENDPOINTS.map(ep => (
              <div key={ep} className="stg-endpoint-item">
                <Server size={10} className="stg-endpoint-icon" />
                <code className="stg-endpoint-code">{apiUrl}{ep}</code>
              </div>
            ))}
          </div>
        </SettingsCard>

        {/* 3. Apparence */}
        <SettingsCard
          icon={darkMode ? <Moon /> : <Sun />}
          title="Apparence"
          subtitle="Personnalisation de l'interface"
          delay={160}
        >
          <div className="stg-row">
            <div>
              <div className="stg-row__title">Mode sombre</div>
              <div className="stg-row__sub">
                {darkMode ? 'Thème sombre activé' : 'Thème clair activé'} — cliquez pour basculer
              </div>
            </div>
            <Toggle checked={darkMode} onChange={toggleDark} />
          </div>
          <div className="stg-divider" />
          <div className="stg-row">
            <div>
              <div className="stg-row__title">Notifications</div>
              <div className="stg-row__sub">
                {notifications ? 'Alertes et toasts activés' : 'Notifications désactivées'}
              </div>
            </div>
            <Toggle checked={notifications} onChange={setNotifications} />
          </div>
          <div className="stg-theme-preview">
            <div className="stg-theme-preview__item stg-theme-preview__item--light">
              <Sun size={12} /> Clair
            </div>
            <div className={`stg-theme-preview__indicator ${darkMode ? 'stg-theme-preview__indicator--dark' : 'stg-theme-preview__indicator--light'}`} />
            <div className="stg-theme-preview__item stg-theme-preview__item--dark">
              <Moon size={12} /> Sombre
            </div>
          </div>
        </SettingsCard>

        {/* 4. Modèles ML */}
        <SettingsCard icon={<BarChart2 />} title="Modèles Machine Learning" subtitle="Performance et état des modèles déployés" delay={240}>
          <div className="stg-model-list">
            {MODEL_COMPARISON.map((model, idx) => {
              const isOpen = expandedModel === idx;
              return (
                <div key={model.name} className={`stg-model-item ${isOpen ? 'stg-model-item--open' : ''}`}>
                  <button
                    type="button"
                    className="stg-model-header"
                    onClick={() => setExpandedModel(isOpen ? null : idx)}
                  >
                    <div className="stg-model-header__left">
                      <Cpu size={15} className="stg-model-header__icon" />
                      <span className="stg-model-header__name">{model.name}</span>
                      <span className={`stg-badge ${model.status === 'Actif' ? 'stg-badge--active' : 'stg-badge--backup'}`}>
                        {model.status}
                      </span>
                    </div>
                    <div className="stg-model-header__right">
                      <span className="stg-model-auc">AUC {model.auc.toFixed(4)}</span>
                      {isOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                    </div>
                  </button>
                  {isOpen && (
                    <div className="stg-model-body">
                      {[
                        { label: 'AUC-ROC',    value: model.auc },
                        { label: 'Précision',  value: model.precision },
                        { label: 'Rappel',     value: model.recall },
                        { label: 'F1-Score',   value: model.f1 },
                      ].map(({ label, value }) => (
                        <div key={label} className="stg-metric-row">
                          <span className="stg-metric-label">{label}</span>
                          <AucBar value={value} animate={animBars} />
                          <span className="stg-metric-value">{(value * 100).toFixed(1)}%</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </SettingsCard>

        {/* 5. Zone de Danger */}
        <SettingsCard icon={<Shield />} title="Zone de Danger" subtitle="Actions irréversibles — à utiliser avec précaution" delay={320}>
          <div className="stg-danger-box">
            <div className="stg-danger-box__text">
              <div className="stg-danger-box__title">
                <AlertTriangle size={15} /> Effacer l'historique
              </div>
              <div className="stg-danger-box__sub">
                Supprime définitivement tous les résultats de scoring sauvegardés localement.
              </div>
            </div>
            <button onClick={() => setShowModal(true)} className="stg-btn stg-btn--danger">
              <Trash2 size={14} /> Effacer
            </button>
          </div>
        </SettingsCard>

      </div>
    </div>
  );
}
