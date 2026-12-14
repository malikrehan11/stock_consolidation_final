import { useRef, useState } from "react";
import { api } from "../services/api";
import { Link, useNavigate } from "react-router-dom";
import AuthLayout, {
  AuthErrorBanner,
  GlassInput,
  GlassPasswordInput,
  SpinnerIcon,
  TerminalIcon,
} from "../components/AuthLayout";

export default function Register() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setIsSubmitting(true);

    try {
      await api.register(email, password, fullName);
      navigate("/login");
    } catch (err: any) {
      setError(err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AuthLayout
      navButtonLabel="Register"
      onFocusForm={() => {
        nameInputRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
        nameInputRef.current?.focus();
      }}
      footer={
        <>
          Already have an account?{" "}
          <Link
            to="/login"
            className="font-semibold text-[#34D399] transition-colors hover:text-emerald-200 hover:underline"
          >
            Login
          </Link>
        </>
      }
    >
      <AuthErrorBanner message={error} />

      <form onSubmit={handleSubmit} className="space-y-3">
        <GlassInput
          inputRef={nameInputRef}
          id="register-fullname"
          type="text"
          placeholder="Full name"
          ariaLabel="Full name"
          value={fullName}
          onChange={setFullName}
          autoComplete="name"
          disabled={isSubmitting}
        />

        <GlassInput
          id="register-email"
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
          id="register-password"
          value={password}
          onChange={setPassword}
          placeholder="Password (min 8 chars)"
          autoComplete="new-password"
          disabled={isSubmitting}
          minLength={8}
        />

        <button
          type="submit"
          disabled={isSubmitting}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 py-2.5 text-sm font-bold text-slate-950 shadow-lg transition hover:from-emerald-400 hover:to-teal-400 focus:outline-none focus:ring-2 focus:ring-emerald-400/50 disabled:cursor-not-allowed disabled:opacity-70"
        >
          {isSubmitting ? (
            <>
              <SpinnerIcon className="h-4 w-4 text-slate-950" />
              <span>Creating account...</span>
            </>
          ) : (
            <>
              <TerminalIcon className="h-4 w-4 text-slate-950" />
              <span>Create Terminal Account</span>
            </>
          )}
        </button>
      </form>
    </AuthLayout>
  );
}
