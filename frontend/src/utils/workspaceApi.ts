import type { Lang, LayoutMode } from "./constants";

const API_BASE = import.meta.env.VITE_API_URL || "http://localhost:5000";

export interface WorkspacePayload {
  title?: string;
  html: string;
  css: string;
  javascript: string;
  layout: LayoutMode;
}

export interface SavedWorkspace extends WorkspacePayload {
  _id: string;
  userId: string;
  updatedAt?: string;
}

function authHeaders(token: string) {
  return {
    "Content-Type": "application/json",
    Authorization: `Bearer ${token}`,
  };
}

export async function fetchWorkspace(token: string): Promise<SavedWorkspace | null> {
  const res = await fetch(`${API_BASE}/api/workspace`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error("Failed to load workspace");
  const data = await res.json();
  return data.workspace ?? null;
}

export async function saveWorkspace(
  token: string,
  payload: WorkspacePayload
): Promise<SavedWorkspace> {
  const res = await fetch(`${API_BASE}/api/workspace`, {
    method: "PUT",
    headers: authHeaders(token),
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error("Failed to save workspace");
  const data = await res.json();
  return data.workspace;
}