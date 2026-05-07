import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  BarChart, Bar, LineChart, Line, XAxis, YAxis, CartesianGrid,
  Tooltip, ResponsiveContainer, Legend, Cell,
} from 'recharts';
import {
  FileText, CheckCircle, AlertTriangle, Cpu,
  TrendingUp, ArrowRight, RefreshCw,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { KPICard, RiskBadge, LoadingSpinner, SectionHeader } from '../components/UI/index';

// ── Hard-coded model comparison data (from CSV) ───────────────────────────────
const MODEL_COMPARISON = [
  { algorithm: 'GradientBoosting', auc: 0.7490, accuracy: 0.9111, precision: 0.5208, recall: 0.0161, f1: 0.0311 },
  { algorithm: 'RandomForest',     auc: 0.7389, accuracy: 0.9084, precision: 0.3953, recall: 0.0546, f1: 0.0959 },
  { algorithm: 'LogisticRegression', auc: 0.7386, accuracy: 0.6819, precision: 0.1715, recall: 0.6719, f1: 0.2733 },
];

const RISK_COLORS = {
  'Faible risque': '#10b981',
  'Risque moyen':  '#f59e0b',
  'Risque eleve':  '#ef4444',
};

// ── Helpers ───────────────────────────────────────────────────────────────────
function buildRiskBarData(history) {
  const counts = { 'Faible risque': 0, 'Risque moyen': 0, 'Risque eleve': 0 };
  history.forEach((h) => {
    if (counts[h.risk_label] !== undefined) counts[h.risk_label]++;
  });
  return Object.entries(counts).map(([name, value]) => ({ name, value }));
}

function buildActivityData(history) {
  // Last 7 days
  const days = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    days.push({
      date: d.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric' }),
      ts: d.toDateString(),
      count: 0,
    });
  }
  history.forEach((h) => {
    const ts = new Date(h.id).toDateString();
    const day = days.find((d) => d.ts === ts);
    if (day) day.count++;
  });
  return days.map(({ date, count }) => ({ date, Scorings: count }));
}

// ── Custom tooltip ────────────────────────────────────────────────────────────
function CustomTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 shadow-lg text-sm">
      <p className="font-medium text-gray-700 dark:text-gray-300 mb-1">{label}</p>
      {payload.map((p) => (
        <p key={p.name} style={{ color: p.color }} className="font-semibold">
          {p.name}: {p.value}
        </p>
      ))}
    </div>
  );
}

