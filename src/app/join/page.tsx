"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { supabaseBrowser } from "@/lib/supabase/client";
import { Users, CheckCircle2 } from "lucide-react";

function JoinContent() {
  const params = useSearchParams();
  const router = useRouter();
  const token = params.get("token") || "";

  const [invite, setInvite] = useState<any>(null);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (!token) return;

    supabaseBrowser()
      .rpc("get_team_invitation", { invite_token: token })
      .then(({ data, error }) => {
        if (error || !data) {
          setError("Este convite não existe ou já foi utilizado.");
        } else {
          setInvite(data);
        }
      });
  }, [token]);

  const accept = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");

    const sb = supabaseBrowser();
    let {
      data: { user },
    } = await sb.auth.getUser();

    if (!user) {
      const { data, error } = await sb.auth.signUp({
        email: invite.email,
        password,
        options: { data: { full_name: invite.full_name } },
      });

      if (error) {
        setError(error.message);
        setBusy(false);
        return;
      }

      user = data.user;

      if (!data.session) {
        setError(
          "Conta criada! Confirme o e-mail e depois acesse novamente este link para concluir a entrada na equipe."
        );
        setBusy(false);
        return;
      }
    }

    const { error } = await sb.rpc("accept_team_invitation", {
      invite_token: token,
    });

    if (error) {
      setError(error.message);
    } else {
      setDone(true);
      setTimeout(() => router.replace("/"), 1300);
    }

    setBusy(false);
  };

  return (
    <main className="join-wrap">
      <form className="join-card" onSubmit={accept}>
        <span className="team-avatar">
          <Users size={19} />
        </span>
        <h1>Seu convite para a equipe</h1>

        {invite ? (
          <>
            <p>
              Você foi convidado para fazer parte de{" "}
              <b>{invite.organization_name}</b> como{" "}
              <b>{invite.function_tag}</b>.
            </p>
            <label>
              Nome
              <input value={invite.full_name} disabled />
            </label>
            <label>
              E-mail
              <input value={invite.email} disabled />
            </label>
            <label>
              Crie sua senha *
              <input
                type="password"
                minLength={8}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Mínimo de 8 caracteres"
              />
            </label>
            <button className="button" disabled={busy || done}>
              {busy ? "Concluindo..." : "Criar acesso e entrar na equipe"}
            </button>
          </>
        ) : (
          <p>Validando seu convite...</p>
        )}

        {done && (
          <p className="status">
            <CheckCircle2 size={14} /> Acesso confirmado! Redirecionando...
          </p>
        )}
        {error && <p className="error">{error}</p>}
      </form>
    </main>
  );
}

export default function JoinPage() {
  return (
    <Suspense
      fallback={
        <main className="join-wrap">
          <div className="join-card">Carregando convite...</div>
        </main>
      }
    >
      <JoinContent />
    </Suspense>
  );
}
