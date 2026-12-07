import { useEffect, useMemo, useRef, useState } from "react";
import type { UserProfile } from "../utils/constants";
import { PROJECT_TEMPLATES, type TemplateId } from "../utils/templates";
import {
  createProject,
  deleteProject,
  listProjects,
  updateProject,
  type ProjectSummary,
} from "../utils/workspaceApi";

interface DashboardProps {
  token: string;
  user: UserProfile | null;
  onOpenProject: (projectId: string) => void;
  onSignOut: () => void;
}

type VisibilityFilter = "all" | "public" | "private";

const FILTERS: { id: VisibilityFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "public", label: "Public" },
  { id: "private", label: "Private" },
];

function formatUpdated(iso: string): string {
  const date = new Date(iso);
  const diffMs = Date.now() - date.getTime();
  if (Number.isNaN(diffMs) || diffMs < 0) return "Updated just now";
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 1) return "Updated just now";
  if (mins < 60) return `Updated ${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `Updated ${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `Updated ${days}d ago`;
  return `Updated ${date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  })}`;
}

export default function Dashboard({
  token,
  user,
  onOpenProject,
  onSignOut,
}: DashboardProps) {
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [toast, setToast] = useState(false);

  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<VisibilityFilter>("all");
  const [menuId, setMenuId] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [name, setName] = useState("");
  const [isPublic, setIsPublic] = useState(false);
  const [templateId, setTemplateId] = useState<TemplateId>("welcome");
  const [creating, setCreating] = useState(false);
  const nameInputRef = useRef<HTMLInputElement>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");

  const trimmedName = name.trim();
  const isNameValid = trimmedName.length > 0 && trimmedName.length <= 80;

  useEffect(() => {
    let active = true;
    setLoading(true);
    listProjects(token)
      .then((items) => {
        if (active) {
          setProjects(items);
          setError("");
        }
      })
      .catch((err: unknown) => {
        if (active) {
          setError(err instanceof Error ? err.message : "Could not load projects");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(false), 2600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (modalOpen) nameInputRef.current?.focus();
  }, [modalOpen]);

  useEffect(() => {
    if (!modalOpen && !menuId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (!creating) setModalOpen(false);
        setMenuId(null);
      }
    };
    const onPointerDown = (e: MouseEvent) => {
      if (menuId && !(e.target as HTMLElement).closest(".dash-card-menu")) {
        setMenuId(null);
      }
    };
    window.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onPointerDown);
    };
  }, [modalOpen, menuId, creating]);

  const counts = useMemo(() => {
    const pub = projects.filter((p) => p.isPublic).length;
    return { all: projects.length, public: pub, private: projects.length - pub };
  }, [projects]);

  const filteredProjects = useMemo(() => {
    const q = query.trim().toLowerCase();
    return projects.filter((p) => {
      if (filter === "public" && !p.isPublic) return false;
      if (filter === "private" && p.isPublic) return false;
      return !q || p.title.toLowerCase().includes(q);
    });
  }, [projects, query, filter]);

  const openModal = () => {
    setName("");
    setIsPublic(false);
    setTemplateId("welcome");
    setModalOpen(true);
  };

  const closeModal = () => {
    if (!creating) setModalOpen(false);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creating || !isNameValid) return;
    setCreating(true);
    setError("");
    const template =
      PROJECT_TEMPLATES.find((t) => t.id === templateId) ?? PROJECT_TEMPLATES[0];
    try {
      const created = await createProject(token, {
        title: trimmedName,
        html: template.html,
        css: template.css,
        javascript: template.javascript,
        layout: "stack-left",
        isPublic,
      });
      setProjects((prev) => [created, ...prev]);
      setModalOpen(false);
      setToast(true);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to create project");
    } finally {
      setCreating(false);
    }
  };

  const handleRenameSubmit = async (project: ProjectSummary) => {
    const trimmed = renameValue.trim();
    setEditingId(null);
    if (!trimmed || trimmed === project.title) return;
    try {
      const updated = await updateProject(token, project._id, { title: trimmed });
      setProjects((prev) =>
        prev.map((p) =>
          p._id === project._id
            ? { ...p, title: updated.title, updatedAt: updated.updatedAt }
            : p
        )
      );
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to rename project");
    }
  };

  const handleToggleVisibility = async (project: ProjectSummary) => {
    try {
      const updated = await updateProject(token, project._id, {
        isPublic: !project.isPublic,
      });
      setProjects((prev) =>
        prev.map((p) =>
          p._id === project._id
            ? { ...p, isPublic: updated.isPublic, updatedAt: updated.updatedAt }
            : p
        )
      );
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to update visibility");
    }
  };

  const handleDelete = async (project: ProjectSummary) => {
    setMenuId(null);
    if (!window.confirm(`Delete "${project.title}"? This action cannot be undone.`)) return;
    try {
      await deleteProject(token, project._id);
      setProjects((prev) => prev.filter((p) => p._id !== project._id));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to delete project");
    }
  };

  return (
    <div className="app dashboard-page">
      <nav className="topnav dash-nav">
        <div className="dash-nav-left">
          <div className="brand-group dash-brand">
            <svg className="nav-logo" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
              <rect width="24" height="24" rx="5" fill="#fafafa" />
              <path
                d="M8.5 7.5 3.5 12l5 4.5M15.5 7.5l5 4.5-5 4.5"
                stroke="#09090b"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="none"
              />
              <path d="m13.5 4.5-5 8h5l-3 7 6-9h-5l2-6z" fill="#09090b" />
            </svg>
            <span className="brand">Syncora</span>
          </div>
          {user && (
            <>
              <span className="dash-nav-sep" aria-hidden="true">/</span>
              <span className="dash-user-email" title={user.email}>
                {user.email}
              </span>
            </>
          )}
        </div>

        <button type="button" className="tool-btn signout" onClick={onSignOut}>
          Sign out
        </button>
      </nav>

      <main className="dash-container">
        <header className="dash-header">
          <div>
            <h1 className="dash-title">Projects</h1>
            <p className="dash-subtitle">
              Manage, search, and launch your collaborative HTML, CSS, and JavaScript workspaces.
            </p>
          </div>

          <div className="dash-header-actions">
            {toast && (
              <div className="create-toast" role="status">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M20 6 9 17l-5-5" />
                </svg>
                <span>Project created</span>
              </div>
            )}
            <button type="button" className="dash-primary-btn" onClick={openModal}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
                <path d="M12 5v14M5 12h14" />
              </svg>
              New Project
            </button>
          </div>
        </header>

        {!loading && projects.length > 0 && (
          <div className="dash-toolbar">
            <div className="dash-search-wrap">
              <svg className="dash-search-icon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="11" cy="11" r="7" />
                <path d="m20 20-3.5-3.5" />
              </svg>
              <input
                type="text"
                className="dash-search-input"
                placeholder="Search projects..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label="Search projects"
              />
              {query && (
                <button
                  type="button"
                  className="dash-search-clear"
                  onClick={() => setQuery("")}
                  aria-label="Clear search"
                >
                  ✕
                </button>
              )}
            </div>

            <div className="dash-filters" role="tablist" aria-label="Filter projects by visibility">
              {FILTERS.map(({ id, label }) => (
                <button
                  key={id}
                  type="button"