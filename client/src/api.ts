// Cliente REST substituto do api.ts da Muse.
// Troque no App.tsx: remova o import de @hatch/space-sdk/client e
// use estas funções (fetch para POST /api/<acao> no backend).
// Configure VITE_API_URL com a URL do backend no Render.
const API_URL = (import.meta as any).env?.VITE_API_URL || "";

async function call<T>(action: string, args: any = {}, adminToken?: string): Promise<T> {
  const res = await fetch(`${API_URL}/api/${action}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(adminToken ? { "X-Admin-Token": adminToken } : {}) },
    body: JSON.stringify(args),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error || `Erro ${res.status}`);
  return data as T;
}

export const api = {
  getStore: () => call<{ products: any[] }>("getStore"),
  listOrders: (adminToken: string) => call<{ orders: any[] }>("listOrders", {}, adminToken),
  updateProduct: (adminToken: string, args: { productId: number; priceCents: number; stock: number }) =>
    call("updateProduct", args, adminToken),
  getOrderStatus: (code: string) => call("getOrderStatus", { code }),
  createOrder: (args: any) => call("createOrder", args),
  recordPaymentResult: (args: any) => call("recordPaymentResult", args),
  cancelOrder: (code: string) => call("cancelOrder", { code }),
  expireOrder: (code: string) => call("expireOrder", { code }),
  markEmailNotified: (args: any) => call("markEmailNotified", args),
  markWhatsappNotified: (args: any) => call("markWhatsappNotified", args),
};
