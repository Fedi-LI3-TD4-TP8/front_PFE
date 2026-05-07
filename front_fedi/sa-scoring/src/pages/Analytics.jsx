import React, { useMemo } from 'react';
import {
  PieChart, Pie, Cell, AreaChart, Area,
  RadarChart, Radar, PolarGrid, PolarAngleAxis, PolarRadiusAxis,
  XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer,
} from 'recharts';
import { TrendingUp, PieChart as PieIcon, Activity, Target } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { KPICard, RiskBadge, SectionHeader, EmptyState } from '../components/UI/index';

// ── Hard-coded model comparison data ─────────────────────────────────────────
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

const CHART_COLORS = ['#3b82f6', '#8b5cf6', '#f59e0b', '#10b981', '#ef4444'];

// ── Helpers ───────────────────────────────────────────────────────────────────
function buildPieData(history) {
  const counts = { 'Faible risque': 0, 'Risque moyen': 0, 'Risque eleve': 0 };
  history.forEach((h) => {
    if (counts[h.risk_label] !== undefined) counts[h.risk_label]++;
  });
  return Object.entries(counts)
    .filter(([, v]) => v > 0)
    .map(([name, value]) => ({ name, value }));
}

function buildAreaData(history) {
  const days = [];
  for (let i = 13; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    days.push({
      date: d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' }),
      ts: d.toDateString(),
      'Faible risque': 0,
      'Risque moyen': 0,
      'Risque eleve': 0,
    });
  }
  history.forEach((h) => {
    const ts = new Date(h.id).toDateString();
    const day = days.find((d) => d.ts === ts);
    if (day && h.risk_label in day) day[h.risk_label]++;
  });
  return days.map(({ date, ...rest }) => ({ date, ...rest }));
}

function buildRadarData() {
  return MODEL_COMPARISON.map((m) => ({
    subject: m.algorithm.replace('Regression', 'Reg.').replace('Boosting', 'Boost.'),
    AUC:       Math.round(m.auc * 100),
    Accuracy:  Math.round(m.accuracy * 100),
    Précision: Math.round(m.precision * 100),
    Rappel:    Math.round(m.recall * 100),
    F1:        Math.round(m.f1 * 100),
  }));
}

// ── Custom tooltip ────────────────────────────────────────────────────────────
function CustomTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 shadow-lg text-xs">
      <p className="font-semibold text-gray-700 dark:text-gray-300 mb-1">{label}</p>
      {payload.map((p) => (
        <p key={p.name} style={{ color: p.color || p.stroke }} className="font-medium">
          {p.name}: {p.value}
        </p>
      ))}
    </div>
  );
}

function PieTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const { name, value, percent } = payload[0];
  return (
    <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-2 shadow-lg text-xs">
      <p className="font-semibold text-gray-700 dark:text-gray-300">{name}</p>
      <p className="text-gray-600 dark:text-gray-400">{value} ({(percent * 100).toFixed(1)}%)</p>
    </div>
  );
}

