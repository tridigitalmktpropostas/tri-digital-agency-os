import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { decryptInstagramToken } from "@/lib/instagram/security";

export const runtime = "nodejs";
export const maxDuration = 60;

const API_VERSION = process.env.META_GRAPH_API_VERSION || "v27.0";
const GRAPH = "https://graph.facebook.com/" + API_VERSION;
const BATCH_LIMIT = 10;

type DueContent = {
  id: string;
  organization_id: string;
  client_id: string;
  title: string;
  format: string;
  status: string;
  caption: string | null;
  hashtags: string[] | null;
  scheduled_at: string;
  cover_url: string | null;
  metadata: Record<string, unknown> | null;
};

function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status });
}

async function graphPost(path: string, params: URLSearchParams) {
  const response = await fetch(GRAPH + path, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: params.toString(),
    cache: "no-store",
  });
  const data = await response.json();
  if (!response.ok || data.error) {
    throw new Error(data.error?.error_user_msg || data.error?.message || "A API do Instagram recusou a publicação.");
  }
  return data;
}

async function graphGet(path: string, token: string) {
  const url = new URL(GRAPH + path);
  url.searchParams.set("access_token", token);
  const response = await fetch(url, { cache: "no-store" });
  const data = await response.json();
  if (!response.ok || data.error) {
    throw new Error(data.error?.message || "Não foi possível consultar o processamento da mídia no Instagram.");
  }
  return data;
}

