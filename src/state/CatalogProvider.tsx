import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Network from "expo-network";
import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from "react";
import { AppState } from "react-native";

import { planConnectivityRetry, type NetworkSnapshot } from "@/components/mapRecovery";
import { adaptCatalog } from "@/data/adaptPlant";
import { bundledCatalogRecords } from "@/data/catalog";
import {
  initialCatalogPublish,
  openStagingSession,
  reduceCatalogPublish,
  stagingResultIsCurrent,
  stagingSessionResolved,
  stagingSessionTimedOut,
  STAGING_CATALOG_WAIT_MS,
  type StagingSession,
} from "@/data/catalogPublish";
import type { PlantView } from "@/data/types";
import {
  initialStagingRetry,
  queueStagingRetry,
  reduceStagingRetry,
  type StagingRetryEvent,
  type StagingRetryState,
} from "@/services/catalogRetry";
import { bundledCatalog } from "@/services/catalogSource";
import {
  CATALOG_CACHE_KEY,
  loadRemoteCatalog,
  readCatalogEnv,
  warnStagingFailure,
  withRemotePhotos,
} from "@/services/remoteCatalog";

type CatalogValue = {
  staging: boolean;
  ready: boolean;
  plants: readonly PlantView[];
  savedNote: boolean;
  refreshing: boolean;
  refresh: () => Promise<void>;
  getPlant: (id: string) => PlantView | undefined;
};

const CatalogContext = createContext<CatalogValue | null>(null);

