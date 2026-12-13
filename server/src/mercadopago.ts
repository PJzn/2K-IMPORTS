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
  // A API do Mercado Pago (POST /v1/payments) só aceita snake_case.
  // Enviar o objeto interno (camelCase) direto fazia a API rejeitar
  // com code 8: "The name of the following parameters is wrong:
  // [externalReference, paymentMethodId, transactionAmount,
  // payer.firstName, payer.lastName]". Por isso o payload é montado
  // aqui, campo a campo, em snake_case — e campos de cartão
  // (token/issuer_id/installments) só vão no Pix quando existirem,
  // nunca no Pix.
  const isPix = input.paymentMethodId === "pix";
  const payload: Record<string, unknown> = {
    transaction_amount: input.transactionAmount,
    description: input.description,
    payment_method_id: input.paymentMethodId,
    external_reference: input.externalReference,
    payer: {
      email: input.payer.email,
      first_name: input.payer.firstName,
      last_name: input.payer.lastName,
      identification: { type: input.payer.identification.type, number: input.payer.identification.number },
    },
  };
  if (isPix) {
    // Pix: validade de ~6 min no Mercado Pago — logo depois dos 5 min
    // da contagem da loja, para o QR não morrer antes do prazo nem
    // ficar válido muito depois do pedido expirar.
    payload.date_of_expiration = new Date(Date.now() + 6 * 60 * 1000).toISOString();
  } else {
    if (input.token) payload.token = input.token;
    if (input.issuerId) payload.issuer_id = input.issuerId;
    if (input.installments) payload.installments = input.installments;
  }
  return mpFetch("/v1/payments", { method: "POST", body: JSON.stringify(payload) });
}

export async function getPayment(id: number | string): Promise<MpPayment> {
  return mpFetch(`/v1/payments/${id}`, { method: "GET" });
}

export async function cancelPayment(id: number | string): Promise<MpPayment> {
  return mpFetch(`/v1/payments/${id}`, { method: "PUT", body: JSON.stringify({ status: "cancelled" }) });
}
