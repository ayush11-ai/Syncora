import type { Lang, LayoutMode } from "./constants";

const API_BASE = import.meta.env.VITE_API_URL || "http://localhost:5000";

export interface ProjectSummary {
  _id: string;
  title: string;
  layout: LayoutMode;
  isPublic: boolean;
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
}

export interface UpdateProjectPayload {
  title?: string;
  html?: string;
  css?: string;
  javascript?: string;
  layout?: LayoutMode;
  isPublic?: boolean;
}

function authHeaders(token: string) {
  return {
    "Content-Type": "application/json",
    Authorization: `Bearer ${token}`,
  };
}

export async function listProjects(token: string): Promise<ProjectSummary[]> {
  const res = await fetch(`${API_BASE}/api/workspace`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error("Failed to load projects");
  const data = await res.json();
  return data.workspaces ?? [];
}

export async function createProject(
  token: string,
  payload: CreateProjectPayload
): Promise<ProjectDetail> {
  const res = await fetch(`${API_BASE}/api/workspace`, {
    method: "POST",
    headers: authHeaders(token),
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error("Failed to create project");
  const data = await res.json();
  return data.workspace;
}

export async function getProject(
  token: string,
  id: string
): Promise<{ workspace: ProjectDetail; isOwner: boolean }> {
  const res = await fetch(`${API_BASE}/api/workspace/${id}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || "Failed to load project");
  }
  return res.json();
}

export async function updateProject(
  token: string,
  id: string,
  payload: UpdateProjectPayload
): Promise<ProjectDetail> {
  const res = await fetch(`${API_BASE}/api/workspace/${id}`, {
    method: "PUT",
    headers: authHeaders(token),
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error("Failed to update project");
  const data = await res.json();
  return data.workspace;
}

export async function deleteProject(token: string, id: string): Promise<void> {
  const res = await fetch(`${API_BASE}/api/workspace/${id}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error("Failed to delete project");
}