"use client";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Instagram, Link2, Unlink, ShieldCheck, RefreshCw } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { useWorkspace } from "@/components/workspace-provider";

export default function ClientSocialPage() {
  const { id } = useParams<{id:string}>();
  const { organization } = useWorkspace();
  const [client, setClient] = useState<any>(null);
  const [accounts, setAccounts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  async function load() {
    if (!organization || !id) return;
    setLoading(true);
    const sb = supabaseBrowser();
    const [c, a] = await Promise.all([
      sb.from("clients").select("id,name,instagram_handle").eq("id", id).eq("organization_id", organization.id).single(),
      sb.from("social_accounts").select("id,platform,account_name,platform_account_id,status,token_expires_at,scopes,metadata,created_at").eq("client_id", id).eq("organization_id", organization.id).eq("platform", "instagram").order("created_at", {ascending:false})
    ]);
    if (c.error) setError(c.error.message); else setClient(c.data);
    if (a.error) setError(a.error.message); else setAccounts(a.data || []);
    setLoading(false);
  }
  useEffect(() => { load(); }, [organization?.id, id]);
  useEffect(() => {
    const query = new URLSearchParams(window.location.search);
    if (query.get("connected") === "1") setNotice("Instagram conectado com sucesso.");
    if (query.get("error")) setError("Não foi possível concluir a conexão. Confira as configurações da Meta e tente novamente (" + query.get("error") + ").");
  }, []);
  async function disconnect(accountId:string) {
    if (!confirm("Desconectar esta conta do Instagram? A publicação automática ficará indisponível.")) return;
    setBusy(accountId); setError("");
    const response = await fetch("/api/instagram/disconnect", {method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({accountId})});
    const data = await response.json();
    if (!response.ok) setError(data.error || "Falha ao desconectar."); else { setNotice("Conta desconectada."); await load(); }
    setBusy("");
  }
  if (loading) return <section className="module-panel">Carregando contas sociais...</section>;
  return <div className="team-page">
    <div className="client-breadcrumb"><Link href={"/clients/"+id}>Clientes</Link><span>›</span><strong>Redes sociais</strong></div>
    <div className="module-top"><div><div className="eyebrow">Cliente / Integrações</div><h1>Redes sociais</h1><p>Conecte os canais autorizados pelo cliente para publicar e acompanhar conteúdos.</p></div></div>
    {notice && <p className="status">{notice}</p>}{error && <p className="error">{error}</p>}
    <section className="module-panel" style={{marginTop:16}}>
      <h3><Instagram size={18}/> Instagram · {client?.name}</h3>
      <p className="muted">A conexão usa o Login Unificado da Meta. Durante a autorização, selecione o portfólio empresarial que administra a conta e compartilhe somente o ativo <strong>Conta do Instagram</strong>. Não selecione Página do Facebook nem conta de anúncios. A Meta pode solicitar um perfil Meta que tenha acesso a esse portfólio para concluir a autorização.</p>
      <a className="button" href={"/api/instagram/connect?client_id="+encodeURIComponent(id)}><Link2 size={15}/> Conectar somente o Instagram</a>
      <p className="muted" style={{marginTop:12}}>A conta precisa ser profissional (Empresa ou Criador). A Tri Digital não solicita nem armazena a senha do Instagram. Para que apareça na autorização, a conta profissional precisa estar disponível no portfólio empresarial que administra o ativo.</p>
    </section>
    <section className="module-panel" style={{marginTop:16}}>
      <h3><ShieldCheck size={18}/> Contas conectadas</h3>
      {accounts.length === 0 ? <div className="empty">Nenhuma conta conectada ainda.</div> : accounts.map(account => <div className="invite-link-row" key={account.id}>
        <div><b>{account.account_name || "Instagram"}</b><small>{account.status === "connected" ? "Conectada" : "Desconectada"} · ID {account.platform_account_id}</small><small>Token válido até {account.token_expires_at ? new Date(account.token_expires_at).toLocaleDateString("pt-BR") : "Sem expiração informada"}</small></div>
        <button className="secondary" disabled={busy===account.id || account.status!=="connected"} onClick={()=>disconnect(account.id)}><Unlink size={14}/> {busy===account.id?"Aguarde...":"Desconectar"}</button>
      </div>)}
    </section>
    <section className="module-panel" style={{marginTop:16}}>
      <h3><RefreshCw size={18}/> Próxima etapa</h3>
      <p className="muted">Depois de concluir a análise do app e obter acesso avançado às permissões da Meta, habilitaremos a fila de publicações e o agendamento automático. Até lá, nenhum conteúdo será publicado automaticamente.</p>
    </section>
  </div>;
}
