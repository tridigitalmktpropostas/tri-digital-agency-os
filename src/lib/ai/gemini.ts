type GeminiOptions = { system: string; prompt: string; json?: boolean; maxOutputTokens?: number; temperature?: number };

export async function generateWithGemini({ system, prompt, json = false, maxOutputTokens = 8192, temperature = 0.6 }: GeminiOptions): Promise<string> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error("Falta configurar GEMINI_API_KEY nas variáveis de ambiente da Vercel.");
  const model = process.env.GEMINI_MODEL || "gemini-3.1-flash-lite";
  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: {
        temperature,
        maxOutputTokens,
        ...(json ? { responseMimeType: "application/json" } : {})
      }
    })
  });
  if (!response.ok) {
    const detail = await response.text();
    console.error("Gemini API error:", response.status, detail.slice(0, 1200));
    throw new Error("Falha ao consultar o Gemini (" + response.status + "): " + detail.slice(0, 350));
  }
  const data = await response.json();
  const text = (data.candidates?.[0]?.content?.parts || []).map((part: any) => part.text || "").join("").trim();
  if (!text) throw new Error("O Gemini não retornou uma resposta. Verifique os limites e a disponibilidade do modelo.");
  return text;
}
