import { useState } from "react";
import { API_BASE_URL, type AuthMode, type UserProfile } from "../utils/constants";

interface AuthScreenProps {
  onAuthenticated: (token: string, user: UserProfile) => void;
}

const FEATURES = [
  {
    title: "Real-Time Collaboration",
    desc: "Co-edit HTML, CSS, and JS simultaneously with live colored cursors and zero merge conflicts.",
    icon: (
      <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M9 7a4 4 0 1 0 0-8 4 4 0 0 0 0 8M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
    ),
  },
  {
    title: "Sandboxed Live Preview",
    desc: "Run code safely in an isolated iframe across flexible, resizable multi-pane layouts.",
    icon: (
      <>
        <rect x="3" y="4" width="18" height="16" rx="2" />
        <path d="M9 4v16M13 10l2 2-2 2" />
      </>
    ),
  },
  {
    title: "Flexible Sharing Permissions",
    desc: "Share public workspaces and toggle guests between live editing and view-only mode anytime.",
    icon: (
      <>
        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
        <path d="m9 12 2 2 4-4" />
      </>
    ),
  },
];

function SyncoraMark({ inverted = false }: { inverted?: boolean }) {
  const bg = inverted ? "#09090b" : "#fafafa";
  const fg = inverted ? "#fafafa" : "#09090b";
  return (
    <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true">
      <rect width="24" height="24" rx="5" fill={bg} />
      <path
        d="M8.5 7.5 3.5 12l5 4.5M15.5 7.5l5 4.5-5 4.5"
        stroke={fg}
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
      <path d="m13.5 4.5-5 8h5l-3 7 6-9h-5l2-6z" fill={fg} />
    </svg>
  );
}

function EyeIcon({ visible }: { visible: boolean }) {
  return visible ? (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
      <path d="M14.12 14.12a3 3 0 1 1-4.24-4.24M1 1l22 22" />
    </svg>
  ) : (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

export default function AuthScreen({ onAuthenticated }: AuthScreenProps) {
  const [mode, setMode] = useState<AuthMode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const isSignIn = mode === "signin";

  const switchMode = (targetMode: AuthMode) => {
    setMode(targetMode);
    setErrorMessage("");
    setSuccessMessage("");
    setPassword("");
    setConfirmPassword("");
    setShowPassword(false);
    setShowConfirm(false);
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage("");
    setSuccessMessage("");

    if (!isSignIn && password !== confirmPassword) {
      setErrorMessage("Passwords do not match");
      return;
    }

    setIsSubmitting(true);

    try {
      if (!isSignIn) {
        const response = await fetch(`${API_BASE_URL}/register`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email, password, confirmPassword }),
        });

        const data = await response.json();
        if (!response.ok) throw new Error(data.message || "Registration failed");

        setMode("signin");
        setPassword("");
        setConfirmPassword("");
        setShowPassword(false);
        setShowConfirm(false);
        setSuccessMessage("Account created. Sign in to open your workspace.");
      } else {
        const response = await fetch(`${API_BASE_URL}/login`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email, password }),
        });

        const data = await response.json();
        if (!response.ok) throw new Error(data.message || "Sign in failed");

        onAuthenticated(data.token, data.user);
      }
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : "Unable to connect to server");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="auth-layout">
      <aside className="auth-sidebar">
        <div className="auth-sidebar-inner">
          <div className="auth-brand">
            <SyncoraMark />
            <span className="auth-wordmark">Syncora</span>
            <span className="auth-brand-tag">Web IDE</span>
          </div>

          <div className="auth-hero">
            <h1 className="auth-headline">Code together. Right in your browser.</h1>
            <p className="auth-lead">
              A collaborative HTML, CSS, and JavaScript playground engineered for instant previews and multiplayer editing.
            </p>

            <div className="auth-features">
              {FEATURES.map(({ title, desc, icon }) => (
                <div key={title} className="auth-feature">
                  <div className="auth-feature-icon">
                    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                      {icon}
                    </svg>
                  </div>
                  <div>
                    <h3 className="auth-feature-title">{title}</h3>
                    <p className="auth-feature-desc">{desc}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <footer className="auth-sidebar-footer">
            <span>© 2026 Syncora</span>
            <span>Monaco · Yjs CRDT · WebSockets</span>
          </footer>
        </div>
      </aside>

      <main className="auth-main">
        <div className="auth-form-wrapper">
          <div className="auth-mobile-brand">
            <SyncoraMark inverted />
            <span className="auth-mobile-wordmark">Syncora</span>
          </div>

          <header className="auth-form-header">
            <h2 className="auth-form-title">
              {isSignIn ? "Sign in to Syncora" : "Create your account"}
            </h2>
            <p className="auth-form-subtitle">
              {isSignIn
                ? "Enter your email and password to open your projects."
                : "Set up your developer workspace in seconds."}
            </p>
          </header>

          {errorMessage && (
            <div className="auth-alert error" role="alert">
              {errorMessage}
            </div>
          )}
          {successMessage && (
            <div className="auth-alert success" role="status">
              {successMessage}
            </div>
          )}

          <form onSubmit={handleFormSubmit} className="auth-form">
            <div className="auth-field">
              <label htmlFor="email" className="auth-label">Email</label>
              <input
                id="email"
                type="email"
                autoComplete="email"
                className="auth-input"
                placeholder="you@domain.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={isSubmitting}
                required
              />
            </div>

            <div className="auth-field">
              <label htmlFor="password" className="auth-label">Password</label>
              <div className="auth-input-wrap">
                <input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete={isSignIn ? "current-password" : "new-password"}
                  className="auth-input has-toggle"
                  placeholder={isSignIn ? "Enter your password" : "Create a strong password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={isSubmitting}
                  required
                />
                <button
                  type="button"
                  className="auth-eye-btn"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  tabIndex={-1}
                >
                  <EyeIcon visible={showPassword} />
                </button>
              </div>
            </div>

            {!isSignIn && (
              <div className="auth-field">
                <label htmlFor="confirmPassword" className="auth-label">Confirm Password</label>
                <div className="auth-input-wrap">
                  <input
                    id="confirmPassword"
                    type={showConfirm ? "text" : "password"}
                    autoComplete="new-password"
                    className="auth-input has-toggle"
                    placeholder="Re-enter your password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    disabled={isSubmitting}
                    required
                  />
                  <button
                    type="button"
                    className="auth-eye-btn"
                    onClick={() => setShowConfirm((v) => !v)}
                    aria-label={showConfirm ? "Hide confirm password" : "Show confirm password"}
                    tabIndex={-1}
                  >
                    <EyeIcon visible={showConfirm} />
                  </button>
                </div>
              </div>
            )}

            <button type="submit" className="auth-submit" disabled={isSubmitting}>
              {isSubmitting
                ? isSignIn
                  ? "Signing in..."
                  : "Creating account..."
                : isSignIn
                  ? "Sign In"
                  : "Create Account"}
            </button>
          </form>

          <div className="auth-form-footer">
            {isSignIn ? (
              <p>
                New to Syncora?{" "}
                <button type="button" onClick={() => switchMode("signup")}>
                  Create an account
                </button>
              </p>
            ) : (
              <p>
                Already have an account?{" "}
                <button type="button" onClick={() => switchMode("signin")}>
                  Sign in
                </button>
              </p>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}