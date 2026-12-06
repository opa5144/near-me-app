import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { fetchPreferences, settingsErrorMessage } from '../api/settings';
import type { PreferencesResponse } from '../api/settings';

interface PreferencesContextValue {
  preferences: PreferencesResponse | null;
  loading: boolean;
  error: string | null;
  refreshPreferences: () => Promise<void>;
  applyPreferences: (response: PreferencesResponse) => void;
}

const PreferencesContext = createContext<PreferencesContextValue | undefined>(undefined);

// This provider belongs to the authenticated navigator and is discarded on logout.
// A saved response invalidates older reads so they cannot undo a recent change.
export function PreferencesProvider({ children }: { children: ReactNode }) {
  const [preferences, setPreferences] = useState<PreferencesResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const alive = useRef(true);
  const revision = useRef(0);
  const controller = useRef<AbortController | null>(null);

  const applyPreferences = useCallback((response: PreferencesResponse) => {
    if (!alive.current) return;
    ++revision.current;
    controller.current?.abort();
    setPreferences(response); setError(null); setLoading(false);
  }, []);

  const refreshPreferences = useCallback(async () => {
    if (!alive.current) return;
    const request = ++revision.current;
    controller.current?.abort();
    const pending = new AbortController();
    controller.current = pending;
    setLoading(true); setError(null);
    try {
      const response = await fetchPreferences(pending.signal);
      if (alive.current && revision.current === request) setPreferences(response);
    } catch (reason) {
      if (alive.current && revision.current === request && !pending.signal.aborted) {
        setError(settingsErrorMessage(reason, 'Your preferences could not be loaded. Please try again.'));
      }
    } finally {
      if (alive.current && revision.current === request) setLoading(false);
    }
  }, []);

  useEffect(() => {
    alive.current = true;
    void refreshPreferences();
    return () => { alive.current = false; ++revision.current; controller.current?.abort(); };
  }, [refreshPreferences]);

  return <PreferencesContext.Provider value={{ preferences, loading, error, refreshPreferences, applyPreferences }}>
    {children}
  </PreferencesContext.Provider>;
}

export function usePreferences(): PreferencesContextValue {
  const context = useContext(PreferencesContext);
  if (!context) throw new Error('usePreferences must be used within PreferencesProvider.');
  return context;
}
