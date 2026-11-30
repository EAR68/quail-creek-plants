import { ADMIN_SAVE_TIMEOUT_MS } from "@/services/adminRpc";

/**
 * One budget per tap: token refresh and the request together get 15 s from
 * the moment Save, Yes or Undo is tapped (VC49-06).
 */
export const SAVE_BUDGET_MS = ADMIN_SAVE_TIMEOUT_MS;

export function saveDeadline(now = Date.now()): number {
  return now + SAVE_BUDGET_MS;
}

export function timeLeft(deadline: number, now = Date.now()): number {
  return Math.max(0, deadline - now);
}
