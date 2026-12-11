import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useIsFocused } from '@react-navigation/native';

// Refresh only a visible, focused screen while the app is active. One request
// runs at a time; leaving the screen cancels its reads and releases the timer.
export function useForegroundPolling(refresh: (signal: AbortSignal) => Promise<void>, active = true, intervalMs = 10_000) {
  const focused = useIsFocused();
  const [foreground, setForeground] = useState(AppState.currentState === 'active');
  const latest = useRef(refresh);
  latest.current = refresh;
  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => setForeground(state === 'active'));
    return () => subscription.remove();
  }, []);
  useEffect(() => {
    if (!active || !focused || !foreground) return;
    const controller = new AbortController();
    let pending = false;
    const run = async () => {
      if (pending || controller.signal.aborted) return;
      pending = true;
      try { await latest.current(controller.signal); }
      catch { /* Each resource owns its user-facing error message. */ }
      finally { pending = false; }
    };
    void run();
    const timer = setInterval(() => { void run(); }, intervalMs);
    return () => { controller.abort(); clearInterval(timer); };
  }, [active, focused, foreground, intervalMs]);
}
