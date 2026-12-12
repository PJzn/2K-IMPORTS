// Mercado Pago direto (sem agente/Muse): o Access Token vem SOMENTE de
// variável de ambiente (MERCADOPAGO_ACCESS_TOKEN). Nunca cole o token
// no código, no frontend, no GitHub ou no chat.
const MP_API = "https://api.mercadopago.com";

function token(): string {
  const t = process.env.MERCADOPAGO_ACCESS_TOKEN;
  if (!t) throw new Error("MERCADOPAGO_ACCESS_TOKEN não configurado");
  return t;
}

export interface MpPaymentInput {
  transactionAmount: number;
  description: string;
  paymentMethodId: string; // "pix" | "master" | "visa" | ...
  externalReference: string;
  token?: string; // card token (Secure Fields / MP.js)
  issuerId?: string;
  installments?: number;
  payer: { email: string; firstName: string; lastName: string; identification: { type: string; number: string } };
}

export interface MpPayment {
  id: number;
  status: string; // approved | pending | in_process | rejected | cancelled | refunded
  status_detail?: string;
  point_of_interaction?: { transaction_data?: { qr_code_base64?: string; qr_code?: string } };
}

async function mpFetch(path: string, init: RequestInit): Promise<any> {
  const res = await fetch(`${MP_API}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token()}`,
      "X-Idempotency-Key": crypto.randomUUID(),
      ...(init.headers || {}),
    },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    // Devolve message + cause do Mercado Pago (não só "HTTP 400").
    const err: any = new Error(body?.message || `Mercado Pago HTTP ${res.status}`);
    err.status = res.status;
    err.body = body;
    throw err;
  }
  return body;
}

export async function createPayment(input: MpPaymentInput): Promise<MpPayment> {
  return mpFetch("/v1/payments", { method: "POST", body: JSON.stringify(input) });
}

export async function getPayment(id: number | string): Promise<MpPayment> {
  return mpFetch(`/v1/payments/${id}`, { method: "GET" });
}

export async function cancelPayment(id: number | string): Promise<MpPayment> {
  return mpFetch(`/v1/payments/${id}`, { method: "PUT", body: JSON.stringify({ status: "cancelled" }) });
}
