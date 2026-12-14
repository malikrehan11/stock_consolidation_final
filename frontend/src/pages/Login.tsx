import { useRef, useState } from "react";
import { api } from "../services/api";
import { useAuth } from "../contexts/AuthContext";
import { Link, useNavigate } from "react-router-dom";
import AuthLayout, {
  AuthErrorBanner,
  GlassInput,
  GlassPasswordInput,
  SpinnerIcon,
  TerminalIcon,
} from "../components/AuthLayout";

export default function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const emailInputRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();
  const { login } = useAuth(); // Get login from AuthContext

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setIsSubmitting(true);

    try {
      // 1. Call the FastAPI backend
      const data = await api.login(email, password);

      // 2. Save the token and fetch user data
      await login(data.access_token);

      // 3. Redirect to dashboard
      navigate("/dashboard");
    } catch (err: any) {
      setError(err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AuthLayout
      navButtonLabel="Login"
      onFocusForm={() => {
        emailInputRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
        emailInputRef.current?.focus();
      }}
      footer={
        <>
          New here?{" "}
          <Link
            to="/register"
            className="font-semibold text-[#34D399] transition-colors hover:text-emerald-200 hover:underline"
          >
            Create account
          </Link>
        </>
      }
    >
      <AuthErrorBanner message={error} />

      <form onSubmit={handleSubmit} className="space-y-3">
        <GlassInput
          inputRef={emailInputRef}
          id="login-email"
          type="email"
          placeholder="Email address"
          ariaLabel="Email address"
          value={email}
          onChange={setEmail}
          autoComplete="email"
          disabled={isSubmitting}
          required
        />

        <GlassPasswordInput
          id="login-password"
          value={password}
          onChange={setPassword}
          placeholder="Password"
          autoComplete="current-password"
          disabled={isSubmitting}
        />

        <button
          type="submit"
          disabled={isSubmitting}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 py-2.5 text-sm font-bold text-slate-950 shadow-lg transition hover:from-emerald-400 hover:to-teal-400 focus:outline-none focus:ring-2 focus:ring-emerald-400/50 disabled:cursor-not-allowed disabled:opacity-70"
        >
          {isSubmitting ? (
            <>
              <SpinnerIcon className="h-4 w-4 text-slate-950" />
              <span>Logging in...</span>
            </>
          ) : (
            <>
              <TerminalIcon className="h-4 w-4 text-slate-950" />
              <span>Login to Terminal</span>
            </>
          )}
        </button>
      </form>
    </AuthLayout>
  );
}