// ── Component ─────────────────────────────────────────────────────────────────
export default function Analytics() {
  const { history } = useApp();

  const pieData    = useMemo(() => buildPieData(history), [history]);
  const areaData   = useMemo(() => buildAreaData(history), [history]);
  const radarData  = useMemo(() => buildRadarData(), []);

  // KPI metrics
  const totalScorings = history.length;
  const avgProb = totalScorings > 0
    ? (history.reduce((s, h) => s + (h.probability || 0), 0) / totalScorings * 100).toFixed(1)
    : '—';
  const highRisk = history.filter((h) => h.risk_label === 'Risque eleve').length;
  const highRiskPct = totalScorings > 0 ? ((highRisk / totalScorings) * 100).toFixed(1) : '—';
  const approvalRate = totalScorings > 0
    ? ((history.filter((h) => h.prediction === 0).length / totalScorings) * 100).toFixed(1)
    : '—';

  // Per-model breakdown
  const modelBreakdown = useMemo(() => {
    const map = {};
    history.forEach((h) => {
      if (!map[h.model_id]) map[h.model_id] = { label: h.label, count: 0, approved: 0, totalProb: 0 };
      map[h.model_id].count++;
      if (h.prediction === 0) map[h.model_id].approved++;
      map[h.model_id].totalProb += h.probability || 0;
    });
    return Object.entries(map).map(([id, v]) => ({
      id,
      label: v.label,
      count: v.count,
      approvalRate: v.count > 0 ? ((v.approved / v.count) * 100).toFixed(1) : '—',
      avgProb: v.count > 0 ? ((v.totalProb / v.count) * 100).toFixed(1) : '—',
    }));
  }, [history]);

  // Radar per-model data (one entry per model, metrics as keys)
  const radarPerModel = useMemo(() => {
    const metrics = ['AUC', 'Accuracy', 'Précision', 'Rappel', 'F1'];
    return metrics.map((metric) => {
      const entry = { metric };
      MODEL_COMPARISON.forEach((m) => {
        const key = metric === 'AUC' ? 'auc' : metric === 'Accuracy' ? 'accuracy' : metric === 'Précision' ? 'precision' : metric === 'Rappel' ? 'recall' : 'f1';
        entry[m.algorithm] = Math.round(m[key] * 100);
      });
      return entry;
    });
  }, []);

  return (
    <div className="space-y-6 animate-fade-in">
      {/* KPI row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <KPICard title="Total Scorings"      value={totalScorings}                    icon={<Activity size={20} />}   color="blue" />
        <KPICard title="Probabilité Moyenne" value={totalScorings > 0 ? `${avgProb}%` : '—'} icon={<TrendingUp size={20} />} color="purple" />
        <KPICard title="Taux Risque Élevé"   value={totalScorings > 0 ? `${highRiskPct}%` : '—'} icon={<Target size={20} />}    color="red" />
        <KPICard title="Taux Approbation"    value={totalScorings > 0 ? `${approvalRate}%` : '—'} icon={<PieIcon size={20} />}   color="green" />
      </div>

      {/* Pie + Area */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Pie chart */}
        <div className="card p-5">
          <SectionHeader title="Distribution des Risques" subtitle="Répartition par niveau de risque" />
          {pieData.length === 0 ? (
            <EmptyState
              icon={<PieIcon size={40} />}
              title="Aucune donnée"
              description="Effectuez des scorings pour voir la distribution"
            />
          ) : (
            <div className="flex items-center gap-4">
              <ResponsiveContainer width="60%" height={220}>
                <PieChart>
                  <Pie
                    data={pieData}
                    cx="50%"
                    cy="50%"
                    innerRadius={55}
                    outerRadius={90}
                    paddingAngle={3}
                    dataKey="value"
                  >
                    {pieData.map((entry) => (
                      <Cell key={entry.name} fill={RISK_COLORS[entry.name] || '#6b7280'} />
                    ))}
                  </Pie>
                  <Tooltip content={<PieTooltip />} />
                </PieChart>
              </ResponsiveContainer>
              <div className="flex-1 space-y-3">
                {pieData.map((entry) => (
                  <div key={entry.name} className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <div className="w-3 h-3 rounded-full" style={{ backgroundColor: RISK_COLORS[entry.name] }} />
                      <span className="text-xs text-gray-600 dark:text-gray-400">{entry.name}</span>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-bold text-gray-900 dark:text-gray-100">{entry.value}</p>
                      <p className="text-xs text-gray-400">{((entry.value / totalScorings) * 100).toFixed(1)}%</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Area chart */}
        <div className="card p-5">
          <SectionHeader title="Tendances de Scoring" subtitle="14 derniers jours par niveau de risque" />
          <ResponsiveContainer width="100%" height={220}>
            <AreaChart data={areaData} margin={{ top: 4, right: 8, left: -20, bottom: 0 }}>
              <defs>
                {Object.entries(RISK_COLORS).map(([key, color]) => (
                  <linearGradient key={key} id={`grad-${key.replace(/ /g, '-')}`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%"  stopColor={color} stopOpacity={0.3} />
                    <stop offset="95%" stopColor={color} stopOpacity={0.02} />
                  </linearGradient>
                ))}
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
              <XAxis dataKey="date" tick={{ fontSize: 10 }} />
              <YAxis tick={{ fontSize: 10 }} allowDecimals={false} />
              <Tooltip content={<CustomTooltip />} />
              <Legend wrapperStyle={{ fontSize: '11px' }} />
              {Object.entries(RISK_COLORS).map(([key, color]) => (
                <Area
                  key={key}
                  type="monotone"
                  dataKey={key}
                  stroke={color}
                  strokeWidth={2}
                  fill={`url(#grad-${key.replace(/ /g, '-')})`}
                />
              ))}
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Radar chart */}
      <div className="card p-5">
        <SectionHeader title="Comparaison des Modèles" subtitle="Radar des métriques de performance (×100)" />
        <div className="flex flex-col lg:flex-row items-center gap-6">
          <ResponsiveContainer width="100%" height={280}>
            <RadarChart data={radarPerModel} margin={{ top: 10, right: 30, left: 30, bottom: 10 }}>
              <PolarGrid stroke="#e5e7eb" />
              <PolarAngleAxis dataKey="metric" tick={{ fontSize: 12 }} />
              <PolarRadiusAxis angle={90} domain={[0, 100]} tick={{ fontSize: 10 }} />
              {MODEL_COMPARISON.map((m, i) => (
                <Radar
                  key={m.algorithm}
                  name={m.algorithm}
                  dataKey={m.algorithm}
                  stroke={CHART_COLORS[i]}
                  fill={CHART_COLORS[i]}
                  fillOpacity={0.15}
                  strokeWidth={2}
                />
              ))}
              <Legend wrapperStyle={{ fontSize: '11px' }} />
              <Tooltip content={<CustomTooltip />} />
            </RadarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Per-model breakdown */}
      <div className="card p-5">
        <SectionHeader title="Analyse par Modèle" subtitle="Statistiques détaillées par modèle de scoring" />
        {modelBreakdown.length === 0 ? (
          <EmptyState
            icon={<Activity size={32} />}
            title="Aucune donnée"
            description="Effectuez des scorings pour voir l'analyse par modèle"
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-200 dark:border-gray-700">
                  {['Modèle', 'Scorings', 'Taux Approbation', 'Probabilité Moy.'].map((h) => (
                    <th key={h} className="text-left py-2 px-3 text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {modelBreakdown.map((row) => (
                  <tr key={row.id} className="border-b border-gray-100 dark:border-gray-700/50">
                    <td className="py-3 px-3 font-medium text-gray-900 dark:text-gray-100">{row.label}</td>
                    <td className="py-3 px-3 text-gray-700 dark:text-gray-300">{row.count}</td>
                    <td className="py-3 px-3">
                      <div className="flex items-center gap-2">
                        <div className="flex-1 h-1.5 bg-gray-200 dark:bg-gray-700 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-emerald-500 rounded-full"
                            style={{ width: `${row.approvalRate}%` }}
                          />
                        </div>
                        <span className="text-gray-700 dark:text-gray-300 text-xs w-10 text-right">{row.approvalRate}%</span>
                      </div>
                    </td>
                    <td className="py-3 px-3 font-semibold text-gray-900 dark:text-gray-100">{row.avgProb}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
