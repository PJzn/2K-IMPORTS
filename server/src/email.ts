// E-mail de confirmação via Resend (substitui o Gmail da Muse).
// Enviado uma única vez por pedido aprovado: um e-mail ao cliente e
// outro ao dono (OWNER_EMAIL), ambos com banner da 2K Imports.
import { Resend } from "resend";

export function confirmationEmailHtml(opts: {
  code: string; paymentMethod: string; items: { name: string; size: string; qty: number; unitPriceCents: number }[];
  totalCents: number; address: string;
}): string {
  const total = (opts.totalCents / 100).toFixed(2).replace(".", ",");
  const rows = opts.items.map((i) => `<tr><td style="padding:8px;border-bottom:1px solid #eee">${i.qty}x ${i.name} (${i.size})</td><td style="padding:8px;border-bottom:1px solid #eee;text-align:right">R$ ${(i.unitPriceCents / 100).toFixed(2).replace(".", ",")}</td></tr>`).join("");
  return `<!doctype html><html><body style="font-family:Arial,sans-serif;background:#0b0b0f;color:#111;margin:0">
<div style="max-width:560px;margin:0 auto;background:#fff">
<div style="background:linear-gradient(135deg,#1e40af,#0b0b0f);color:#fff;padding:28px;text-align:center">
<h1 style="margin:0;font-size:28px;letter-spacing:2px">2K IMPORTS</h1>
<p style="margin:4px 0 0;letter-spacing:4px;font-size:12px">SYNA WORLD &middot; STREETWEAR</p></div>
<div style="padding:24px"><h2 style="margin-top:0">Pagamento aprovado!</h2>
<p>Pedido <b>${opts.code}</b> &middot; ${opts.paymentMethod}</p>
<table style="width:100%;border-collapse:collapse">${rows}</table>
<p style="font-size:18px"><b>Total: R$ ${total}</b></p>
<p>Entrega: ${opts.address}</p>
<p style="color:#666;font-size:13px">Obrigado por comprar na 2K Imports.</p></div></div></body></html>`;
}

// Remetente do e-mail de confirmação.
// O domínio próprio (loja@2kimports.com / loja@seudominio.com) NÃO está
// verificado no Resend, e o Resend rejeita enviar a partir de domínio
// não verificado — foi por isso que nenhum e-mail chegou (nem cliente,
// nem dono) após o Pix aprovado. Até o domínio ser verificado no
// Resend, o envio tem que sair do remetente de teste da própria Resend:
// onboarding@resend.dev (domínio verificado por eles, aceito por
// qualquer destinatário no plano gratuito). Se o dono verificar o
// domínio 2kimports.com no Resend e quiser usar loja@2kimports.com,
// basta trocar RESEND_FROM no Render — esta função só desvia os
// remetentes sabidamente não verificados.
const SAFE_FROM = "2K Imports <onboarding@resend.dev>";
const UNVERIFIED_FROM = /seudominio\.com|2kimports\.com/i;
export function resolveFrom(): string {
  const configured = (process.env.RESEND_FROM || "").trim();
  if (!configured || UNVERIFIED_FROM.test(configured)) return SAFE_FROM;
  return configured;
}

export async function sendConfirmationEmail(opts: {
  to: string; subject: string; html: string;
}): Promise<{ sent: boolean; detail: string }> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return { sent: false, detail: "RESEND_API_KEY não configurado" };
  const from = resolveFrom();
  try {
    const resend = new Resend(apiKey);
    const { data, error } = await resend.emails.send({ from, to: opts.to, subject: opts.subject, html: opts.html });
    if (error) {
      const full = JSON.stringify(error);
      console.error("Resend error:", full, "from:", from, "to:", opts.to);
      return { sent: false, detail: `Resend recusou o envio (de: ${from}): ${error.message || full}` };
    }
    return { sent: true, detail: `enviado via Resend (de: ${from}, id: ${data?.id ?? "?"})` };
  } catch (e: any) {
    const msg = String(e?.message || e);
    console.error("Resend error:", msg, "from:", from, "to:", opts.to);
    return { sent: false, detail: `Resend falhou (de: ${from}): ${msg}` };
  }
}