async function waitForContainer(containerId: string, token: string) {
  // A Meta pode demorar alguns segundos para preparar imagens e vídeos.
  // Só publicar quando o container confirmar FINISHED.
  for (let attempt = 0; attempt < 18; attempt += 1) {
    const status = await graphGet("/" + containerId + "?fields=status_code,status", token);
    if (status.status_code === "FINISHED") return;
    if (status.status_code === "ERROR" || status.status_code === "EXPIRED") {
      throw new Error(status.status || "O Instagram não conseguiu processar a mídia.");
    }
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
  throw new Error("O Instagram ainda está processando a mídia após 36 segundos. A publicação será tentada novamente automaticamente.");
}

async function publishContent(content: DueContent, accountId: string, token: string) {
  const metadata = content.metadata || {};
  const mediaUrl = content.cover_url || (typeof metadata.media_url === "string" ? metadata.media_url : "");
  if (!mediaUrl || !mediaUrl.startsWith("https://")) {
    throw new Error("Adicione uma imagem ou vídeo público ao conteúdo antes de programar a publicação.");
  }

  const mediaResponse = await fetch(mediaUrl, { method: "HEAD", cache: "no-store" });
  if (!mediaResponse.ok) throw new Error("A mídia não está acessível publicamente. Envie o arquivo novamente pelo calendário.");
  const mime = (mediaResponse.headers.get("content-type") || "").split(";")[0].toLowerCase();
  const isImage = mime === "image/jpeg";
  const isVideo = mime.startsWith("video/");
  if (!isImage && !isVideo) {
    throw new Error("Para publicação automática, envie uma imagem JPEG ou um vídeo MP4 acessível publicamente.");
  }

  const caption = [content.caption || "", ...(content.hashtags || [])]
    .map((value) => String(value).trim())
    .filter(Boolean)
    .join(" ")
    .slice(0, 2200);

  const params = new URLSearchParams({ access_token: token });
  if (content.format === "carousel") {
    throw new Error("Carrosséis precisam de duas ou mais mídias. A publicação automática desse formato será habilitada quando o conteúdo aceitar vários arquivos.");
  }

  if (content.format === "reel") {
    if (!isVideo) throw new Error("Este Reel precisa ter um arquivo de vídeo MP4.");
    params.set("media_type", "REELS");
    params.set("video_url", mediaUrl);
    params.set("share_to_feed", "true");
    if (caption) params.set("caption", caption);
  } else if (content.format === "story") {
    params.set("media_type", "STORIES");
    if (isImage) params.set("image_url", mediaUrl);
    else params.set("video_url", mediaUrl);
  } else {
    if (!isImage) throw new Error("Publicações de feed precisam de uma imagem JPEG. Para vídeos, escolha o formato Reel.");
    params.set("image_url", mediaUrl);
    if (caption) params.set("caption", caption);
  }

  const container = await graphPost("/" + accountId + "/media", params);
  if (!container.id) throw new Error("O Instagram não retornou o identificador da mídia.");
  await waitForContainer(String(container.id), token);

  const published = await graphPost(
    "/" + accountId + "/media_publish",
    new URLSearchParams({ creation_id: String(container.id), access_token: token }),
  );
  if (!published.id) throw new Error("O Instagram não confirmou o identificador da publicação.");

  let permalink: string | null = null;
  try {
    const details = await graphGet("/" + published.id + "?fields=permalink", token);
    permalink = typeof details.permalink === "string" ? details.permalink : null;
  } catch {
    // The successful media_publish response is the source of truth; permalink is optional.
  }
  return { id: String(published.id), permalink };
}

export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return json({ error: "CRON_SECRET não está configurado no ambiente de produção." }, 503);
  if (request.headers.get("authorization") !== "Bearer " + secret) {
    return json({ error: "Não autorizado." }, 401);
  }

  const admin = supabaseAdmin();
  const now = new Date().toISOString();
  const { data: due, error: dueError } = await admin
    .from("content_items")
    .select("id,organization_id,client_id,title,format,status,caption,hashtags,scheduled_at,cover_url,metadata")
    .eq("social_network", "instagram")
    .eq("status", "scheduled")
    .lte("scheduled_at", now)
    .order("scheduled_at", { ascending: true })
    .limit(BATCH_LIMIT);

  if (dueError) return json({ error: "Não foi possível consultar a fila de conteúdos.", detail: dueError.message }, 500);

  let publishedCount = 0;
  let failedCount = 0;
  let skippedCount = 0;
  const results: Array<{ contentId: string; status: string; message?: string }> = [];

  for (const content of (due || []) as DueContent[]) {
    try {
      const { data: accounts, error: accountError } = await admin
        .from("social_accounts")
        .select("id,platform_account_id,status")
        .eq("organization_id", content.organization_id)
        .eq("client_id", content.client_id)
        .eq("platform", "instagram")
        .eq("status", "connected")
        .limit(2);

      if (accountError) throw accountError;
      if (!accounts || accounts.length !== 1) {
        throw new Error(accounts?.length ? "Há mais de uma conta Instagram conectada para este cliente. Defina a conta de destino." : "Nenhuma conta Instagram conectada a este cliente.");
      }
      const account = accounts[0];
      if (!account.platform_account_id) throw new Error("A conta conectada não possui identificador do Instagram.");

      const idempotencyKey = content.id + ":" + account.id + ":" + content.scheduled_at;
      const { error: queueError } = await admin.from("publication_jobs").upsert({
        organization_id: content.organization_id,
        content_id: content.id,
        social_account_id: account.id,
        status: "queued",
        scheduled_at: content.scheduled_at,
        idempotency_key: idempotencyKey,
      }, { onConflict: "idempotency_key", ignoreDuplicates: true });
      if (queueError) throw queueError;

      const { data: job, error: jobError } = await admin
        .from("publication_jobs")
        .select("id,status,attempts,finished_at")
        .eq("idempotency_key", idempotencyKey)
        .single();
      if (jobError || !job) throw jobError || new Error("Não foi possível localizar o trabalho de publicação.");
      let jobStatus = job.status;
      if (jobStatus === "failed") {
        const finishedAt = job.finished_at ? new Date(job.finished_at).getTime() : 0;
        const retryReady = job.attempts < 3 && finishedAt > 0 && Date.now() - finishedAt >= 60_000;
        if (retryReady) {
          const { error: retryError } = await admin.from("publication_jobs").update({
            status: "queued",
            started_at: null,
            finished_at: null,
            error_message: null,
          }).eq("id", job.id).eq("status", "failed");
          if (retryError) throw retryError;
          jobStatus = "queued";
        }
      }
      if (jobStatus === "published" || jobStatus === "processing" || jobStatus === "failed" || jobStatus === "cancelled") {
        skippedCount += 1;
        results.push({ contentId: content.id, status: jobStatus });
        continue;
      }

      const { data: claimed, error: claimError } = await admin
        .from("publication_jobs")
        .update({ status: "processing", started_at: new Date().toISOString(), attempts: job.attempts + 1, error_message: null })
        .eq("id", job.id)
        .eq("status", "queued")
        .select("id")
        .maybeSingle();
      if (claimError) throw claimError;
      if (!claimed) {
        skippedCount += 1;
        results.push({ contentId: content.id, status: "already_claimed" });
        continue;
      }

      await admin.from("publication_logs").insert({
        organization_id: content.organization_id,
        publication_job_id: job.id,
        event: "publication_started",
        details: { content_id: content.id, format: content.format },
      });

      const { data: tokenRow, error: tokenError } = await admin
        .from("instagram_tokens")
        .select("encrypted_access_token")
        .eq("social_account_id", account.id)
        .single();
      if (tokenError || !tokenRow?.encrypted_access_token) throw tokenError || new Error("Token seguro do Instagram não encontrado.");

      const token = decryptInstagramToken(tokenRow.encrypted_access_token);
      const result = await publishContent(content, String(account.platform_account_id), token);
      const finishedAt = new Date().toISOString();

      const { error: finishError } = await admin.from("publication_jobs").update({
        status: "published",
        finished_at: finishedAt,
        external_post_id: result.id,
        external_url: result.permalink,
        error_message: null,
      }).eq("id", job.id);
      if (finishError) throw finishError;

      const { error: contentError } = await admin.from("content_items").update({
        status: "published",
        published_at: finishedAt,
        updated_at: finishedAt,
      }).eq("id", content.id).eq("organization_id", content.organization_id);
      if (contentError) throw contentError;

      await admin.from("publication_logs").insert({
        organization_id: content.organization_id,
        publication_job_id: job.id,
        event: "publication_succeeded",
        details: { external_post_id: result.id, external_url: result.permalink },
      });
      publishedCount += 1;
      results.push({ contentId: content.id, status: "published" });
    } catch (error) {
      failedCount += 1;
      const message = error instanceof Error ? error.message : "Falha desconhecida na publicação.";
      results.push({ contentId: content.id, status: "failed", message });
      // Errors before a job is claimed do not create a misleading publication record.
      const { data: latestJob } = await admin.from("publication_jobs")
        .select("id,status")
        .eq("content_id", content.id)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (latestJob?.id && latestJob.status === "processing") {
        await admin.from("publication_jobs").update({
          status: "failed",
          finished_at: new Date().toISOString(),
          error_message: message.slice(0, 2000),
        }).eq("id", latestJob.id);
        await admin.from("publication_logs").insert({
          organization_id: content.organization_id,
          publication_job_id: latestJob.id,
          event: "publication_failed",
          details: { message },
        });
      }
    }
  }

  return json({ ok: true, checked: due?.length || 0, published: publishedCount, failed: failedCount, skipped: skippedCount, results });
}
