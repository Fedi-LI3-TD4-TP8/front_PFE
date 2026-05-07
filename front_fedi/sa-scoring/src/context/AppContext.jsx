import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
} from 'react';
import { fetchHealth, fetchModels, refreshClient } from '../api/client';

// ── Constants ────────────────────────────────────────────────────────────────
const LS_HISTORY = 'sa_scoring_history';
const LS_THEME   = 'sa_scoring_theme';
const LS_API     = 'sa_scoring_api_base';
const HEALTH_INTERVAL = 30_000; // 30 s

// ── Initial state ────────────────────────────────────────────────────────────
const initialState = {
  // API
  apiBase: localStorage.getItem(LS_API) || 'http://localhost:8080',
  apiStatus: 'unknown',   // 'ok' | 'error' | 'unknown' | 'loading'
  // Models
  models: [],
  modelsLoading: false,
  modelsError: null,
  // History
  history: [],
  // Theme
  darkMode: localStorage.getItem(LS_THEME) === 'dark',
  // Toast queue
  toasts: [],
};

// ── Reducer ──────────────────────────────────────────────────────────────────
function reducer(state, action) {
  switch (action.type) {
    case 'SET_API_BASE':
      return { ...state, apiBase: action.payload };
    case 'SET_API_STATUS':
      return { ...state, apiStatus: action.payload };
    case 'SET_MODELS':
      return { ...state, models: action.payload, modelsLoading: false, modelsError: null };
    case 'SET_MODELS_LOADING':
      return { ...state, modelsLoading: action.payload };
    case 'SET_MODELS_ERROR':
      return { ...state, modelsError: action.payload, modelsLoading: false };
    case 'SET_HISTORY':
      return { ...state, history: action.payload };
    case 'ADD_HISTORY':
      return { ...state, history: [action.payload, ...state.history] };
    case 'CLEAR_HISTORY':
      return { ...state, history: [] };
    case 'TOGGLE_DARK':
      return { ...state, darkMode: !state.darkMode };
    case 'SET_DARK':
      return { ...state, darkMode: action.payload };
    case 'ADD_TOAST':
      return { ...state, toasts: [...state.toasts, action.payload] };
    case 'REMOVE_TOAST':
      return { ...state, toasts: state.toasts.filter((t) => t.id !== action.payload) };
    default:
      return state;
  }
}

// ── Context ──────────────────────────────────────────────────────────────────
const AppContext = createContext(null);

let toastCounter = 0;

export function AppProvider({ children }) {
  const [state, dispatch] = useReducer(reducer, {
    ...initialState,
    history: (() => {
      try {
        return JSON.parse(localStorage.getItem(LS_HISTORY) || '[]');
      } catch (_) {
        return [];
      }
    })(),
  });

  // ── Dark mode sync ─────────────────────────────────────────────────────────
  useEffect(() => {
    const root = document.documentElement;
    if (state.darkMode) {
      root.classList.add('dark');
      localStorage.setItem(LS_THEME, 'dark');
    } else {
      root.classList.remove('dark');
      localStorage.setItem(LS_THEME, 'light');
    }
  }, [state.darkMode]);

  // ── History persistence ────────────────────────────────────────────────────
  useEffect(() => {
    try {
      localStorage.setItem(LS_HISTORY, JSON.stringify(state.history));
    } catch (_) {
      // storage full — ignore
    }
  }, [state.history]);

  // ── API health polling ─────────────────────────────────────────────────────
  const checkHealth = useCallback(async () => {
    dispatch({ type: 'SET_API_STATUS', payload: 'loading' });
    try {
      await fetchHealth();
      dispatch({ type: 'SET_API_STATUS', payload: 'ok' });
    } catch (_) {
      dispatch({ type: 'SET_API_STATUS', payload: 'error' });
    }
  }, []);

  const intervalRef = useRef(null);

  useEffect(() => {
    checkHealth();
    intervalRef.current = setInterval(checkHealth, HEALTH_INTERVAL);
    return () => clearInterval(intervalRef.current);
  }, [checkHealth]);

  // ── Load models ────────────────────────────────────────────────────────────
  const loadModels = useCallback(async () => {
    dispatch({ type: 'SET_MODELS_LOADING', payload: true });
    try {
      const data = await fetchModels();
      dispatch({ type: 'SET_MODELS', payload: data.models || [] });
    } catch (err) {
      dispatch({ type: 'SET_MODELS_ERROR', payload: err.message });
    }
  }, []);

  useEffect(() => {
    loadModels();
  }, [loadModels]);

  // ── Actions ────────────────────────────────────────────────────────────────
  const setApiBase = useCallback((url) => {
    localStorage.setItem(LS_API, url);
    dispatch({ type: 'SET_API_BASE', payload: url });
    refreshClient();
  }, []);

  const toggleDark = useCallback(() => dispatch({ type: 'TOGGLE_DARK' }), []);

  const addHistoryEntry = useCallback((entry) => {
    dispatch({ type: 'ADD_HISTORY', payload: { ...entry, id: Date.now() } });
  }, []);

  const clearHistory = useCallback(() => {
    dispatch({ type: 'CLEAR_HISTORY' });
    localStorage.removeItem(LS_HISTORY);
  }, []);

  const addToast = useCallback((message, type = 'info', duration = 4000) => {
    const id = ++toastCounter;
    dispatch({ type: 'ADD_TOAST', payload: { id, message, type } });
    setTimeout(() => dispatch({ type: 'REMOVE_TOAST', payload: id }), duration);
  }, []);

  const removeToast = useCallback((id) => {
    dispatch({ type: 'REMOVE_TOAST', payload: id });
  }, []);

  const value = useMemo(
    () => ({
      ...state,
      checkHealth,
      loadModels,
      setApiBase,
      toggleDark,
      addHistoryEntry,
      clearHistory,
      addToast,
      removeToast,
    }),
    [
      state,
      checkHealth,
      loadModels,
      setApiBase,
      toggleDark,
      addHistoryEntry,
      clearHistory,
      addToast,
      removeToast,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

/** @returns {ReturnType<typeof import('./AppContext').AppProvider>} */
export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used within AppProvider');
  return ctx;
}

export default AppContext;
