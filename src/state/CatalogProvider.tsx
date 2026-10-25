import AsyncStorage from "@react-native-async-storage/async-storage";
import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from "react";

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
import { bundledCatalog } from "@/services/catalogSource";
import {
  CATALOG_CACHE_KEY,
  loadStagingCatalog,
  readCatalogEnv,
  warnStagingFailure,
  withRemotePhotos,
} from "@/services/stagingCatalog";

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
  });
  const [publish, dispatchPublish] = useReducer(
    reduceCatalogPublish,
    env.staging,
    (staging: boolean) => initialCatalogPublish(staging, withRemotePhotos(bundledCatalog.listPlants(), staging)),
  );
  const [refreshing, setRefreshing] = useState(false);
  const session = useRef<StagingSession>({ attempt: 0, timedOut: false, outcome: "pending" });

  const load = useCallback(async (attempt: number) => {
    const online = await phoneIsOnline();
    const result = await loadStagingCatalog({
      staging: true,
      anonKey: env.anonKey,
      online,
      fetcher: (url, init) => fetch(url, init),
      cache: {
        read: () => AsyncStorage.getItem(CATALOG_CACHE_KEY),
        write: (text) => AsyncStorage.setItem(CATALOG_CACHE_KEY, text),
      },
      bundled: bundledCatalogRecords,
    });
    if (!stagingResultIsCurrent(session.current, attempt)) return;
    session.current = stagingSessionResolved(session.current, result.origin === "remote");
    dispatchPublish({
      type: "resolved",
      plants: withRemotePhotos(adaptCatalog(result.records), true),
      savedNote: result.savedNote,
    });
  }, [env.anonKey]);

  const refresh = useCallback(async () => {
    if (!env.staging) return;
    const next = openStagingSession(session.current.attempt);
    session.current = next;
    setRefreshing(true);
    try {
      await load(next.attempt);
    } finally {
      if (stagingResultIsCurrent(session.current, next.attempt)) setRefreshing(false);
    }
  }, [env.staging, load]);

  useEffect(() => {
    if (!env.staging) return;
    const next = openStagingSession(session.current.attempt);
    session.current = next;
    const timer = setTimeout(() => {
      if (!stagingResultIsCurrent(session.current, next.attempt)) return;
      if (session.current.outcome === "remote") return;
      session.current = stagingSessionTimedOut(session.current);
      warnStagingFailure(true, new Error("Staging catalog was still loading."));
      dispatchPublish({ type: "timeout" });
    }, STAGING_CATALOG_WAIT_MS);
    void load(next.attempt).finally(() => clearTimeout(timer));
    return () => clearTimeout(timer);
  }, [env.staging, load]);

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
      staging: env.staging,
      ready: publish.ready,
      plants: publish.plants,
      savedNote: publish.savedNote,
      refreshing,
      refresh,
      getPlant: (id: string) => byId.get(id),
    };
  }, [env.staging, publish.plants, publish.ready, publish.savedNote, refresh, refreshing]);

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
