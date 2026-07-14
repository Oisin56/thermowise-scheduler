import { missingSupabaseKeys } from "@/lib/env";
import { LoginForm } from "./LoginForm";
import { MissingKeysNotice } from "@/components/MissingKeysNotice";

export default function LoginPage() {
  const missing = missingSupabaseKeys();

  return (
    <div className="login-wrap">
      <div className="login-card">
        <div className="brand">
          <div className="dot" />
          <h1>
            Thermo<span>wise</span> · Scheduler
          </h1>
        </div>
        <p className="sub" style={{ textAlign: "center" }}>
          Turn a messy jobs inbox into a confirmed calendar.
        </p>

        {missing.length > 0 ? (
          <MissingKeysNotice
            missing={missing}
            intro="Before you can log in, the app needs its Supabase keys:"
          />
        ) : (
          <LoginForm />
        )}
      </div>
    </div>
  );
}
