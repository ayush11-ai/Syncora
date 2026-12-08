import type { LayoutMode } from "./constants";

const API_BASE = import.meta.env.VITE_API_URL || "http://localhost:5000";

export const AUTH_EXPIRED_EVENT = "syncora:auth-expired";

export type PublicAccess = "edit" | "view";

export interface ProjectSummary {
  _id: string;
  title: string;
  layout: LayoutMode;
  isPublic: boolean;
  publicAccess?: PublicAccess;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectDetail extends ProjectSummary {
  userId: string;
  html: string;
  css: string;
  javascript: string;
}

export interface CreateProjectPayload {
  title?: string;
  html?: string;
  css?: string;
  javascript?: string;
  layout?: LayoutMode;
  isPublic?: boolean;
  publicAccess?: PublicAccess;
}

export type UpdateProjectPayload = CreateProjectPayload;

async function apiFetch<T>(
  path: string,
  token: string,
  init: RequestInit = {},
  fallbackError = "Request failed"
): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      Authorization: `Bearer ${token}`,
    },
  });

  if (res.status === 401) {
    window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT));
    throw new Error("Session expired. Please sign in again.");
  }

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || fallbackError);
  }

  return res.json();
}

export async function listProjects(token: string): Promise<ProjectSummary[]> {
  const data = await apiFetch<{ workspaces?: ProjectSummary[] }>(
    "/api/workspace",
    token,
    {},
    "Failed to load projects"
  );
  return data.workspaces ?? [];
}

export async function createProject(
  token: string,
  payload: CreateProjectPayload
): Promise<ProjectDetail> {
  const data = await apiFetch<{ workspace: ProjectDetail }>(
    "/api/workspace",
    token,
    { method: "POST", body: JSON.stringify(payload) },
    "Failed to create project"
  );
  return data.workspace;
}

export function getProject(
  token: string,
  id: string
): Promise<{ workspace: ProjectDetail; isOwner: boolean }> {
  return apiFetch(`/api/workspace/${id}`, token, {}, "Failed to load project");
}

export async function updateProject(
  token: string,
  id: string,
  payload: UpdateProjectPayload
): Promise<ProjectDetail> {
  const data = await apiFetch<{ workspace: ProjectDetail }>(
    `/api/workspace/${id}`,
    token,
    { method: "PUT", body: JSON.stringify(payload) },
    "Failed to update project"
  );
  return data.workspace;
}

export async function deleteProject(token: string, id: string): Promise<void> {
  await apiFetch(
    `/api/workspace/${id}`,
    token,
    { method: "DELETE" },
    "Failed to delete project"
  );
}