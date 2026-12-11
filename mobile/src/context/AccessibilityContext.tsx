import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { AccessibilityInfo, AppState, Platform } from 'react-native';

export type AccessibilityPreferences = {
  textSize: 'default' | 'large' | 'extraLarge';
  boldText: boolean;
  highContrast: boolean;
  motion: 'system' | 'reduce';
};

const STORAGE_KEY = '@near-me/accessibility/v1';
const DEFAULT_PREFERENCES: AccessibilityPreferences = {
  textSize: 'default', boldText: false, highContrast: false, motion: 'system',
};
const TEXT_SCALES = { default: 1, large: 1.25, extraLarge: 1.5 } as const;

type AccessibilityContextValue = {
  ready: boolean;
  storageError: string | null;
  saving: boolean;
  preferences: AccessibilityPreferences;
  textScale: number;
  boldText: boolean;
  highContrast: boolean;
  reduceMotion: boolean;
  systemBoldText: boolean;
  systemReduceMotion: boolean;
  updatePreferences: (patch: Partial<AccessibilityPreferences>) => Promise<boolean>;
  resetPreferences: () => Promise<boolean>;
  retryStorage: () => Promise<boolean>;
};

const AccessibilityContext = createContext<AccessibilityContextValue>({
  ready: false, storageError: null, saving: false, preferences: DEFAULT_PREFERENCES,
  textScale: 1, boldText: false, highContrast: false, reduceMotion: false,
  systemBoldText: false, systemReduceMotion: false,
  updatePreferences: async () => false,
  resetPreferences: async () => false,
  retryStorage: async () => false,
});

// Only known values are restored. Storage contains preferences, never account
// credentials or health information; the same device choices also apply at login.
function readPreferences(raw: string | null): AccessibilityPreferences {
  if (!raw) return { ...DEFAULT_PREFERENCES };
  const stored: unknown = JSON.parse(raw);
  if (!stored || typeof stored !== 'object' || !('version' in stored) || stored.version !== 1 ||
      !('preferences' in stored) || !stored.preferences || typeof stored.preferences !== 'object') {
    throw new Error('Unsupported accessibility preferences.');
  }
  const values = stored.preferences as Record<string, unknown>;
  return {
    textSize: values.textSize === 'large' || values.textSize === 'extraLarge' ? values.textSize : 'default',
    boldText: values.boldText === true,
    highContrast: values.highContrast === true,
    motion: values.motion === 'reduce' ? 'reduce' : 'system',
  };
}

export function AccessibilityProvider({ children }: { children: ReactNode }) {
  const [preferences, setPreferences] = useState<AccessibilityPreferences>({ ...DEFAULT_PREFERENCES });
  const [ready, setReady] = useState(false);
  const [storageError, setStorageError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [systemReduceMotion, setSystemReduceMotion] = useState(false);
  const [systemBoldText, setSystemBoldText] = useState(false);
  const current = useRef(preferences);
  const alive = useRef(true);
  const hydrated = useRef(false);
  const loadFailed = useRef(false);
  const revision = useRef(0);
  const storageQueue = useRef<Promise<unknown>>(Promise.resolve());

  const loadPreferences = useCallback(async () => {
    const request = revision.current;
    try {
      const restored = readPreferences(await AsyncStorage.getItem(STORAGE_KEY));
      // A retry must not replace preferences edited while its read was pending.
      if (!alive.current || request !== revision.current) return false;
      current.current = restored;
      setPreferences(restored);
      setStorageError(null);
      loadFailed.current = false;
      return true;
    } catch {
      if (alive.current && request === revision.current) {
        loadFailed.current = true;
        setStorageError('Saved accessibility preferences could not be loaded. Retry, or choose your settings again.');
      }
      return false;
    } finally {
      hydrated.current = true;
      if (alive.current) setReady(true);
    }
  }, []);

  useEffect(() => {
    alive.current = true;
    storageQueue.current = loadPreferences();
    let motionRevision = 0;
    let boldRevision = 0;
    const refreshSystemSettings = () => {
      const motionRequest = ++motionRevision;
      const boldRequest = ++boldRevision;
      void AccessibilityInfo.isReduceMotionEnabled().then(enabled => {
        if (alive.current && motionRequest === motionRevision) setSystemReduceMotion(enabled);
      }).catch(() => { /* Keep the last known device preference when unavailable. */ });
      if (Platform.OS === 'ios') {
        void AccessibilityInfo.isBoldTextEnabled().then(enabled => {
          if (alive.current && boldRequest === boldRevision) setSystemBoldText(enabled);
        }).catch(() => { /* Android has no equivalent React Native bold-text query. */ });
      }
    };
    refreshSystemSettings();
    const motion = AccessibilityInfo.addEventListener('reduceMotionChanged', enabled => {
      ++motionRevision;
      setSystemReduceMotion(enabled);
    });
    const bold = Platform.OS === 'ios'
      ? AccessibilityInfo.addEventListener('boldTextChanged', enabled => {
        ++boldRevision;
        setSystemBoldText(enabled);
      }) : undefined;
    const appState = AppState.addEventListener('change', state => {
      if (state === 'active') refreshSystemSettings();
    });
    return () => {
      alive.current = false;
      ++motionRevision;
      ++boldRevision;
      motion.remove();
      bold?.remove();
      appState.remove();
    };
  }, [loadPreferences]);

  const persist = useCallback((next: AccessibilityPreferences) => {
    const request = ++revision.current;
    setSaving(true);
    // Serial writes prevent rapid toggles from saving an older choice last.
    const operation = storageQueue.current.then(async () => {
      try {
        await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, preferences: next }));
        if (alive.current && request === revision.current) {
          loadFailed.current = false;
          setStorageError(null);
        }
        return true;
      } catch {
        if (alive.current && request === revision.current) {
          setStorageError('Your changes are applied, but could not be saved on this device. Retry to keep them after closing the app.');
        }
        return false;
      } finally {
        if (alive.current && request === revision.current) setSaving(false);
      }
    });
    storageQueue.current = operation;
    return operation;
  }, []);

  const updatePreferences = useCallback(async (patch: Partial<AccessibilityPreferences>) => {
    if (!hydrated.current) return false;
    const next = { ...current.current, ...patch };
    loadFailed.current = false;
    current.current = next;
    setPreferences(next);
    return persist(next);
  }, [persist]);

  const resetPreferences = useCallback(() => updatePreferences({ ...DEFAULT_PREFERENCES }), [updatePreferences]);
  const retryStorage = useCallback(() => {
    if (!loadFailed.current) return persist(current.current);
    const operation = storageQueue.current.then(loadPreferences);
    storageQueue.current = operation;
    return operation;
  }, [loadPreferences, persist]);

  const value = useMemo<AccessibilityContextValue>(() => ({
    ready, storageError, saving, preferences,
    textScale: TEXT_SCALES[preferences.textSize],
    boldText: preferences.boldText || systemBoldText,
    highContrast: preferences.highContrast,
    // App preferences can reduce motion, but never override an OS request to do so.
    reduceMotion: preferences.motion === 'reduce' || systemReduceMotion,
    systemBoldText, systemReduceMotion,
    updatePreferences, resetPreferences, retryStorage,
  }), [ready, storageError, saving, preferences, systemBoldText, systemReduceMotion,
    updatePreferences, resetPreferences, retryStorage]);

  return <AccessibilityContext.Provider value={value}>{children}</AccessibilityContext.Provider>;
}

export const useAccessibility = () => useContext(AccessibilityContext);
