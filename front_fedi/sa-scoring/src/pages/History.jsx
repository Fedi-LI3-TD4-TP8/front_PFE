import React, { useMemo, useState } from 'react';
import {
  History as HistoryIcon, Download, Trash2, Search,
  Filter, ChevronDown, ChevronUp, AlertTriangle,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { RiskBadge, EmptyState, SectionHeader } from '../components/UI/index';

const MODEL_OPTIONS = [
  { value: '', label: 'Tous les modèles' },
  { value: 'octroi',     label: "Scoring d'Octroi" },
  { value: 'behavioral', label: 'Scoring Comportemental' },
  { value: 'retard',     label: 'Prédiction Retard 30j' },
];

const RISK_OPTIONS = [
  { value: '', label: 'Tous les risques' },
  { value: 'Faible risque', label: 'Faible risque' },
  { value: 'Risque moyen',  label: 'Risque moyen' },
  { value: 'Risque eleve',  label: 'Risque élevé' },
];

const PAGE_SIZE_OPTIONS = [10, 25, 50, 100];

function SortIcon({ field, sortField, sortDir }) {
  if (sortField !== field) return <ChevronDown size={12} className="text-gray-300 dark:text-gray-600" />;
  return sortDir === 'asc'
    ? <ChevronUp size={12} className="text-brand-500" />
    : <ChevronDown size={12} className="text-brand-500" />;
}

export default function History() {
  const { history, clearHistory, addToast } = useApp();

  const [search,    setSearch]    = useState('');
  const [modelFilter, setModelFilter] = useState('');
  const [riskFilter,  setRiskFilter]  = useState('');
  const [dateFrom,  setDateFrom]  = useState('');
  const [dateTo,    setDateTo]    = useState('');
  const [sortField, setSortField] = useState('id');
  const [sortDir,   setSortDir]   = useState('desc');
  const [page,      setPage]      = useState(1);
  const [pageSize,  setPageSize]  = useState(25);
  const [confirmClear, setConfirmClear] = useState(false);

  // ── Filtering ───────────────────────────────────────────────────────────────
  const filtered = useMemo(() => {
    let data = [...history];

    if (search.trim()) {
      const q = search.toLowerCase();
      data = data.filter(
        (h) =>
          h.label?.toLowerCase().includes(q) ||
          h.risk_label?.toLowerCase().includes(q) ||
          h.model_id?.toLowerCase().includes(q)
      );
    }

    if (modelFilter) data = data.filter((h) => h.model_id === modelFilter);
    if (riskFilter)  data = data.filter((h) => h.risk_label === riskFilter);

    if (dateFrom) {
      const from = new Date(dateFrom).getTime();
      data = data.filter((h) => h.id >= from);
    }
    if (dateTo) {
      const to = new Date(dateTo).getTime() + 86_400_000;
      data = data.filter((h) => h.id <= to);
    }

    // Sort
    data.sort((a, b) => {
      let av = a[sortField];
      let bv = b[sortField];
      if (typeof av === 'string') av = av.toLowerCase();
      if (typeof bv === 'string') bv = bv.toLowerCase();
      if (av < bv) return sortDir === 'asc' ? -1 : 1;
      if (av > bv) return sortDir === 'asc' ? 1 : -1;
      return 0;
    });

    return data;
  }, [history, search, modelFilter, riskFilter, dateFrom, dateTo, sortField, sortDir]);

  // ── Pagination ──────────────────────────────────────────────────────────────
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const paginated  = filtered.slice((page - 1) * pageSize, page * pageSize);

  const handleSort = (field) => {
    if (sortField === field) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDir('desc');
    }
    setPage(1);
  };

  const resetFilters = () => {
    setSearch('');
    setModelFilter('');
    setRiskFilter('');
    setDateFrom('');
    setDateTo('');
    setPage(1);
  };

  // ── Export ──────────────────────────────────────────────────────────────────
  const handleExport = () => {
    const data = filtered.map((h) => ({
      id:          h.id,
      date:        new Date(h.id).toISOString(),
      model_id:    h.model_id,
      label:       h.label,
      prediction:  h.prediction,
      probability: h.probability,
      risk_label:  h.risk_label,
    }));
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement('a');
    a.href     = url;
    a.download = `sa-scoring-history-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    addToast(`${data.length} entrée${data.length !== 1 ? 's' : ''} exportée${data.length !== 1 ? 's' : ''}`, 'success');
  };

  // ── Clear ───────────────────────────────────────────────────────────────────
  const handleClear = () => {
    if (!confirmClear) { setConfirmClear(true); return; }
    clearHistory();
    setConfirmClear(false);
    addToast('Historique effacé', 'info');
  };

  const COLUMNS = [
    { key: 'id',          label: 'Date',         sortable: true },
    { key: 'label',       label: 'Modèle',        sortable: true },
    { key: 'probability', label: 'Probabilité',   sortable: true },
    { key: 'risk_label',  label: 'Risque',         sortable: true },
    { key: 'prediction',  label: 'Décision',       sortable: true },
  ];

  return (
    <div className="space-y-5 animate-fade-in">
      {/* Header */}
      <SectionHeader
        title="Historique des Scorings"
        subtitle={`${history.length} entrée${history.length !== 1 ? 's' : ''} au total`}
        action={
          <div className="flex items-center gap-2">
            <button onClick={handleExport} className="btn-secondary text-xs gap-1.5" disabled={filtered.length === 0}>
              <Download size={13} /> Exporter JSON
            </button>
            <button
              onClick={handleClear}
              className={`text-xs gap-1.5 ${confirmClear ? 'btn-danger' : 'btn-secondary'}`}
              disabled={history.length === 0}
              onBlur={() => setConfirmClear(false)}
            >
              <Trash2 size={13} /> {confirmClear ? 'Confirmer?' : 'Effacer tout'}
            </button>
          </div>
        }
      />

      {/* Filters */}
      <div className="card p-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {/* Search */}
          <div className="relative lg:col-span-2">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              placeholder="Rechercher…"
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              className="input-field pl-8 text-sm"
            />
          </div>

          {/* Model filter */}
          <div className="relative">
            <Filter size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <select
              value={modelFilter}
              onChange={(e) => { setModelFilter(e.target.value); setPage(1); }}
              className="input-field pl-8 text-sm appearance-none"
            >
              {MODEL_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </div>

          {/* Risk filter */}
          <select
            value={riskFilter}
            onChange={(e) => { setRiskFilter(e.target.value); setPage(1); }}
            className="input-field text-sm appearance-none"
          >
            {RISK_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>

          {/* Reset */}
          <button onClick={resetFilters} className="btn-secondary text-xs justify-center">
            Réinitialiser
          </button>
        </div>

        {/* Date range */}
        <div className="flex items-center gap-3 mt-3">
          <span className="text-xs text-gray-500 dark:text-gray-400 shrink-0">Période :</span>
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => { setDateFrom(e.target.value); setPage(1); }}
            className="input-field text-xs w-40"
          />
          <span className="text-xs text-gray-400">→</span>
          <input
            type="date"
            value={dateTo}
            onChange={(e) => { setDateTo(e.target.value); setPage(1); }}
            className="input-field text-xs w-40"
          />
          <span className="text-xs text-gray-400 ml-auto">
            {filtered.length} résultat{filtered.length !== 1 ? 's' : ''}
          </span>
        </div>
      </div>

      {/* Table */}
      <div className="card overflow-hidden">
        {history.length === 0 ? (
          <EmptyState
            icon={<HistoryIcon size={40} />}
            title="Aucun historique"
            description="Les résultats de vos scorings apparaîtront ici"
          />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<Search size={40} />}
            title="Aucun résultat"
            description="Modifiez vos filtres pour voir des résultats"
            action={<button onClick={resetFilters} className="btn-secondary text-sm">Réinitialiser les filtres</button>}
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-gray-50 dark:bg-gray-700/50">
                  <tr className="border-b border-gray-200 dark:border-gray-700">
                    {COLUMNS.map((col) => (
                      <th
                        key={col.key}
                        className={`text-left py-3 px-4 text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide ${col.sortable ? 'cursor-pointer hover:text-gray-700 dark:hover:text-gray-200 select-none' : ''}`}
                        onClick={() => col.sortable && handleSort(col.key)}
                      >
                        <span className="flex items-center gap-1">
                          {col.label}
                          {col.sortable && <SortIcon field={col.key} sortField={sortField} sortDir={sortDir} />}
                        </span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {paginated.map((entry) => (
                    <tr
                      key={entry.id}
                      className="border-b border-gray-100 dark:border-gray-700/50 hover:bg-gray-50 dark:hover:bg-gray-700/30 transition-colors"
                    >
                      <td className="py-3 px-4 text-gray-500 dark:text-gray-400 text-xs whitespace-nowrap">
                        {new Date(entry.id).toLocaleString('fr-FR', {
                          day: '2-digit', month: '2-digit', year: 'numeric',
                          hour: '2-digit', minute: '2-digit',
                        })}
                      </td>
                      <td className="py-3 px-4 font-medium text-gray-800 dark:text-gray-200 whitespace-nowrap">
                        {entry.label}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2">
                          <div className="w-16 h-1.5 bg-gray-200 dark:bg-gray-700 rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full ${
                                (entry.probability || 0) < 0.33 ? 'bg-emerald-500' :
                                (entry.probability || 0) < 0.66 ? 'bg-amber-500' : 'bg-red-500'
                              }`}
                              style={{ width: `${((entry.probability || 0) * 100).toFixed(0)}%` }}
                            />
                          </div>
                          <span className="font-semibold text-gray-900 dark:text-gray-100 text-xs">
                            {((entry.probability || 0) * 100).toFixed(1)}%
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <RiskBadge label={entry.risk_label} size="sm" />
                      </td>
                      <td className="py-3 px-4">
                        <span className={`inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full ${
                          entry.prediction === 0
                            ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400'
                            : 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400'
                        }`}>
                          {entry.prediction === 0 ? '✓ Approuvé' : '✗ Refusé'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Pagination */}
            <div className="flex items-center justify-between px-4 py-3 border-t border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-700/30">
              <div className="flex items-center gap-2 text-xs text-gray-500 dark:text-gray-400">
                <span>Lignes par page :</span>
                <select
                  value={pageSize}
                  onChange={(e) => { setPageSize(Number(e.target.value)); setPage(1); }}
                  className="input-field text-xs py-1 w-16"
                >
                  {PAGE_SIZE_OPTIONS.map((n) => <option key={n} value={n}>{n}</option>)}
                </select>
                <span className="ml-2">
                  {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, filtered.length)} sur {filtered.length}
                </span>
              </div>

              <div className="flex items-center gap-1">
                <button
                  onClick={() => setPage(1)}
                  disabled={page === 1}
                  className="px-2 py-1 text-xs rounded border border-gray-200 dark:border-gray-600 disabled:opacity-40 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
                >
                  «
                </button>
                <button
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={page === 1}
                  className="px-2 py-1 text-xs rounded border border-gray-200 dark:border-gray-600 disabled:opacity-40 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
                >
                  ‹
                </button>
                {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                  const start = Math.max(1, Math.min(page - 2, totalPages - 4));
                  const p = start + i;
                  return p <= totalPages ? (
                    <button
                      key={p}
                      onClick={() => setPage(p)}
                      className={`px-2.5 py-1 text-xs rounded border transition-colors ${
                        p === page
                          ? 'bg-brand-600 text-white border-brand-600'
                          : 'border-gray-200 dark:border-gray-600 hover:bg-gray-100 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-300'
                      }`}
                    >
                      {p}
                    </button>
                  ) : null;
                })}
                <button
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  disabled={page === totalPages}
                  className="px-2 py-1 text-xs rounded border border-gray-200 dark:border-gray-600 disabled:opacity-40 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
                >
                  ›
                </button>
                <button
                  onClick={() => setPage(totalPages)}
                  disabled={page === totalPages}
                  className="px-2 py-1 text-xs rounded border border-gray-200 dark:border-gray-600 disabled:opacity-40 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
                >
                  »
                </button>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Warning for large history */}
      {history.length > 500 && (
        <div className="flex items-center gap-2 p-3 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-700 rounded-xl text-xs text-amber-700 dark:text-amber-300">
          <AlertTriangle size={14} />
          L'historique contient {history.length} entrées. Pensez à exporter et effacer pour maintenir les performances.
        </div>
      )}
    </div>
  );
}
