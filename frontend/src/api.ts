// Cliente REST da 2K Imports para fora da Muse.
// Baseado em client/src/api.ts do projeto portátil: POST /api/<acao>
// no backend do Render (VITE_API_URL), sem @hatch/space-sdk.
//
// Diferenças para a API do artefato, normalizadas aqui para o App.tsx
// não precisar mudar de forma:
// - getStore do Render devolve só { products } (sem isOwner). O painel
//   do dono é liberado por token: quem tem o ADMIN_TOKEN guardado no
//   navegador (localStorage "imports-admin-token") vê o botão Painel.
// - getOrderStatus do Render devolve o pedido cru (sem { order }, com
//   createdAt/paymentExpiresAt em milissegundos). Aqui ele vira
//   { order: {...} } com datas em ISO e os itens repassados como vieram
//   (raw.items), para a tela de confirmação listar as peças.
// - getSettings/updateSettings falam com /api/getSettings e
//   /api/updateSettings (token do dono). Se o backend ainda não tiver
//   essas rotas, o painel mostra aviso e segue só com preço/estoque.
// - listOrders do Render devolve pedidos crus; aqui ganham addressLine,
//   emailNotified/whatsappNotified (booleanos) e datas em ISO.
const API_URL = (import.meta as any).env?.VITE_API_URL || "";

export type Product = {
  id: number;
  slug: string;
  name: string;
  category: string;
  description: string;
  priceCents: number;
  stock: number;
  imageKey: string;
};

export type OrderItem = { name: string; size: string; qty: number; unitPriceCents: number };

export type Order = {
  code: string;
  status: string;
  paymentMethod: string;
  paymentStatus: string;
  paymentDetail: string | null;
  pixQrBase64: string | null;
  pixCopyPaste: string | null;
  totalCents: number;
  freightCents?: number;
  distanceKm?: number;
  deliveryOption?: DeliveryOptionId;
  customerName: string;
  customerEmail?: string;
  customerPhone?: string;
  addressLine?: string;
  createdAt: string;
  paymentExpiresAt: string | null;
  whatsappNotified: boolean;
  emailNotified: boolean;
  whatsappNoticeDetail?: string | null;
  emailNoticeDetail?: string | null;
  items: OrderItem[];
};

export type StoreSettings = {
  instagramHandle: string;
  shippingNote: string;
  // Nome alinhado com o backend (flat): freeShippingThresholdCents.
  freeShippingThresholdCents: number | null;
  // Frete: centavos por km a partir do CEP 20770-240, nº 281.
  // Padrão R$ 1,30/km (até 15 dias), Premium R$ 1,70/km (até 9 dias).
  freightRateCentsPerKm: number;
  standardRateCentsPerKm: number;
  premiumRateCentsPerKm: number;
  originCep: string;
  freightOrigin?: string;
  // Modo manutenção: true = vitrine fechada (página de manutenção),
  // false = loja aberta. Padrão desligado.
  maintenanceMode: boolean;
};

export type DeliveryOptionId = "padrao" | "premium";

export type FreightOption = {
  id: DeliveryOptionId;
  label: string;
  detail: string;
  rateCentsPerKm: number;
  days: number;
  distanceKm: number;
  freightCents: number;
};

export type FreightQuote = {
  cep: string;
  city: string;
  state: string;
  district: string;
  distanceKm: number;
  rateCentsPerKm: number;
  freightCents: number;
  freeShipping: boolean;
  freeShippingThresholdCents: number | null;
  originCep: string;
  originLabel: string;
  options: FreightOption[];
};

export type RestockAlert = {
  id: number;
  productSlug: string;
  email: string;
  phone: string;
  createdAt: number;
};

export type CreateOrderArgs = {
  items: { productId: number; size: "P" | "M" | "G" | "GG" | "Único"; qty: number }[];
  customer: { name: string; email: string; phone: string; cpf: string };
  address: {
    cep: string;
    street: string;
    number: string;
    complement?: string;
    district: string;
    city: string;
    state: string;
  };
  payment: {
    method: "pix" | "credit" | "debit";
    cardToken?: string;
    paymentMethodId?: string;
    issuerId?: string;
    installments: number;
  };
  delivery?: { option: DeliveryOptionId };
};

