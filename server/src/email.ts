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

export async function sendConfirmationEmail(opts: {
  to: string; subject: string; html: string;
}): Promise<{ sent: boolean; detail: string }> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return { sent: false, detail: "RESEND_API_KEY não configurado" };
  const from = process.env.RESEND_FROM || "2K Imports <loja@seudominio.com>";
  try {
    const resend = new Resend(apiKey);
    const { error } = await resend.emails.send({ from, to: opts.to, subject: opts.subject, html: opts.html });
    if (error) return { sent: false, detail: String(error.message || error) };
    return { sent: true, detail: "enviado via Resend" };
  } catch (e: any) {
    return { sent: false, detail: String(e?.message || e) };
  }
}
