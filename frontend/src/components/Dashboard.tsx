import { useEffect, useState } from "react";
import type { UserProfile } from "../utils/constants";
import {
  DEFAULT_CSS,
  DEFAULT_HTML,
  DEFAULT_JS,
} from "../utils/constants";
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

  const [modalOpen, setModalOpen] = useState(false);
  const [name, setName] = useState("");
  const [isPublic, setIsPublic] = useState(false);
  const [creating, setCreating] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");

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
      .catch((err) => {
        if (active) setError(err.message || "Could not load projects");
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
    const timer = window.setTimeout(() => setToast(false), 2500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (!modalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setModalOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [modalOpen]);

  const openModal = () => {
    setName("");
    setIsPublic(false);
    setModalOpen(true);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creating) return;
    setCreating(true);
    setError("");
    try {
      const created = await createProject(token, {
        title: name.trim() || "Untitled Project",
        html: DEFAULT_HTML,
        css: DEFAULT_CSS,
        javascript: DEFAULT_JS,
        layout: "stack-left",
        isPublic,
      });
      setProjects((prev) => [created, ...prev]);
      setModalOpen(false);
      setToast(true);
    } catch (err: any) {
      setError(err.message || "Failed to create project");
    } finally {
      setCreating(false);
    }
  };

  const handleRenameSubmit = async (id: string) => {
    const trimmed = renameValue.trim();
    setEditingId(null);
    if (!trimmed) return;
    try {
      const updated = await updateProject(token, id, { title: trimmed });
      setProjects((prev) =>
        prev.map((p) =>
          p._id === id
            ? { ...p, title: updated.title, updatedAt: updated.updatedAt }
            : p
        )
      );
    } catch (err: any) {
      setError(err.message || "Failed to rename project");
    }
  };

  const handleToggleVisibility = async (project: ProjectSummary) => {
    try {
      const updated = await updateProject(token, project._id, {
        isPublic: !project.isPublic,
      });
      setProjects((prev) =>
        prev.map((p) =>
          p._id === project._id ? { ...p, isPublic: updated.isPublic } : p
        )
      );
    } catch (err: any) {
      setError(err.message || "Failed to update visibility");
    }
  };

  const handleDelete = async (project: ProjectSummary) => {
    if (!window.confirm(`Delete "${project.title}"?`)) return;
    try {
      await deleteProject(token, project._id);
      setProjects((prev) => prev.filter((p) => p._id !== project._id));
    } catch (err: any) {
      setError(err.message || "Failed to delete project");
    }
  };

  return (
    <div className="app dashboard-page">
      <nav className="topnav">
        <div className="d-flex align-items-center gap-4">
          <div className="brand-group d-flex align-items-center gap-2">
            <svg className="nav-logo" viewBox="0 0 24 24" width="22" height="22">
              <rect width="24" height="24" rx="4" fill="#fafafa" />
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
          {user && <span className="user-chip">{user.email}</span>}
        </div>

        <button className="tool-btn signout" onClick={onSignOut}>
          Sign out
        </button>
      </nav>

      <div className="dash-container">
        <div className="dash-header">
          <div>
            <h1 className="dash-title">Projects</h1>
            <p className="dash-subtitle">
              Create, organize, and launch your frontend playgrounds.
            </p>
          </div>

          <div className="d-flex align-items-center gap-3">
            {toast && (
              <div className="create-toast">
                <span className="toast-tick">✓</span>
                <span>New project is created</span>
              </div>
            )}
            <button type="button" className="run-btn" onClick={openModal}>
              + New Project
            </button>
          </div>
        </div>

        {error && <div className="dash-error">{error}</div>}

        {loading ? (
          <div className="dash-empty">Loading your projects...</div>
        ) : projects.length === 0 ? (
          <div className="dash-empty">
            No projects yet. Click <strong>+ New Project</strong> to create one.
          </div>
        ) : (
          <div className="dash-grid">
            {projects.map((p) => (
              <div key={p._id} className="project-card">
                <div className="project-card-top">
                  {editingId === p._id ? (
                    <input
                      autoFocus
                      className="dash-rename-input"
                      value={renameValue}
                      onChange={(e) => setRenameValue(e.target.value)}
                      onBlur={() => handleRenameSubmit(p._id)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") handleRenameSubmit(p._id);
                        if (e.key === "Escape") setEditingId(null);
                      }}
                    />
                  ) : (
                    <h2
                      className="project-card-title"
                      onClick={() => onOpenProject(p._id)}
                      title="Open project"
                    >
                      {p.title}
                    </h2>
                  )}

                  <button
                    type="button"
                    className={`vis-badge ${p.isPublic ? "public" : "private"}`}
                    onClick={() => handleToggleVisibility(p)}
                  >
                    {p.isPublic ? "Public" : "Private"}
                  </button>
                </div>

                <div className="project-card-meta">
                  Updated {new Date(p.updatedAt).toLocaleDateString()}
                </div>

                <div className="project-card-actions">
                  <button
                    className="run-btn"
                    onClick={() => onOpenProject(p._id)}
                  >
                    Open
                  </button>
                  <button
                    className="tool-btn"
                    onClick={() => {
                      setEditingId(p._id);
                      setRenameValue(p.title);
                    }}
                  >
                    Rename
                  </button>
                  <button
                    className="tool-btn signout"
                    onClick={() => handleDelete(p)}
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {modalOpen && (
        <div className="modal-backdrop-custom" onClick={() => setModalOpen(false)}>
          <form
            className="create-modal-card"
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleCreate}
          >
            <div className="create-modal-head">
              <h2 className="create-modal-title">New Project</h2>
              <button
                type="button"
                className="mini-btn"
                onClick={() => setModalOpen(false)}
                aria-label="Close"
              >
                ✕
              </button>
            </div>

            <label className="create-field-label" htmlFor="project-name-input">
              Project Name
            </label>
            <input
              id="project-name-input"
              autoFocus
              type="text"
              className="dash-input w-100"
              placeholder="e.g. Side Navbar"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={80}
            />

            <div className="visibility-row">
              <span className="create-field-label m-0">Visibility</span>
              <div className="seg-toggle" role="group" aria-label="Visibility">
                <button
                  type="button"
                  className={`seg-btn ${!isPublic ? "active" : ""}`}
                  onClick={() => setIsPublic(false)}
                >
                  Private
                </button>
                <button
                  type="button"
                  className={`seg-btn ${isPublic ? "active" : ""}`}
                  onClick={() => setIsPublic(true)}
                >
                  Public
                </button>
              </div>
            </div>

            <div className="create-modal-actions">
              <button
                type="button"
                className="tool-btn"
                onClick={() => setModalOpen(false)}
              >
                Cancel
              </button>
              <button type="submit" className="run-btn" disabled={creating}>
                {creating ? "Creating..." : "Create"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}