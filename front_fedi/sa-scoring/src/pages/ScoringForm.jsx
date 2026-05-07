import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useForm, Controller } from 'react-hook-form';
import {
  ChevronDown, ChevronUp, Send, RotateCcw,
  HelpCircle, CheckCircle, XCircle, AlertTriangle,
  Search, UserCheck,
} from 'lucide-react';
import { fetchSchema, postPredict, extractErrorMessage } from '../api/client';
import { useApp } from '../context/AppContext';
import {
  ScoreGauge, RiskBadge, LoadingSpinner, ErrorAlert,
} from '../components/UI/index';

// ── Model meta ────────────────────────────────────────────────────────────────
const MODEL_META = {
  octroi:     { label: "Scoring d'Octroi",         color: 'blue' },
  behavioral: { label: 'Scoring Comportemental',    color: 'purple' },
  retard:     { label: 'Prédiction de Retard 30j',  color: 'amber' },
};

// ── Tooltip ───────────────────────────────────────────────────────────────────
function HelperTooltip({ text }) {
  const [visible, setVisible] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!visible) return;
    const handler = (e) => { if (ref.current && !ref.current.contains(e.target)) setVisible(false); };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [visible]);

  if (!text) return null;
  return (
    <span ref={ref} className="relative inline-flex ml-1">
      <button
        type="button"
        onMouseEnter={() => setVisible(true)}
        onMouseLeave={() => setVisible(false)}
        onClick={() => setVisible((v) => !v)}
        className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 transition-colors"
      >
        <HelpCircle size={13} />
      </button>
      {visible && (
        <div className="absolute z-50 bottom-full left-1/2 -translate-x-1/2 mb-2 w-56 bg-gray-900 dark:bg-gray-700 text-white text-xs rounded-lg px-3 py-2 shadow-xl pointer-events-none">
          {text}
          <div className="absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent border-t-gray-900 dark:border-t-gray-700" />
        </div>
      )}
    </span>
  );
}