export function CatalogProvider({ children }: { children: ReactNode }) {
  const env = readCatalogEnv({
    EXPO_PUBLIC_CATALOG_SOURCE: process.env.EXPO_PUBLIC_CATALOG_SOURCE,
    EXPO_PUBLIC_SUPABASE_ANON_KEY: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY,
    EXPO_PUBLIC_SUPABASE_URL: process.env.EXPO_PUBLIC_SUPABASE_URL,
  });
  const [publish, dispatchPublish] = useReducer(
    reduceCatalogPublish,
    { remote: env.remote, supabaseUrl: env.supabaseUrl },
    (start: { remote: boolean; supabaseUrl: string | null }) =>
      initialCatalogPublish(start.remote, withRemotePhotos(bundledCatalog.listPlants(), start.supabaseUrl)),
  );
  const [refreshing, setRefreshing] = useState(false);
  const session = useRef<StagingSession>({ attempt: 0, timedOut: false, outcome: "pending" });
  const retry = useRef<StagingRetryState>(initialStagingRetry());
  const retryTimer = useRef<{ cancel: () => void } | null>(null);
  const loadRef = useRef<(attempt: number) => Promise<void>>(async () => undefined);

  const clearRetryTimer = useCallback(() => {
    retryTimer.current?.cancel();
    retryTimer.current = null;
  }, []);

  const beginRetry = useCallback(() => {
    const effect = reduceStagingRetry(retry.current, { type: "start" });
    retry.current = effect.state;
    if (!effect.start) return;
    clearRetryTimer();
    const next = openStagingSession(session.current.attempt);
    session.current = next;
    loadRef.current(next.attempt).catch(() => undefined);
  }, [clearRetryTimer]);

  const applyRetry = useCallback((event: StagingRetryEvent) => {
    if (event.type === "start") return;
    const effect = reduceStagingRetry(retry.current, event);
    retry.current = effect.state;
    clearRetryTimer();
    if (effect.delayMs != null && effect.delayMs > 0) {
      retryTimer.current = queueStagingRetry(effect.delayMs, () => {
        retryTimer.current = null;
        beginRetry();
      });
    }
    if (effect.start) beginRetry();
  }, [beginRetry, clearRetryTimer]);

  const load = useCallback(async (attempt: number) => {
    const result = await loadRemoteCatalog({
      remote: true,
      supabaseUrl: env.supabaseUrl,
      anonKey: env.anonKey,
      online: true,
      resolveOnline: () => phoneIsOnline(),
      fetcher: (url, init) => fetch(url, init),
      cache: {
        read: () => AsyncStorage.getItem(CATALOG_CACHE_KEY),
        write: (text) => AsyncStorage.setItem(CATALOG_CACHE_KEY, text),
      },
      bundled: bundledCatalogRecords,
      attempt,
      onCache: (records) => {
        if (!stagingResultIsCurrent(session.current, attempt)) return;
        if (session.current.outcome === "remote") return;
        dispatchPublish({
          type: "resolved",
          plants: withRemotePhotos(adaptCatalog(records), env.supabaseUrl),
          savedNote: true,
        });
      },
    });
    if (!stagingResultIsCurrent(session.current, attempt)) return;
    session.current = stagingSessionResolved(session.current, result.origin === "remote");
    dispatchPublish({
      type: "resolved",
      plants: withRemotePhotos(adaptCatalog(result.records), env.supabaseUrl),
      savedNote: result.savedNote,
    });
    applyRetry({ type: "result", kind: result.failure, savedNote: result.savedNote });
  }, [applyRetry, env.anonKey, env.supabaseUrl]);

  useEffect(() => {
    loadRef.current = load;
  }, [load]);

  const refresh = useCallback(async () => {
    if (!env.remote) return;
    clearRetryTimer();
    retry.current = { ...initialStagingRetry(), inFlight: true };
    const next = openStagingSession(session.current.attempt);
    session.current = next;
    setRefreshing(true);
    try {
      await load(next.attempt);
    } finally {
      if (stagingResultIsCurrent(session.current, next.attempt)) setRefreshing(false);
    }
  }, [clearRetryTimer, env.remote, load]);

  useEffect(() => {
    if (!env.remote) return;
    const next = openStagingSession(session.current.attempt);
    session.current = next;
    retry.current = { ...retry.current, inFlight: true };
    const timer = setTimeout(() => {
      if (!stagingResultIsCurrent(session.current, next.attempt)) return;
      if (session.current.outcome === "remote") return;
      session.current = stagingSessionTimedOut(session.current);
      warnStagingFailure(true, new Error("Staging catalog was still loading."), next.attempt);
      dispatchPublish({ type: "timeout" });
    }, STAGING_CATALOG_WAIT_MS);
    void load(next.attempt).finally(() => clearTimeout(timer));
    return () => {
      clearTimeout(timer);
      clearRetryTimer();
    };
  }, [clearRetryTimer, env.remote, load]);

  useEffect(() => {
    if (!env.remote) return;
    const app = AppState.addEventListener("change", (next) => {
      if (next === "active") applyRetry({ type: "foreground" });
    });
    let previous: NetworkSnapshot | null = null;
    let lastAt: number | null = null;
    let cancelled = false;
    const onState = (state: NetworkSnapshot) => {
      const waiting = retry.current.showingFallback && retry.current.kind === "network" && !retry.current.inFlight;
      const plan = planConnectivityRetry({
        previous,
        next: state,
        waiting,
        now: Date.now(),
        lastAt,
      });
      previous = plan.previous;
      if (!plan.retry) return;
      lastAt = plan.lastAt;
      applyRetry({ type: "online" });
    };
    void Network.getNetworkStateAsync()
      .then((state) => {
        if (!cancelled) previous = state;
      })
      .catch(() => undefined);
    const net = Network.addNetworkStateListener(onState);
    return () => {
      cancelled = true;
      app.remove();
      net.remove();
    };
  }, [applyRetry, env.remote]);

  useEffect(() => {
    if (!__DEV__ || typeof window === "undefined") return;
    const host = window as Window & { __QC_REFRESH_CATALOG?: () => Promise<void> };
    host.__QC_REFRESH_CATALOG = refresh;
    return () => {
      if (host.__QC_REFRESH_CATALOG === refresh) delete host.__QC_REFRESH_CATALOG;
    };
  }, [refresh]);

  const value = useMemo<CatalogValue>(() => {
    const byId = new Map(publish.plants.map((plant) => [plant.id, plant]));
    return {
      staging: env.remote,
      ready: publish.ready,
      plants: publish.plants,
      savedNote: publish.savedNote,
      refreshing,
      refresh,
      getPlant: (id: string) => byId.get(id),
    };
  }, [env.remote, publish.plants, publish.ready, publish.savedNote, refresh, refreshing]);

  return <CatalogContext.Provider value={value}>{children}</CatalogContext.Provider>;
}

export function useCatalog(): CatalogValue {
  const value = useContext(CatalogContext);
  if (!value) throw new Error("Catalog is unavailable outside the app shell.");
  return value;
}

async function phoneIsOnline(): Promise<boolean> {
  try {
    const Network = await import("expo-network");
    const state = await Network.getNetworkStateAsync();
    if (state.isConnected === false || state.isInternetReachable === false) return false;
  } catch {
    if (typeof navigator !== "undefined" && navigator.onLine === false) return false;
  }
  return true;
}