// ── Component ─────────────────────────────────────────────────────────────────
export default function Dashboard() {
  const navigate = useNavigate();
  const { history, models, modelsLoading, loadModels } = useApp();

  const [refreshing, setRefreshing] = useState(false);

  const handleRefresh = async () => {
    setRefreshing(true);
    await loadModels();
    setRefreshing(false);
  };

  // KPI calculations
  const totalDemandes = history.length;
  const approved = history.filter((h) => h.prediction === 0).length;
  const tauxApprobation = totalDemandes > 0 ? ((approved / totalDemandes) * 100).toFixed(1) : '—';
  const avgProb = totalDemandes > 0
    ? (history.reduce((s, h) => s + (h.probability || 0), 0) / totalDemandes * 100).toFixed(1)
    : '—';
  const activeModels = models.filter((m) => m.available).length;

  const riskBarData    = useMemo(() => buildRiskBarData(history), [history]);
  const activityData   = useMemo(() => buildActivityData(history), [history]);
  const recentHistory  = useMemo(() => history.slice(0, 8), [history]);

  return (
    <div className="space-y-6 animate-fade-in">
      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <KPICard
          title="Total Demandes"
          value={totalDemandes}
          subtitle="Tous modèles confondus"
          icon={<FileText size={20} />}
          color="blue"
        />
        <KPICard
          title="Taux Approbation"
          value={totalDemandes > 0 ? `${tauxApprobation}%` : '—'}
          subtitle="Prédiction = 0 (approuvé)"
          icon={<CheckCircle size={20} />}
          color="green"
        />
        <KPICard
          title="Risque Moyen"
          value={totalDemandes > 0 ? `${avgProb}%` : '—'}
          subtitle="Probabilité moyenne"
          icon={<AlertTriangle size={20} />}
          color="yellow"
        />
        <KPICard
          title="Modèles Actifs"
          value={modelsLoading ? '…' : activeModels}
          subtitle={`Sur ${models.length} modèle${models.length !== 1 ? 's' : ''} chargé${models.length !== 1 ? 's' : ''}`}
          icon={<Cpu size={20} />}
          color="purple"
        />
      </div>

      {/* Charts row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Risk distribution bar chart */}
        <div className="card p-5">
          <SectionHeader title="Distribution des Risques" subtitle="Nombre de scorings par niveau de risque" />
          {history.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-48 text-gray-400 dark:text-gray-600">
              <AlertTriangle size={32} className="mb-2 opacity-40" />
              <p className="text-sm">Aucune donnée disponible</p>
              <p className="text-xs mt-1">Effectuez un scoring pour voir les statistiques</p>
            </div>
          ) : (
            <ResponsiveContainer width="100%" height={200}>
              <BarChart data={riskBarData} margin={{ top: 4, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                <Tooltip content={<CustomTooltip />} />
                <Bar dataKey="value" name="Scorings" radius={[4, 4, 0, 0]}>
                  {riskBarData.map((entry) => (
                    <Cell key={entry.name} fill={RISK_COLORS[entry.name] || '#6b7280'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>

        {/* Activity line chart */}
        <div className="card p-5">
          <SectionHeader title="Activité de Scoring" subtitle="7 derniers jours" />
          <ResponsiveContainer width="100%" height={200}>
            <LineChart data={activityData} margin={{ top: 4, right: 8, left: -16, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
              <XAxis dataKey="date" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
              <Tooltip content={<CustomTooltip />} />
              <Line
                type="monotone"
                dataKey="Scorings"
                stroke="#3b82f6"
                strokeWidth={2}
                dot={{ r: 4, fill: '#3b82f6' }}
                activeDot={{ r: 6 }}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Model performance table */}
      <div className="card p-5">
        <SectionHeader
          title="Performance des Modèles"
          subtitle="Métriques d'évaluation (données d'entraînement)"
          action={
            <button onClick={handleRefresh} className="btn-secondary text-xs gap-1.5" disabled={refreshing}>
              <RefreshCw size={13} className={refreshing ? 'animate-spin' : ''} />
              Actualiser
            </button>
          }
        />
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-200 dark:border-gray-700">
                {['Algorithme', 'AUC', 'Accuracy', 'Précision', 'Rappel', 'F1-Score'].map((h) => (
                  <th key={h} className="text-left py-2 px-3 text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {MODEL_COMPARISON.map((row, i) => (
                <tr key={row.algorithm} className={`border-b border-gray-100 dark:border-gray-700/50 ${i === 0 ? 'bg-brand-50/50 dark:bg-brand-900/10' : ''}`}>
                  <td className="py-3 px-3 font-medium text-gray-900 dark:text-gray-100">
                    {row.algorithm}
                    {i === 0 && <span className="ml-2 text-xs bg-brand-100 text-brand-700 dark:bg-brand-900/30 dark:text-brand-400 px-1.5 py-0.5 rounded-full">Meilleur</span>}
                  </td>
                  <td className="py-3 px-3 font-semibold text-brand-600 dark:text-brand-400">{row.auc.toFixed(4)}</td>
                  <td className="py-3 px-3 text-gray-700 dark:text-gray-300">{(row.accuracy * 100).toFixed(2)}%</td>
                  <td className="py-3 px-3 text-gray-700 dark:text-gray-300">{(row.precision * 100).toFixed(2)}%</td>
                  <td className="py-3 px-3 text-gray-700 dark:text-gray-300">{(row.recall * 100).toFixed(2)}%</td>
                  <td className="py-3 px-3 text-gray-700 dark:text-gray-300">{(row.f1 * 100).toFixed(2)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Recent activity + Quick actions */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Recent scorings */}
        <div className="card p-5 lg:col-span-2">
          <SectionHeader
            title="Activité Récente"
            subtitle="Derniers scorings effectués"
            action={
              <button onClick={() => navigate('/history')} className="text-xs text-brand-600 hover:text-brand-700 dark:text-brand-400 flex items-center gap-1">
                Voir tout <ArrowRight size={12} />
              </button>
            }
          />
          {recentHistory.length === 0 ? (
            <div className="text-center py-8 text-gray-400 dark:text-gray-600">
              <FileText size={32} className="mx-auto mb-2 opacity-40" />
              <p className="text-sm">Aucun scoring récent</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-200 dark:border-gray-700">
                    {['Date', 'Modèle', 'Probabilité', 'Risque', 'Décision'].map((h) => (
                      <th key={h} className="text-left py-2 px-2 text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {recentHistory.map((entry) => (
                    <tr key={entry.id} className="border-b border-gray-100 dark:border-gray-700/50 hover:bg-gray-50 dark:hover:bg-gray-700/30 transition-colors">
                      <td className="py-2.5 px-2 text-gray-500 dark:text-gray-400 text-xs whitespace-nowrap">
                        {new Date(entry.id).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
                      </td>
                      <td className="py-2.5 px-2 font-medium text-gray-800 dark:text-gray-200 text-xs">{entry.label}</td>
                      <td className="py-2.5 px-2 font-semibold text-gray-900 dark:text-gray-100">
                        {((entry.probability || 0) * 100).toFixed(1)}%
                      </td>
                      <td className="py-2.5 px-2">
                        <RiskBadge label={entry.risk_label} size="sm" />
                      </td>
                      <td className="py-2.5 px-2">
                        <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${entry.prediction === 0 ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400' : 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400'}`}>
                          {entry.prediction === 0 ? 'Approuvé' : 'Refusé'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Quick actions */}
        <div className="card p-5">
          <SectionHeader title="Accès Rapide" subtitle="Lancer un scoring" />
          <div className="space-y-3">
            {[
              { id: 'octroi',     label: "Scoring d'Octroi",       icon: TrendingUp, color: 'text-blue-600 bg-blue-50 dark:bg-blue-900/20 dark:text-blue-400' },
              { id: 'behavioral', label: 'Scoring Comportemental',  icon: TrendingUp, color: 'text-purple-600 bg-purple-50 dark:bg-purple-900/20 dark:text-purple-400' },
              { id: 'retard',     label: 'Prédiction Retard 30j',   icon: TrendingUp, color: 'text-amber-600 bg-amber-50 dark:bg-amber-900/20 dark:text-amber-400' },
            ].map((m) => (
              <button
                key={m.id}
                onClick={() => navigate(`/scoring/${m.id}`)}
                className="w-full flex items-center gap-3 p-3 rounded-lg border border-gray-200 dark:border-gray-700 hover:border-brand-300 dark:hover:border-brand-600 hover:bg-brand-50 dark:hover:bg-brand-900/10 transition-all group text-left"
              >
                <div className={`p-2 rounded-lg ${m.color}`}>
                  <m.icon size={16} />
                </div>
                <span className="text-sm font-medium text-gray-700 dark:text-gray-300 group-hover:text-brand-700 dark:group-hover:text-brand-400 flex-1">
                  {m.label}
                </span>
                <ArrowRight size={14} className="text-gray-400 group-hover:text-brand-500 transition-colors" />
              </button>
            ))}
          </div>

          {/* Models status */}
          <div className="mt-5 pt-4 border-t border-gray-200 dark:border-gray-700">
            <p className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide mb-3">Statut des modèles</p>
            {modelsLoading ? (
              <div className="flex justify-center py-4"><LoadingSpinner size={20} /></div>
            ) : models.length === 0 ? (
              <p className="text-xs text-gray-400 dark:text-gray-500">Aucun modèle chargé</p>
            ) : (
              <div className="space-y-2">
                {models.map((m) => (
                  <div key={m.model_id} className="flex items-center justify-between text-xs">
                    <span className="text-gray-600 dark:text-gray-400 truncate">{m.label}</span>
                    <span className={`flex items-center gap-1 font-medium ${m.available ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-500 dark:text-red-400'}`}>
                      <span className={`w-1.5 h-1.5 rounded-full ${m.available ? 'bg-emerald-500' : 'bg-red-500'}`} />
                      {m.available ? 'Actif' : 'Inactif'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
