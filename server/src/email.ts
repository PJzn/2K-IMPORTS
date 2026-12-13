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

/** E-mail com o código de 6 dígitos para confirmar a conta da loja.
    O código expira em 10 minutos e só vale para o cadastro em andamento. */
export function verificationCodeEmailHtml(code: string): string {
  return `<!doctype html><html><body style="font-family:Arial,sans-serif;background:#0b0b0f;color:#111;margin:0">
<div style="max-width:560px;margin:0 auto;background:#fff">
<div style="background:linear-gradient(135deg,#1e40af,#0b0b0f);color:#fff;padding:28px;text-align:center">
<h1 style="margin:0;font-size:28px;letter-spacing:2px">2K IMPORTS</h1>
<p style="margin:4px 0 0;letter-spacing:4px;font-size:12px">SYNA WORLD &middot; STREETWEAR</p></div>
<div style="padding:24px"><h2 style="margin-top:0">Confirme seu e-mail</h2>
<p>Use este código para criar sua conta na 2K Imports:</p>
<p style="font-size:36px;font-weight:bold;letter-spacing:8px;text-align:center;background:#f1f5f9;border-radius:12px;padding:16px 8px">${code}</p>
<p style="color:#666;font-size:13px">O código expira em 10 minutos. Se você não pediu este código, ignore este e-mail.</p></div></div></body></html>`;
}

/** Envia o código de confirmação de conta pelo mesmo Resend da loja.
    ATENÇÃO — mesma limitação do e-mail de pedido: com o remetente de
    teste onboarding@resend.dev, o Resend só entrega para o próprio
    e-mail da conta Resend. O código só chega ao cliente de verdade
    depois que o domínio 2kimports.com for verificado no Resend e o
    RESEND_FROM passar a loja@2kimports.com. O retorno { sent } deixa
    isso visível para o frontend avisar o cliente, em vez de fingir
    que o e-mail foi enviado. */
export async function sendVerificationCodeEmail(to: string, code: string): Promise<{ sent: boolean; detail: string }> {
  return sendConfirmationEmail({ to, subject: `Seu código de confirmação — 2K Imports (${code})`, html: verificationCodeEmailHtml(code) });
}

// Remetente do e-mail de confirmação.
// ATENÇÃO — o remetente de teste onboarding@resend.dev é só para
// testes: o Resend só entrega e-mails dele para o próprio endereço da
// conta Resend. Qualquer outro destinatário (cliente ou dono, se for
// outro e-mail) é recusado com 403 "You can only send testing emails
// to your own email address". Foi por isso que o e-mail continuou sem
// chegar mesmo depois de trocar o remetente: não basta trocar o "de",
// tem que verificar um domínio próprio no Resend (resend.com/domains)
// e usar um endereço desse domínio como remetente. Até lá, nenhum
// cliente recebe a confirmação — o erro exato fica gravado no pedido
// (emailNoticeDetail) e aparece no painel do dono.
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
