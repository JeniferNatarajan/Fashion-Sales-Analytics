import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { apiGet } from '../lib/api.js';

const EMPTY_FILTERS = { start_date: '', end_date: '', product: '', category: '' };
const EMPTY_OPTIONS = {
  products: [],
  categories: [],
  product_categories: {},
  date_min: null,
  date_max: null,
};

const AppContext = createContext(null);

export function AppProvider({ children }) {
  const [datasets, setDatasets] = useState([]);
  const [active, setActive] = useState(null);
  const [filterOptions, setFilterOptions] = useState(EMPTY_OPTIONS);
  const [filters, setFiltersState] = useState(EMPTY_FILTERS);
  const [loadingDatasets, setLoadingDatasets] = useState(true);
  const [datasetsError, setDatasetsError] = useState(null);
  const [toasts, setToasts] = useState([]);

  const activeIdRef = useRef(null);
  const toastCounter = useRef(0);
  const toastTimers = useRef(new Map());

  const dismissToast = useCallback((id) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
    const timer = toastTimers.current.get(id);
    if (timer) {
      window.clearTimeout(timer);
      toastTimers.current.delete(id);
    }
  }, []);

  const pushToast = useCallback(
    (message, type = 'success') => {
      toastCounter.current += 1;
      const id = toastCounter.current;
      setToasts((current) => [...current.slice(-3), { id, message, type }]);
      const timer = window.setTimeout(() => {
        setToasts((current) => current.filter((toast) => toast.id !== id));
        toastTimers.current.delete(id);
      }, 4500);
      toastTimers.current.set(id, timer);
    },
    [],
  );

  useEffect(
    () => () => {
      toastTimers.current.forEach((timer) => window.clearTimeout(timer));
      toastTimers.current.clear();
    },
    [],
  );

  const applyDatasetPayload = useCallback((payload) => {
    if (!payload) return;
    if (payload.datasets) setDatasets(payload.datasets);
    const nextActive = payload.active ?? null;
    setActive(nextActive);
    if (payload.filter_options) setFilterOptions({ ...EMPTY_OPTIONS, ...payload.filter_options });

    const nextId = nextActive ? nextActive.id : null;
    if (activeIdRef.current !== nextId) {
      activeIdRef.current = nextId;
      setFiltersState(EMPTY_FILTERS);
    }
  }, []);

  const refreshDatasets = useCallback(
    async ({ silent = false } = {}) => {
      if (!silent) setLoadingDatasets(true);
      try {
        const payload = await apiGet('/datasets');
        applyDatasetPayload(payload);
        setDatasetsError(null);
        return payload;
      } catch (error) {
        setDatasetsError(error.message || 'Could not load datasets.');
        return null;
      } finally {
        setLoadingDatasets(false);
      }
    },
    [applyDatasetPayload],
  );

  useEffect(() => {
    refreshDatasets();
  }, [refreshDatasets]);

  const updateFilter = useCallback(
    (key, value) => {
      setFiltersState((previous) => {
        const next = { ...previous, [key]: value ?? '' };

        if (key === 'product' && value) {
          const productCategory = filterOptions.product_categories?.[value];
          if (productCategory) next.category = productCategory;
        }

        if (key === 'category' && previous.product) {
          const productCategory = filterOptions.product_categories?.[previous.product];
          if (value && productCategory && productCategory !== value) next.product = '';
        }

        if (next.start_date && next.end_date && next.start_date > next.end_date) {
          if (key === 'start_date') next.end_date = next.start_date;
          if (key === 'end_date') next.start_date = next.end_date;
        }

        return next;
      });
    },
    [filterOptions],
  );

  const resetFilters = useCallback(() => setFiltersState(EMPTY_FILTERS), []);

  const activeFilterCount = useMemo(
    () => Object.values(filters).filter((value) => String(value || '').trim() !== '').length,
    [filters],
  );

  const value = useMemo(
    () => ({
      datasets,
      active,
      filterOptions,
      filters,
      loadingDatasets,
      datasetsError,
      activeFilterCount,
      refreshDatasets,
      applyDatasetPayload,
      updateFilter,
      resetFilters,
      toasts,
      pushToast,
      dismissToast,
    }),
    [
      datasets,
      active,
      filterOptions,
      filters,
      loadingDatasets,
      datasetsError,
      activeFilterCount,
      refreshDatasets,
      applyDatasetPayload,
      updateFilter,
      resetFilters,
      toasts,
      pushToast,
      dismissToast,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used inside <AppProvider>.');
  }
  return context;
}
