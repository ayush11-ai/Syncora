import { useEffect, useMemo, useRef, useState } from "react";
import { useSlowLoad } from "../hooks/useSlowLoad";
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
  const slowLoad = useSlowLoad(loading);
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

  const [deleteTarget, setDeleteTarget] = useState<ProjectSummary | null>(null);
  const [deleting, setDeleting] = useState(false);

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
    if (!modalOpen && !menuId && !deleteTarget) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (!creating) setModalOpen(false);
        if (!deleting) setDeleteTarget(null);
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
  }, [modalOpen, menuId, deleteTarget, creating, deleting]);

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

  const confirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    setError("");
    try {
      await deleteProject(token, deleteTarget._id);
      setProjects((prev) => prev.filter((p) => p._id !== deleteTarget._id));
      setDeleteTarget(null);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to delete project");
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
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
                  role="tab"
                  aria-selected={filter === id}
                  className={`dash-filter-btn ${filter === id ? "active" : ""}`}
                  onClick={() => setFilter(id)}
                >
                  <span>{label}</span>
                  <span className="dash-filter-count">{counts[id]}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {error && (
          <div className="dash-error" role="alert">
            <span>{error}</span>
            <button type="button" className="dash-error-dismiss" onClick={() => setError("")} aria-label="Dismiss error">
              ✕
            </button>
          </div>
        )}

        {loading ? (
          <>
            {slowLoad && (
              <div className="dash-cold-start" role="status">
                <span className="btn-spinner is-muted" aria-hidden="true" />
                <span>Waking up server — initial startup typically takes 20–40 seconds...</span>
              </div>
            )}
            <div className="dash-grid" aria-busy="true" aria-label="Loading projects">
              {[0, 1, 2].map((n) => (
                <div key={n} className="project-card dash-skeleton">
                  <div className="skel-line skel-title" />
                  <div className="skel-line skel-meta" />
                  <div className="skel-line skel-footer" />
                </div>
              ))}
            </div>
          </>
        ) : projects.length === 0 ? (
          <section className="dash-empty-state">
            <div className="dash-empty-icon" aria-hidden="true">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z" />
                <path d="M12 11v4M10 13h4" />
              </svg>
            </div>
            <h2 className="dash-empty-title">No projects yet</h2>
            <p className="dash-empty-desc">
              Create your first collaborative playground to start writing and previewing code.
            </p>
            <button type="button" className="dash-primary-btn" onClick={openModal}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
                <path d="M12 5v14M5 12h14" />
              </svg>
              Create Project
            </button>
          </section>
        ) : filteredProjects.length === 0 ? (
          <section className="dash-empty-state compact">
            <h2 className="dash-empty-title">No matching projects</h2>
            <p className="dash-empty-desc">
              No workspaces matched your current search or visibility filter.
            </p>
            <button
              type="button"
              className="tool-btn"
              onClick={() => {
                setQuery("");
                setFilter("all");
              }}
            >
              Clear filters
            </button>
          </section>
        ) : (
          <div className="dash-grid">
            {filteredProjects.map((p) => {
              const isMenuOpen = menuId === p._id;
              return (
                <article key={p._id} className="project-card">
                  <div className="project-card-top">
                    {editingId === p._id ? (
                      <input
                        autoFocus
                        className="dash-rename-input"
                        value={renameValue}
                        maxLength={80}
                        onChange={(e) => setRenameValue(e.target.value)}
                        onBlur={() => handleRenameSubmit(p)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") handleRenameSubmit(p);
                          if (e.key === "Escape") setEditingId(null);
                        }}
                      />
                    ) : (
                      <h2
                        className="project-card-title"
                        onClick={() => onOpenProject(p._id)}
                        title={p.title}
                      >
                        {p.title}
                      </h2>
                    )}

                    <div className="dash-card-controls">
                      <button
                        type="button"
                        className={`vis-badge ${p.isPublic ? "public" : "private"}`}
                        onClick={() => handleToggleVisibility(p)}
                        title={`Switch to ${p.isPublic ? "Private" : "Public"}`}
                      >
                        <span className="vis-dot" aria-hidden="true" />
                        {p.isPublic ? "Public" : "Private"}
                      </button>

                      <div className="dash-card-menu">
                        <button
                          type="button"
                          className={`dash-kebab-btn ${isMenuOpen ? "active" : ""}`}
                          aria-label={`Project options for ${p.title}`}
                          aria-haspopup="menu"
                          aria-expanded={isMenuOpen}
                          onClick={() => setMenuId(isMenuOpen ? null : p._id)}
                        >
                          <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                            <circle cx="5" cy="12" r="1.75" />
                            <circle cx="12" cy="12" r="1.75" />
                            <circle cx="19" cy="12" r="1.75" />
                          </svg>
                        </button>

                        {isMenuOpen && (
                          <div className="dash-dropdown" role="menu">
                            <button
                              type="button"
                              role="menuitem"
                              className="dash-dropdown-item"
                              onClick={() => {
                                setMenuId(null);
                                setEditingId(p._id);
                                setRenameValue(p.title);
                              }}
                            >
                              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                                <path d="M12 20h9M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z" />
                              </svg>
                              Rename
                            </button>
                            <button
                              type="button"
                              role="menuitem"
                              className="dash-dropdown-item danger"
                              onClick={() => {
                                setMenuId(null);
                                setDeleteTarget(p);
                              }}
                            >
                              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                                <path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6" />
                              </svg>
                              Delete
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="project-card-meta">{formatUpdated(p.updatedAt)}</div>

                  <div className="project-card-footer">
                    <div className="dash-stack-tags" aria-label="Workspace languages">
                      <span>HTML</span>
                      <span>CSS</span>
                      <span>JS</span>
                    </div>

                    <button
                      type="button"
                      className="dash-open-btn"
                      onClick={() => onOpenProject(p._id)}
                    >
                      Open
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M5 12h14M13 6l6 6-6 6" />
                      </svg>
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>

      {modalOpen && (
        <div
          className="modal-backdrop-custom"
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-project-title"
          onClick={closeModal}
        >
          <form
            className="create-modal-card"
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleCreate}
          >
            <div className="create-modal-head">
              <h2 id="create-project-title" className="create-modal-title">
                New Project
              </h2>
              <button
                type="button"
                className="mini-btn"
                onClick={closeModal}
                disabled={creating}
                aria-label="Close"
              >
                ✕
              </button>
            </div>

            <div className="create-field-group">
              <label className="create-field-label" htmlFor="project-name-input">
                Project Name
              </label>
              <input
                ref={nameInputRef}
                id="project-name-input"
                autoFocus
                type="text"
                className="dash-input"
                placeholder="e.g. Interactive Navbar"
                value={name}
                onChange={(e) => setName(e.target.value)}
                disabled={creating}
                maxLength={80}
                autoComplete="off"
              />
            </div>

            <div className="create-field-group">
              <span className="create-field-label">Template</span>
              <div className="template-grid" role="radiogroup" aria-label="Starter template">
                {PROJECT_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    role="radio"
                    aria-checked={templateId === tpl.id}
                    className={`template-card ${templateId === tpl.id ? "active" : ""}`}
                    onClick={() => setTemplateId(tpl.id)}
                    disabled={creating}
                  >
                    <span className="template-name">{tpl.name}</span>
                    <span className="template-desc">{tpl.description}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="visibility-section">
              <div className="visibility-row">
                <span className="create-field-label">Visibility</span>
                <div className="seg-toggle" role="group" aria-label="Visibility">
                  <button
                    type="button"
                    aria-pressed={!isPublic}
                    className={`seg-btn ${!isPublic ? "active" : ""}`}
                    onClick={() => setIsPublic(false)}
                    disabled={creating}
                  >
                    Private
                  </button>
                  <button
                    type="button"
                    aria-pressed={isPublic}
                    className={`seg-btn ${isPublic ? "active" : ""}`}
                    onClick={() => setIsPublic(true)}
                    disabled={creating}
                  >
                    Public
                  </button>
                </div>
              </div>
              <p className="create-field-hint">
                {isPublic
                  ? "Anyone with the project link can access this project."
                  : "Only you can access this project."}
              </p>
            </div>

            <div className="create-modal-actions">
              <button
                type="button"
                className="tool-btn modal-cancel-btn"
                onClick={closeModal}
                disabled={creating}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="dash-primary-btn"
                disabled={creating || !isNameValid}
              >
                {creating && <span className="btn-spinner" aria-hidden="true" />}
                {creating ? "Creating..." : "Create Project"}
              </button>
            </div>
          </form>
        </div>
      )}

      {deleteTarget && (
        <div
          className="modal-backdrop-custom"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-project-title"
          onClick={() => !deleting && setDeleteTarget(null)}
        >
          <div
            className="create-modal-card confirm-modal-card"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="create-modal-head">
              <h2 id="delete-project-title" className="create-modal-title">
                Delete project
              </h2>
              <button
                type="button"
                className="mini-btn"
                onClick={() => setDeleteTarget(null)}
                disabled={deleting}
                aria-label="Close"
              >
                ✕
              </button>
            </div>

            <p className="confirm-modal-desc">
              Are you sure you want to delete <strong>{deleteTarget.title}</strong>? This action cannot be undone.
            </p>

            <div className="create-modal-actions">
              <button
                type="button"
                className="tool-btn modal-cancel-btn"
                onClick={() => setDeleteTarget(null)}
                disabled={deleting}
              >
                Cancel
              </button>
              <button
                type="button"
                className="dash-danger-btn"
                onClick={confirmDelete}
                disabled={deleting}
              >
                {deleting && <span className="btn-spinner is-light" aria-hidden="true" />}
                {deleting ? "Deleting..." : "Delete"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}