function adminToken(): string | null {
  try {
    return localStorage.getItem("imports-admin-token") || null;
  } catch {
    return null;
  }
}

async function call<T>(action: string, args: any = {}, token?: string | null): Promise<T> {
  if (!API_URL) throw new Error("VITE_API_URL não configurada. No Cloudflare Pages, defina a variável com a URL do backend no Render.");
  const res = await fetch(`${API_URL}/api/${action}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(token ? { "X-Admin-Token": token } : {}) },
    body: JSON.stringify(args),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error || `Erro ${res.status}`);
  return data as T;
}

const toIso = (v: unknown): string | null => {
  if (v === null || v === undefined) return null;
  if (typeof v === "number") return new Date(v).toISOString();
  return String(v);
};

function toOrder(raw: any, items?: OrderItem[]): Order {
  return {
    code: raw.code,
    status: raw.status,
    paymentMethod: raw.paymentMethod,
    paymentStatus: raw.paymentStatus,
    paymentDetail: raw.paymentDetail ?? null,
    pixQrBase64: raw.pixQrBase64 ?? null,
    pixCopyPaste: raw.pixCopyPaste ?? null,
    totalCents: raw.totalCents,
    customerName: raw.customerName ?? "",
    customerEmail: raw.customerEmail,
    customerPhone: raw.customerPhone,
    addressLine:
      raw.addressLine ??
      (raw.street
        ? `${raw.street}, ${raw.number}${raw.complement ? ` - ${raw.complement}` : ""}, ${raw.district}, ${raw.city}/${raw.state}, CEP ${raw.cep}`
        : undefined),
    createdAt: toIso(raw.createdAt) ?? new Date().toISOString(),
    paymentExpiresAt: toIso(raw.paymentExpiresAt),
    freightCents: typeof raw.freightCents === "number" ? raw.freightCents : undefined,
    distanceKm: typeof raw.distanceKm === "number" ? raw.distanceKm : undefined,
    deliveryOption: raw.deliveryOption === "premium" ? "premium" : raw.deliveryOption === "padrao" ? "padrao" : undefined,
    whatsappNotified: Boolean(raw.whatsappNotified ?? raw.whatsappNotifiedAt),
    emailNotified: Boolean(raw.emailNotified ?? raw.emailNotifiedAt),
    whatsappNoticeDetail: raw.whatsappNoticeDetail ?? null,
    emailNoticeDetail: raw.emailNoticeDetail ?? null,
    items: items ?? raw.items ?? [],
  };
}

export const api = {
  getStore: async (): Promise<{ products: Product[]; isOwner: boolean }> => {
    const data = await call<{ products: Product[] }>("getStore");
    return { products: data.products ?? [], isOwner: Boolean(adminToken()) };
  },
  listOrders: async (): Promise<{ orders: Order[] }> => {
    const data = await call<{ orders: any[] }>("listOrders", {}, adminToken());
    return { orders: (data.orders ?? []).map((o: any) => toOrder(o, o.items)) };
  },
  updateProduct: (args: { productId: number; priceCents: number; stock: number }) =>
    call<{ ok: boolean }>("updateProduct", args, adminToken()),
  getOrderStatus: async (code: string): Promise<{ order: Order | null }> => {
    const raw: any = await call("getOrderStatus", { code });
    // O backend REST devolve o pedido direto (sem { order } e sem items).
    if (!raw || !raw.code) return { order: null };
    return { order: toOrder(raw, raw.items) };
  },
  getSettings: async (): Promise<StoreSettings> => {
    // Backend devolve FLAT: { instagramHandle, shippingNote,
    // freeShippingThresholdCents } — sem embrulho { settings } e sem o
    // nome antigo freeShippingAboveCents (que o backend ignorava).
    const data = await call<Partial<StoreSettings>>("getSettings", {}, adminToken());
    const s: any = data ?? {};
    return {
      instagramHandle: typeof s.instagramHandle === "string" ? s.instagramHandle : "",
      shippingNote: typeof s.shippingNote === "string" ? s.shippingNote : "",
      freeShippingThresholdCents:
        typeof s.freeShippingThresholdCents === "number" && s.freeShippingThresholdCents > 0
          ? s.freeShippingThresholdCents
          : null,
      freightRateCentsPerKm: typeof s.freightRateCentsPerKm === "number" ? s.freightRateCentsPerKm : 130,
      standardRateCentsPerKm: typeof s.standardRateCentsPerKm === "number" ? s.standardRateCentsPerKm : 130,
      premiumRateCentsPerKm: typeof s.premiumRateCentsPerKm === "number" ? s.premiumRateCentsPerKm : 170,
      originCep: typeof s.originCep === "string" ? s.originCep : "20770-240",
      freightOrigin: typeof s.freightOrigin === "string" ? s.freightOrigin : "CEP 20770-240, nº 281",
      maintenanceMode: s.maintenanceMode === true,
    };
  },
  updateSettings: (settings: StoreSettings) =>
    // Envia FLAT, com o nome que o backend lê (freeShippingThresholdCents).
    call<{ ok: boolean }>("updateSettings", settings, adminToken()),
  // Modo manutenção (só o dono, com ADMIN_TOKEN): liga/desliga a página
  // de manutenção da vitrine. O painel continua acessível com ele ON.
  setMaintenance: (maintenanceMode: boolean) =>
    call<{ ok: boolean; maintenanceMode: boolean }>("setMaintenance", { maintenanceMode }, adminToken()),
  // Frete por CEP (Padrão R$ 1,30/km ou Premium R$ 1,70/km, a partir do
  // CEP 20770-240, nº 281): o servidor recalcula no createOrder — isto
  // aqui é só a prévia do checkout.
  calcFreight: (cep: string, subtotalCents: number) =>
    call<FreightQuote>("calcFreight", { cep, subtotalCents }),
  // createOrder devolve o QR Code Pix na própria resposta (pixQrBase64 /
  // pixCopyPaste / expiresAt) — o checkout repassa para a tela de
  // confirmação, que mostra o QR na hora, sem depender só do polling.
  // Antes, o tipo omitia esses campos e o QR era descartado no onSuccess.
  createOrder: (args: CreateOrderArgs) =>
    call<{ code: string; totalCents?: number; paymentStatus: string; pixQrBase64?: string | null; pixCopyPaste?: string | null; expiresAt?: number; friendlyError?: string | null }>("createOrder", args),
  recordPaymentResult: (args: any) => call("recordPaymentResult", args, adminToken()),
  // Cancelar/expirar exige prova: token do dono OU o e-mail usado no pedido.
  cancelOrder: (code: string, email?: string) =>
    call<{ ok: boolean }>("cancelOrder", { code, ...(email ? { email } : {}) }),
  expireOrder: (code: string, email?: string) =>
    call<{ ok: boolean }>("expireOrder", { code, ...(email ? { email } : {}) }),
  markEmailNotified: (args: any) => call("markEmailNotified", args, adminToken()),
  resendConfirmationEmail: (code: string) =>
    call<{ ok: boolean; sent: boolean; detail?: string | null }>("resendConfirmationEmail", { code }, adminToken()),
  emailDiagnostics: async (): Promise<{ resendKeyConfigured: boolean; ownerEmailConfigured: boolean; from: string }> =>
    call("emailDiagnostics", {}, adminToken()),
  markWhatsappNotified: (args: any) => call("markWhatsappNotified", args, adminToken()),
  // "Avise-me quando voltar": público, sem token. Se o backend ainda não
  // tiver a rota, o App cai para o fallback em localStorage.
  notifyRestock: (args: { productSlug: string; email: string; phone?: string }) =>
    call<{ ok: boolean }>("notifyRestock", args),
  listRestockAlerts: async (): Promise<{ alerts: RestockAlert[] }> => {
    const data = await call<{ alerts: RestockAlert[] }>("listRestockAlerts", {}, adminToken());
    return { alerts: data.alerts ?? [] };
  },
};
