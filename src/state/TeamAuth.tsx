import { createClient, type Session, type SupabaseClient } from "@supabase/supabase-js";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

import { readCatalogEnv } from "@/services/remoteCatalog";
import { CODE_REJECTED, verifyErrorCopy } from "@/data/fieldCheck";
import { joinSessionChunks, otpSignInParams, otpVerifyParams, sessionChunks } from "@/services/teamSession";

type TeamAuthValue = {
  ready: boolean;
  signedIn: boolean;
  isAdmin: boolean;
  displayName: string | null;
  userId: string | null;
  email: string | null;
  accessToken: string | null;
  sendCode: (email: string) => Promise<string | null>;
  refreshAccessToken: () => Promise<string | null>;
  verifyCode: (email: string, token: string, sentAt?: number | null) => Promise<string | null>;
  signOut: () => Promise<void>;
};

const TeamAuthContext = createContext<TeamAuthValue | null>(null);

export function TeamAuthProvider({ children }: { children: ReactNode }) {
  const env = readCatalogEnv({
    EXPO_PUBLIC_CATALOG_SOURCE: process.env.EXPO_PUBLIC_CATALOG_SOURCE,
    EXPO_PUBLIC_SUPABASE_ANON_KEY: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY,
    EXPO_PUBLIC_SUPABASE_URL: process.env.EXPO_PUBLIC_SUPABASE_URL,
  });
  const [session, setSession] = useState<Session | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [displayName, setDisplayName] = useState<string | null>(null);
  const [ready, setReady] = useState(!env.supabaseUrl || !env.anonKey);
  const client = useMemo(() => (env.supabaseUrl && env.anonKey ? createTeamClient(env.supabaseUrl, env.anonKey) : null), [env.anonKey, env.supabaseUrl]);

  useEffect(() => {
    if (!client) return;
    let alive = true;
    void client.auth.getSession().then(({ data }) => {
      if (!alive) return;
      setSession(data.session);
      setReady(true);
    }, () => {
      if (alive) setReady(true);
    });
    const { data } = client.auth.onAuthStateChange((_event, next) => {
      setSession(next);
    });
    return () => {
      alive = false;
      data.subscription.unsubscribe();
    };
  }, [client]);

  useEffect(() => {
    if (!client || !session?.access_token) return;
    let alive = true;
    void client.rpc("admin_am_i_admin").then(({ data, error }) => {
      if (!alive) return;
      const read = readAdminPayload(data);
      setIsAdmin(!error && read.admin);
      setDisplayName(read.displayName);
    }, () => {
      if (alive) setIsAdmin(false);
    });
    return () => {
      alive = false;
    };
  }, [client, session?.access_token]);

  const sendCode = useCallback(async (email: string) => {
    if (!client) return "Team sign-in is unavailable.";
    const { error } = await client.auth.signInWithOtp(otpSignInParams(email));
    if (error) return CODE_REJECTED;
    return null;
  }, [client]);

  const verifyCode = useCallback(async (email: string, token: string, sentAt?: number | null) => {
    if (!client) return "Team sign-in is unavailable.";
    const { error } = await client.auth.verifyOtp(otpVerifyParams(email, token));
    if (error) return verifyErrorCopy(error.message, sentAt == null ? undefined : Date.now() - sentAt);
    return null;
  }, [client]);

  const refreshAccessToken = useCallback(async () => {
    if (!client) return null;
    const { data, error } = await client.auth.refreshSession();
    if (data.session) setSession(data.session);
    if (error || !data.session?.access_token) return null;
    return data.session.access_token;
  }, [client]);

  const signOut = useCallback(async () => {
    await client?.auth.signOut();
    setIsAdmin(false);
  }, [client]);

  const value = useMemo<TeamAuthValue>(() => ({
    ready,
    signedIn: Boolean(session),
    isAdmin: Boolean(session?.access_token) && isAdmin,
    displayName,
    userId: session?.user.id ?? null,
    email: session?.user.email ?? null,
    accessToken: session?.access_token ?? null,
    sendCode,
    verifyCode,
    signOut,
    refreshAccessToken,
  }), [displayName, isAdmin, ready, refreshAccessToken, sendCode, session, signOut, verifyCode]);

  return <TeamAuthContext.Provider value={value}>{children}</TeamAuthContext.Provider>;
}

export function readAdminPayload(data: unknown): { admin: boolean; displayName: string | null } {
  if (data === true) return { admin: true, displayName: "Team member" };
  if (data && typeof data === "object" && "admin" in data) {
    const row = data as { admin?: boolean; display_name?: unknown };
    const named = typeof row.display_name === "string" ? row.display_name.trim() : "";
    return { admin: row.admin === true, displayName: row.admin === true ? named || "Team member" : null };
  }
  return { admin: false, displayName: null };
}

export function useTeamAuth(): TeamAuthValue {
  const value = useContext(TeamAuthContext);
  if (!value) {
    return {
      ready: true,
      signedIn: false,
      isAdmin: false,
      displayName: null,
      userId: null,
      email: null,
      accessToken: null,
      sendCode: async () => "Team sign-in is unavailable.",
      refreshAccessToken: async () => null,
      verifyCode: async () => "Team sign-in is unavailable.",
      signOut: async () => undefined,
    };
  }
  return value;
}

function createTeamClient(url: string, anonKey: string): SupabaseClient {
  return createClient(url, anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
      storage: secureSessionStore(),
    },
  });
}

function secureSessionStore() {
  return {
    async getItem(key: string) {
      const store = await secureStore();
      const count = Number(await store.getItemAsync(chunkKey(key, "n")));
      if (!count) return store.getItemAsync(storageKey(key));
      const parts: string[] = [];
      for (let index = 0; index < count; index += 1) parts.push((await store.getItemAsync(chunkKey(key, index))) ?? "");
      return joinSessionChunks(parts);
    },
    async setItem(key: string, value: string) {
      const store = await secureStore();
      const parts = sessionChunks(value);
      await store.setItemAsync(chunkKey(key, "n"), String(parts.length));
      for (let index = 0; index < parts.length; index += 1) await store.setItemAsync(chunkKey(key, index), parts[index] ?? "");
    },
    async removeItem(key: string) {
      const store = await secureStore();
      const count = Number(await store.getItemAsync(chunkKey(key, "n"))) || 0;
      await store.deleteItemAsync(chunkKey(key, "n"));
      await store.deleteItemAsync(storageKey(key));
      for (let index = 0; index < count; index += 1) await store.deleteItemAsync(chunkKey(key, index));
    },
  };
}

function storageKey(key: string): string {
  return key.replace(/[^A-Za-z0-9._-]/g, "_");
}

function chunkKey(key: string, part: number | "n"): string {
  return `${storageKey(key)}.${part}`;
}

async function secureStore() {
  return import("expo-secure-store");
}
