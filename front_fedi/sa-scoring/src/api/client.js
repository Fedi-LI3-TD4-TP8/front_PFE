import axios from 'axios';

/** Reads the base URL from localStorage (set in Settings page) or falls back to /api proxy */
const getBaseURL = () => {
  try {
    const stored = localStorage.getItem('sa_scoring_api_base');
    if (stored) return `${stored}/api`;
  } catch (_) {
    // ignore
  }
  return '/api';
};

const buildClient = () =>
  axios.create({
    baseURL: getBaseURL(),
    timeout: 15000,
    headers: { 'Content-Type': 'application/json' },
  });

/** Re-creates the client so it picks up any base-URL change from Settings */
let _client = buildClient();

export const refreshClient = () => {
  _client = buildClient();
};

// ── Request interceptor ──────────────────────────────────────────────────────
const getClient = () => _client;

// ── API methods ──────────────────────────────────────────────────────────────

/**
 * GET /api/health
 * @returns {{ status: string }}
 */
export const fetchHealth = () => getClient().get('/health').then((r) => r.data);

/**
 * GET /api/models
 * @returns {{ models: Array<{ model_id, label, available, feature_count, path }> }}
 */
export const fetchModels = () => getClient().get('/models').then((r) => r.data);

/**
 * GET /api/models/{model_id}/schema
 * @param {string} modelId
 * @returns {{ model_id, label, fields: FieldSpec[] }}
 */
export const fetchSchema = (modelId) =>
  getClient()
    .get(`/models/${modelId}/schema`)
    .then((r) => r.data);

/**
 * POST /api/models/{model_id}/predict
 * @param {string} modelId
 * @param {{ [field: string]: string|number }} values
 * @returns {{ model_id, label, prediction, probability, risk_label, used_values }}
 */
export const postPredict = (modelId, values) =>
  getClient()
    .post(`/models/${modelId}/predict`, { values })
    .then((r) => r.data);

/**
 * Extracts a human-readable error message from an Axios error.
 * @param {unknown} err
 * @returns {string}
 */
export const extractErrorMessage = (err) => {
  if (axios.isAxiosError(err)) {
    if (err.response?.data?.detail) return String(err.response.data.detail);
    if (err.response?.statusText) return `${err.response.status}: ${err.response.statusText}`;
    if (err.code === 'ECONNABORTED') return 'La requête a expiré. Vérifiez que le serveur est démarré.';
    if (err.code === 'ERR_NETWORK') return 'Impossible de contacter le serveur. Vérifiez l\'URL dans les paramètres.';
  }
  if (err instanceof Error) return err.message;
  return 'Une erreur inattendue est survenue.';
};

export default getClient;
