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
  const [notice, setNotice] = useState("");
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (!token) {
      setError("Link de convite inválido.");
      return;
    }

    supabaseBrowser()
      .rpc("get_team_invitation", { invite_token: token })
      .then(async ({ data, error }) => {
        if (error || !data) {
          setError("Este convite não existe ou já foi utilizado.");
          return;
        }
        setInvite(data);

        // Se a pessoa já confirmou o e-mail e voltou autenticada, conclui o convite.
        const { data: auth } = await supabaseBrowser().auth.getUser();
        if (auth.user?.email?.toLowerCase() === String(data.email).toLowerCase()) {
          const { error: acceptError } = await supabaseBrowser().rpc(
            "accept_team_invitation",
            { invite_token: token }
          );
          if (acceptError) setError(acceptError.message);
          else {
            setDone(true);
            setTimeout(() => router.replace("/"), 1000);
          }
        }
      });
  }, [token, router]);

  const accept = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!invite) return;
    setBusy(true);
    setError("");
    setNotice("");

    const sb = supabaseBrowser();
    const expectedEmail = String(invite.email).trim().toLowerCase();

    try {
      let { data: auth } = await sb.auth.getUser();

      if (auth.user && auth.user.email?.toLowerCase() !== expectedEmail) {
        await sb.auth.signOut();
        throw new Error("Você está conectada com outro e-mail. Entre com o e-mail que recebeu o convite.");
      }

      if (!auth.user) {
        // Primeiro tenta entrar: a conta pode já ter sido criada e confirmada.
        const { data: loginData, error: loginError } = await sb.auth.signInWithPassword({
          email: expectedEmail,
          password,
        });

        if (!loginError) {
          auth = { user: loginData.user };
        } else {
          // Se ainda não existe conta, cria. O redirect volta ao convite, não ao localhost.
          const { data: signupData, error: signupError } = await sb.auth.signUp({
            email: expectedEmail,
            password,
            options: {
              data: { full_name: invite.full_name },
              emailRedirectTo: `${window.location.origin}/join?token=${encodeURIComponent(token)}`,
            },
          });

          if (signupError) throw signupError;

          if (!signupData.session) {
            if (!signupData.user?.identities?.length) {
              throw new Error("Essa conta já existe. Use a senha que você criou no cadastro e entre para concluir o convite.");
            }
            setNotice("Conta criada! Confirme o e-mail enviado. Depois, abra novamente este mesmo link para concluir a entrada na equipe.");
            return;
          }
          auth = { user: signupData.user };
        }
      }

      if (!auth.user) throw new Error("Não foi possível autenticar sua conta.");

      const { error: acceptError } = await sb.rpc("accept_team_invitation", {
        invite_token: token,
      });
      if (acceptError) throw acceptError;

      setDone(true);
      setTimeout(() => router.replace("/"), 1000);
    } catch (err: any) {
      setError(err.message || "Não foi possível concluir o convite.");
    } finally {
      setBusy(false);
    }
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
              Você foi convidada para fazer parte de{" "}
              <b>{invite.organization_name}</b> como{" "}
              <b>{invite.function_tag}</b>.
            </p>
            <label>
              Nome
              <input value={invite.full_name} disabled />
            </label>
            <label>
              E-mail do convite
              <input value={invite.email} disabled />
            </label>
            <label>
              Senha da sua conta *
              <input
                type="password"
                minLength={8}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Digite a senha que você cadastrou"
                autoComplete="current-password"
              />
            </label>
            <button className="button" disabled={busy || done}>
              {busy ? "Concluindo..." : "Entrar e aceitar convite"}
            </button>
          </>
        ) : (
          <p>Validando seu convite...</p>
        )}

        {notice && <p className="status">{notice}</p>}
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
