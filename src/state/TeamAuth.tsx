import { createClient, type Session, type SupabaseClient } from "@supabase/supabase-js";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

import { readCatalogEnv } from "@/services/remoteCatalog";
import { joinSessionChunks, otpSignInParams, otpVerifyParams, sessionChunks } from "@/services/teamSession";

type TeamAuthValue = {
  ready: boolean;
  signedIn: boolean;
  isAdmin: boolean;
  userId: string | null;
  email: string | null;
  accessToken: string | null;
  sendCode: (email: string) => Promise<string | null>;
  verifyCode: (email: string, token: string) => Promise<string | null>;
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
      setIsAdmin(!error && data === true);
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
    if (error) return "Couldn't send the code. Check the email and try again.";
    return null;
  }, [client]);

  const verifyCode = useCallback(async (email: string, token: string) => {
    if (!client) return "Team sign-in is unavailable.";
    const { error } = await client.auth.verifyOtp(otpVerifyParams(email, token));
    if (error) return "That code didn't work. Request a new one.";
    return null;
  }, [client]);

  const signOut = useCallback(async () => {
    await client?.auth.signOut();
    setIsAdmin(false);
  }, [client]);

  const value = useMemo<TeamAuthValue>(() => ({
    ready,
    signedIn: Boolean(session),
    isAdmin: Boolean(session?.access_token) && isAdmin,
    userId: session?.user.id ?? null,
    email: session?.user.email ?? null,
    accessToken: session?.access_token ?? null,
    sendCode,
    verifyCode,
    signOut,
  }), [isAdmin, ready, sendCode, session, signOut, verifyCode]);

  return <TeamAuthContext.Provider value={value}>{children}</TeamAuthContext.Provider>;
}

export function useTeamAuth(): TeamAuthValue {
  const value = useContext(TeamAuthContext);
  if (!value) {
    return {
      ready: true,
      signedIn: false,
      isAdmin: false,
      userId: null,
      email: null,
      accessToken: null,
      sendCode: async () => "Team sign-in is unavailable.",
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