// ── Segmented control ─────────────────────────────────────────────────────────
function SegmentedControl({ options, value, onChange, error }) {
  return (
    <div className={`flex flex-wrap gap-1.5 ${error ? 'ring-1 ring-red-400 rounded-lg p-1' : ''}`}>
      {options.map((opt) => {
        const optVal = typeof opt === 'object' ? opt.value : opt;
        const optLabel = typeof opt === 'object' ? opt.label : opt;
        const isActive = String(value) === String(optVal);
        return (
          <button
            key={optVal}
            type="button"
            onClick={() => onChange(optVal)}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-all ${
              isActive
                ? 'bg-brand-600 text-white border-brand-600 shadow-sm'
                : 'bg-white text-gray-600 border-gray-300 hover:bg-gray-50 dark:bg-gray-700 dark:text-gray-300 dark:border-gray-600 dark:hover:bg-gray-600'
            }`}
          >
            {optLabel}
          </button>
        );
      })}
    </div>
  );
}

// ── Field renderer ────────────────────────────────────────────────────────────
function FieldRenderer({ field, control, errors }) {
  const { name, kind, placeholder, control: controlType, options, helper } = field;
  const error = errors[name];

  return (
    <div className="space-y-1">
      <label className="label flex items-center">
        {name.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())}
        {helper && <HelperTooltip text={helper} />}
      </label>

      <Controller
        name={name}
        control={control}
        rules={{ required: 'Ce champ est requis' }}
        render={({ field: f }) => {
          if (controlType === 'segmented' && options?.length) {
            return (
              <SegmentedControl
                options={options}
                value={f.value ?? ''}
                onChange={f.onChange}
                error={!!error}
              />
            );
          }
          // input
          return (
            <input
              {...f}
              type={kind === 'number' ? 'number' : 'text'}
              placeholder={placeholder || ''}
              step={kind === 'number' ? 'any' : undefined}
              className={`input-field ${error ? 'border-red-400 focus:ring-red-400 focus:border-red-400' : ''}`}
            />
          );
        }}
      />

      {error && (
        <p className="text-xs text-red-500 flex items-center gap-1">
          <AlertTriangle size={11} /> {error.message}
        </p>
      )}
    </div>
  );
}

// ── Collapsible section ───────────────────────────────────────────────────────
function FormSection({ title, fields, control, errors, defaultOpen = true }) {
  const [open, setOpen] = useState(defaultOpen);
  const hasErrors = fields.some((f) => errors[f.name]);

  return (
    <div className="card overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`w-full flex items-center justify-between px-5 py-4 text-left transition-colors hover:bg-gray-50 dark:hover:bg-gray-700/50 ${hasErrors ? 'bg-red-50 dark:bg-red-900/10' : ''}`}
      >
        <div className="flex items-center gap-2">
          <span className="font-semibold text-gray-900 dark:text-gray-100 text-sm">{title}</span>
          {hasErrors && <span className="text-xs text-red-500 font-medium">• Erreurs</span>}
        </div>
        {open ? <ChevronUp size={16} className="text-gray-400" /> : <ChevronDown size={16} className="text-gray-400" />}
      </button>
      {open && (
        <div className="px-5 pb-5 grid grid-cols-1 sm:grid-cols-2 gap-4 border-t border-gray-100 dark:border-gray-700 pt-4">
          {fields.map((field) => (
            <FieldRenderer key={field.name} field={field} control={control} errors={errors} />
          ))}
        </div>
      )}
    </div>
  );
}

// ── Result panel ──────────────────────────────────────────────────────────────
function ResultPanel({ result, onReset }) {
  const score = Math.round((result.probability || 0) * 100);
  const isApproved = result.prediction === 0;

  return (
    <div className="card p-6 animate-slide-up">
      <div className="flex items-center justify-between mb-6">
        <h3 className="text-lg font-bold text-gray-900 dark:text-gray-100">Résultat du Scoring</h3>
        <button onClick={onReset} className="btn-secondary text-xs gap-1.5">
          <RotateCcw size={13} /> Nouveau scoring
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-center">
        {/* Gauge */}
        <div className="flex flex-col items-center">
          <ScoreGauge score={score} label="Probabilité %" size={180} />
        </div>

        {/* Decision */}
        <div className="flex flex-col items-center gap-4">
          <div className={`flex flex-col items-center gap-2 p-5 rounded-2xl w-full ${isApproved ? 'bg-emerald-50 dark:bg-emerald-900/20' : 'bg-red-50 dark:bg-red-900/20'}`}>
            {isApproved
              ? <CheckCircle size={40} className="text-emerald-500" />
              : <XCircle    size={40} className="text-red-500" />
            }
            <p className={`text-xl font-bold ${isApproved ? 'text-emerald-700 dark:text-emerald-300' : 'text-red-700 dark:text-red-300'}`}>
              {isApproved ? 'Approuvé' : 'Refusé'}
            </p>
            <p className="text-sm text-gray-500 dark:text-gray-400">Prédiction: {result.prediction}</p>
          </div>
          <RiskBadge label={result.risk_label} size="lg" />
        </div>

        {/* Probability detail */}
        <div className="space-y-3">
          <div className="bg-gray-50 dark:bg-gray-700/50 rounded-xl p-4">
            <p className="text-xs text-gray-500 dark:text-gray-400 mb-1">Probabilité de risque</p>
            <p className="text-3xl font-bold text-gray-900 dark:text-gray-100">{score}%</p>
            <div className="mt-2 h-2 bg-gray-200 dark:bg-gray-600 rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-1000 ${score < 33 ? 'bg-emerald-500' : score < 66 ? 'bg-amber-500' : 'bg-red-500'}`}
                style={{ width: `${score}%` }}
              />
            </div>
          </div>
          <div className="bg-gray-50 dark:bg-gray-700/50 rounded-xl p-4">
            <p className="text-xs text-gray-500 dark:text-gray-400 mb-1">Modèle utilisé</p>
            <p className="text-sm font-semibold text-gray-800 dark:text-gray-200">{result.label}</p>
          </div>
        </div>
      </div>

      {/* Used values table */}
      {result.used_values && Object.keys(result.used_values).length > 0 && (
        <div className="mt-6 border-t border-gray-200 dark:border-gray-700 pt-5">
          <p className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-3">Valeurs utilisées pour le calcul</p>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-gray-200 dark:border-gray-700">
                  <th className="text-left py-2 px-3 text-gray-500 dark:text-gray-400 font-semibold uppercase tracking-wide">Variable</th>
                  <th className="text-left py-2 px-3 text-gray-500 dark:text-gray-400 font-semibold uppercase tracking-wide">Valeur</th>
                </tr>
              </thead>
              <tbody>
                {Object.entries(result.used_values).map(([k, v]) => (
                  <tr key={k} className="border-b border-gray-100 dark:border-gray-700/50">
                    <td className="py-2 px-3 font-medium text-gray-700 dark:text-gray-300">{k}</td>
                    <td className="py-2 px-3 text-gray-600 dark:text-gray-400">{String(v)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Main component ────────────────────────────────────────────────────────────
export default function ScoringForm() {
  const { modelId } = useParams();
  const navigate = useNavigate();
  const { addHistoryEntry, addToast } = useApp();

  const [schema, setSchema]       = useState(null);
  const [schemaLoading, setSchemaLoading] = useState(true);
  const [schemaError, setSchemaError]     = useState(null);
  const [submitting, setSubmitting]       = useState(false);
  const [result, setResult]               = useState(null);

  // Client ID search (behavioral & retard only)
  const [clientId, setClientId]       = useState('');
  const [clientLoading, setClientLoading] = useState(false);
  const [clientError, setClientError]     = useState(null);
  const [clientFound, setClientFound]     = useState(false);

  const meta = MODEL_META[modelId] || { label: modelId, color: 'blue' };

  const {
    control,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm({ mode: 'onBlur' });

  // Load schema
  const loadSchema = useCallback(async () => {
    if (!modelId) return;
    setSchemaLoading(true);
    setSchemaError(null);
    try {
      const data = await fetchSchema(modelId);
      setSchema(data);
    } catch (err) {
      setSchemaError(extractErrorMessage(err));
    } finally {
      setSchemaLoading(false);
    }
  }, [modelId]);

  useEffect(() => {
    setResult(null);
    reset();
    loadSchema();
  }, [modelId, loadSchema, reset]);

  // Group fields by section
  const sections = useMemo(() => {
    if (!schema?.fields) return [];
    const map = new Map();
    schema.fields.forEach((f) => {
      const sec = f.section || 'Général';
      if (!map.has(sec)) map.set(sec, []);
      map.get(sec).push(f);
    });
    return Array.from(map.entries()).map(([title, fields]) => ({ title, fields }));
  }, [schema]);

  // Submit
  const onSubmit = async (formData) => {
    setSubmitting(true);
    try {
      // Convert numeric strings to numbers where kind === 'number'
      const values = {};
      schema.fields.forEach((f) => {
        const raw = formData[f.name];
        values[f.name] = f.kind === 'number' && raw !== '' && raw !== undefined
          ? Number(raw)
          : raw;
      });

      const res = await postPredict(modelId, values);
      setResult(res);

      // Save to history
      addHistoryEntry({
        model_id:    modelId,
        label:       res.label || meta.label,
        prediction:  res.prediction,
        probability: res.probability,
        risk_label:  res.risk_label,
        used_values: res.used_values,
      });

      addToast(`Scoring terminé : ${res.risk_label}`, res.prediction === 0 ? 'success' : 'warning');
    } catch (err) {
      addToast(extractErrorMessage(err), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReset = () => {
    setResult(null);
    reset();
    setClientId('');
    setClientError(null);
    setClientFound(false);
  };

  // Fetch client data and pre-fill form
  const fetchClientData = async () => {
    if (!clientId) return;
    setClientLoading(true);
    setClientError(null);
    setClientFound(false);
    try {
      const res = await fetch(`http://127.0.0.1:8000/api/client/${clientId}/${modelId}`);
      if (!res.ok) throw new Error(`Client ${clientId} introuvable`);
      const data = await res.json();
      reset(data);
      setClientFound(true);
      addToast(`Données du client ${clientId} chargées`, 'success');
    } catch (err) {
      setClientError(err.message || 'Erreur lors de la recherche du client');
    } finally {
      setClientLoading(false);
    }
  };

  // ── Render ─────────────────────────────────────────────────────────────────
  if (schemaLoading) {
    return (
      <div className="flex flex-col items-center justify-center py-24 gap-4">
        <LoadingSpinner size={40} />
        <p className="text-gray-500 dark:text-gray-400">Chargement du schéma…</p>
      </div>
    );
  }

  if (schemaError) {
    return (
      <div className="max-w-xl mx-auto py-12 space-y-4">
        <ErrorAlert message={schemaError} onRetry={loadSchema} />
        <button onClick={() => navigate('/')} className="btn-secondary w-full justify-center">
          Retour au tableau de bord
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6 animate-fade-in">
      {/* Page header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="page-title">{meta.label}</h2>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
            {schema?.fields?.length || 0} variable{schema?.fields?.length !== 1 ? 's' : ''} • Remplissez tous les champs pour obtenir un score
          </p>
        </div>
        <div className="flex gap-2">
          {['octroi', 'behavioral', 'retard'].filter((id) => id !== modelId).map((id) => (
            <button
              key={id}
              onClick={() => navigate(`/scoring/${id}`)}
              className="btn-secondary text-xs"
            >
              {MODEL_META[id]?.label}
            </button>
          ))}
        </div>
      </div>

      {/* Result panel (shown after submit) */}
      {result && <ResultPanel result={result} onReset={handleReset} />}

      {/* Client ID Search - uniquement pour behavioral et retard */}
      {(modelId === 'behavioral' || modelId === 'retard') && !result && (
        <div className="card p-5 border-l-4 border-brand-500">
          <h3 className="font-semibold text-gray-900 dark:text-gray-100 mb-3 flex items-center gap-2">
            <Search size={16} className="text-brand-600" />
            {modelId === 'retard' ? 'Recherche par ID Demande' : 'Recherche par ID Client'}
          </h3>
          <div className="flex gap-3 items-start">
            <input
              type="number"
              value={clientId}
              onChange={(e) => setClientId(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && fetchClientData()}
              placeholder={modelId === 'retard' ? "Entrez l'ID de la demande..." : "Entrez l'ID du client..."}
              className="input-field flex-1"
            />
            <button
              type="button"
              onClick={fetchClientData}
              disabled={clientLoading || !clientId}
              className="btn-primary gap-2 whitespace-nowrap"
            >
              {clientLoading ? <LoadingSpinner size={15} /> : <Search size={15} />}
              Rechercher
            </button>
          </div>
          {clientFound && (
            <p className="mt-2 text-sm text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
              <UserCheck size={14} /> Client trouvé — champs pré-remplis automatiquement
            </p>
          )}
          {clientError && (
            <p className="mt-2 text-sm text-red-500 flex items-center gap-1.5">
              <AlertTriangle size={14} /> {clientError}
            </p>
          )}
        </div>
      )}

      {/* Form */}
      {!result && (
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
          {sections.map((sec, i) => (
            <FormSection
              key={sec.title}
              title={sec.title}
              fields={sec.fields}
              control={control}
              errors={errors}
              defaultOpen={i === 0}
            />
          ))}

          {sections.length === 0 && (
            <div className="card p-8 text-center text-gray-400 dark:text-gray-600">
              <p>Aucun champ disponible pour ce modèle.</p>
            </div>
          )}

          {sections.length > 0 && (
            <div className="flex items-center justify-between pt-2">
              <button type="button" onClick={handleReset} className="btn-secondary">
                <RotateCcw size={15} /> Réinitialiser
              </button>
              <button type="submit" className="btn-primary px-8" disabled={submitting}>
                {submitting ? (
                  <><LoadingSpinner size={16} /> Calcul en cours…</>
                ) : (
                  <><Send size={15} /> Calculer le score</>
                )}
              </button>
            </div>
          )}
        </form>
      )}
    </div>
  );
}
