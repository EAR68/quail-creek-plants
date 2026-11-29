import * as Network from "expo-network";
import { useEffect, useRef } from "react";
import { AppState } from "react-native";

import { runFieldQueueFlush } from "@/services/fieldQueueFlush";
import { useTeamAuth } from "@/state/TeamAuth";

/**
 * Sends field-check edits saved in an earlier session: on app start, when the
 * app returns to the foreground, and when the connection returns. Only for the
 * signed-in admin who queued them. Field check flushes its own queue while open.
 */
export function FieldQueueFlusher(): null {
  const team = useTeamAuth();
  const latest = useRef(team);
  latest.current = team;
  const online = useRef(false);

  useEffect(() => {
    let alive = true;
    const flush = () => {
      const current = latest.current;
      if (!alive || !online.current || !current.ready || !current.isAdmin || !current.userId) return;
      void runFieldQueueFlush({
        userId: current.userId,
        accessToken: current.accessToken,
        refresh: current.refreshAccessToken,
      }).catch(() => undefined);
    };
    const reachable = (state: { isConnected?: boolean | null; isInternetReachable?: boolean | null }) =>
      state.isConnected !== false && state.isInternetReachable !== false;
    void Network.getNetworkStateAsync().then((state) => {
      online.current = reachable(state);
      flush();
    }, () => undefined);
    const net = Network.addNetworkStateListener((state) => {
      const was = online.current;
      online.current = reachable(state);
      if (!was && online.current) flush();
    });
    const app = AppState.addEventListener("change", (state) => {
      if (state === "active") flush();
    });
    return () => {
      alive = false;
      net.remove();
      app.remove();
    };
  }, [team.ready, team.isAdmin, team.userId]);

  return null;
}
