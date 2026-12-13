// Frete da 2K Imports — a partir do CEP de origem 27700-240, nº 281.
// (O Lima informou "CEP 2770-240" — 7 dígitos; CEP brasileiro tem 8, então
// o CEP normalizado é 27700-240. Atenção: o ViaCEP NÃO conhece 27700-240
// ("erro": true) — só conhece o prefixo da cidade, 27700-000 = Vassouras,
// RJ. Por isso a origem é geocodificada pela cidade do CEP (Vassouras,
// RJ) e não pela rua. Se o Lima quiser corrigir o CEP de origem, basta
// trocar ORIGIN_CEP abaixo e no painel — o cálculo passa a usar o novo.
// Se nem a cidade geocodificar, usa Cascadura, RJ como fallback e registra
// no log — nunca quebra o checkout por causa da origem.)
//
// Duas opções de entrega (o cliente escolhe no checkout):
// 1. Entrega Padrão (tradicional): R$ 1,30/km, até 15 dias.
// 2. Entrega Premium (expressa): R$ 1,70/km, até 9 dias.
//
// MÉTODO (documentado com honestidade — não é distância rodoviária exata):
// 1. ViaCEP resolve o CEP de destino (bairro, cidade, UF).
// 2. Nominatim (OpenStreetMap, gratuito, sem chave) geocodifica o destino:
//    tenta bairro+cidade+UF e usa o resultado só se estiver a até 50 km do
//    centro da cidade (protege contra homônimos, ex.: "Centro" de SP que o
//    Nominatim devolve longe do centro); senão usa o centro da cidade.
// 3. Distância em linha reta (haversine) entre origem e destino, vezes
//    fator de estrada 1,3 — estradas nunca são retas — para aproximar a
//    distância rodoviária. A distância é usada EXATA, com metros (km com
//    decimais, sem arredondar para km inteiro): frete = distância_km ×
//    tarifa, arredondado só no final, para centavos.
// 4. Sem valor mínimo aqui: o frete grátis (se o dono configurar um valor
//    mínimo no painel) é aplicado por cima, em calcFreight, e o frete é
//    recalculado no servidor em createOrder — o valor do frontend nunca
//    é confiado. Sem nome de empresa inventado: a entrega é apresentada
//    só como "Frete" / "Entrega Padrão" / "Entrega Premium".
// Cache em memória por CEP (ViaCEP + Nominatim são lentos e têm limite).
export const ORIGIN_CEP = "27700240"; // informado pelo Lima como 2770-240
export const ORIGIN_NUMBER = "281";
export const ORIGIN_LABEL = "CEP 27700-240, nº 281";
export const ROAD_FACTOR = 1.3;
// Fallback se a origem não geocodificar: Cascadura, RJ (localização
// antiga da loja). Só é usado em último caso e fica registrado no log.
export const FALLBACK_ORIGIN = { lat: -22.88202, lon: -43.33072, label: "Cascadura, Rio de Janeiro" };

export const DEFAULT_STANDARD_RATE_CENTS_PER_KM = 130; // R$ 1,30/km
export const DEFAULT_PREMIUM_RATE_CENTS_PER_KM = 170; // R$ 1,70/km
export const DEFAULT_FREIGHT_RATE_CENTS_PER_KM = DEFAULT_STANDARD_RATE_CENTS_PER_KM;

export type DeliveryOptionId = "padrao" | "premium";
export const DELIVERY_OPTIONS = [
  { id: "padrao" as DeliveryOptionId, label: "Entrega Padrão", detail: "tradicional", rateCentsPerKm: DEFAULT_STANDARD_RATE_CENTS_PER_KM, days: 15 },
  { id: "premium" as DeliveryOptionId, label: "Entrega Premium", detail: "expressa", rateCentsPerKm: DEFAULT_PREMIUM_RATE_CENTS_PER_KM, days: 9 },
] as const;

export interface FreightOption {
  id: DeliveryOptionId;
  label: string;
  detail: string;
  rateCentsPerKm: number;
  days: number;
  distanceKm: number; // distância aproximada exata (linha reta × 1,3), em km com decimais
  freightCents: number;
}

export interface FreightQuote {
  cep: string;
  city: string;
  state: string;
  district: string;
  distanceKm: number;
  rateCentsPerKm: number; // tarifa da opção padrão (compatibilidade)
  freightCents: number; // frete da opção padrão (compatibilidade)
  freeShipping: boolean;
  freeShippingThresholdCents: number | null;
  originCep: string;
  originLabel: string;
  options: FreightOption[];
}

function haversineKm(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const R = 6371;
  const dLat = ((bLat - aLat) * Math.PI) / 180;
  const dLon = ((bLon - aLon) * Math.PI) / 180;
  const la1 = (aLat * Math.PI) / 180;
  const la2 = (bLat * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

async function fetchJson(url: string, timeoutMs = 8000): Promise<any> {
  const controller = new AbortController();
  const t = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { "User-Agent": "2K-Imports/1.0 (loja 2k-imports)", Accept: "application/json" },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} em ${url}`);
    return await res.json();
  } finally {
    clearTimeout(t);
  }
}

async function geocode(query: string): Promise<{ lat: number; lon: number } | null> {
  const data = await fetchJson(
    `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(query)}`,
  );
  if (!Array.isArray(data) || data.length === 0) return null;
  const lat = Number(data[0].lat);
  const lon = Number(data[0].lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  return { lat, lon };
}

// Origem: resolve o CEP 27700-240 via ViaCEP (cidade/UF) e geocodifica a
// cidade no Nominatim. Resolvido uma vez por processo e cacheado — o
// checkout não pode pagar 2 chamadas externas a cada CEP digitado.
// Se falhar tudo, usa o fallback (Cascadura) e registra no log.
let originPromise: Promise<{ lat: number; lon: number; label: string }> | null = null;
export function resolveOrigin(): Promise<{ lat: number; lon: number; label: string }> {
  if (!originPromise) {
    originPromise = (async () => {
      try {
        let via: any = await fetchJson(`https://viacep.com.br/ws/${ORIGIN_CEP}/json/`);
        if (via?.erro) {
          // CEP exato desconhecido: tenta o prefixo da cidade (XXXXX-000).
          via = await fetchJson(`https://viacep.com.br/ws/${ORIGIN_CEP.slice(0, 5)}000/json/`);
        }
        const city = String(via?.localidade || "").trim();
        const state = String(via?.uf || "").trim().toUpperCase();
        if (!via?.erro && city && state) {
          const pos = await geocode(`${city}, ${state}, Brasil`);
          if (pos) return { ...pos, label: `${city}/${state} (${ORIGIN_LABEL})` };
        }
        console.error(`Frete: não foi possível geocodificar a origem ${ORIGIN_LABEL}; usando fallback ${FALLBACK_ORIGIN.label}.`);
      } catch (e) {
        console.error(`Frete: falha ao resolver a origem ${ORIGIN_LABEL}; usando fallback ${FALLBACK_ORIGIN.label}:`, e);
      }
      return { ...FALLBACK_ORIGIN };
    })();
  }
  return originPromise;
}

const cache = new Map<string, { quote: FreightQuote; at: number }>();
const CACHE_MS = 60 * 60 * 1000; // 1h por CEP

export async function calcFreight(
  cepRaw: string,
  opts: { standardRateCentsPerKm?: number; premiumRateCentsPerKm?: number; subtotalCents?: number; freeShippingThresholdCents?: number | null } = {},
): Promise<FreightQuote> {
  const cep = cepRaw.replace(/\D/g, "");
  if (cep.length !== 8) throw new Error("CEP deve ter 8 dígitos.");
  const standardRate = opts.standardRateCentsPerKm ?? DEFAULT_STANDARD_RATE_CENTS_PER_KM;
  const premiumRate = opts.premiumRateCentsPerKm ?? DEFAULT_PREMIUM_RATE_CENTS_PER_KM;
  const cacheKey = `${cep}:${standardRate}:${premiumRate}:${opts.subtotalCents ?? 0}:${opts.freeShippingThresholdCents ?? ""}`;
  const hit = cache.get(cacheKey);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.quote;

  const origin = await resolveOrigin();
  const via = await fetchJson(`https://viacep.com.br/ws/${cep}/json/`);
  if (via?.erro) throw new Error("CEP não encontrado.");
  const city = String(via.localidade || "").trim();
  const state = String(via.uf || "").trim().toUpperCase();
  const district = String(via.bairro || "").trim();
  if (!city || !state) throw new Error("Não foi possível identificar a cidade deste CEP.");

  // Centro da cidade primeiro; bairro só se estiver perto do centro
  // (evita homônimos do Nominatim, ex.: "Centro" fora da cidade).
  const cityPos = await geocode(`${city}, ${state}, Brasil`);
  if (!cityPos) throw new Error("Não foi possível calcular o frete para esse CEP. Tente de novo em instantes.");
  let dest = cityPos;
  if (district) {
    try {
      const districtPos = await geocode(`${district}, ${city}, ${state}, Brasil`);
      if (districtPos && haversineKm(cityPos.lat, cityPos.lon, districtPos.lat, districtPos.lon) <= 50) {
        dest = districtPos;
      }
    } catch {
      // Bairro não geocodificado: segue com o centro da cidade.
    }
  }

  // Distância EXATA (com metros): linha reta × 1,3, sem arredondar para
  // km inteiro — o arredondamento só acontece no valor em centavos.
  const distanceKm = haversineKm(origin.lat, origin.lon, dest.lat, dest.lon) * ROAD_FACTOR;
  const threshold = opts.freeShippingThresholdCents ?? null;
  const freeShipping = threshold !== null && threshold > 0 && (opts.subtotalCents ?? 0) >= threshold;
  const options: FreightOption[] = DELIVERY_OPTIONS.map((o) => ({
    id: o.id,
    label: o.label,
    detail: o.detail,
    rateCentsPerKm: o.id === "padrao" ? standardRate : premiumRate,
    days: o.days,
    distanceKm: Math.round(distanceKm * 100) / 100,
    freightCents: freeShipping ? 0 : Math.round(distanceKm * (o.id === "padrao" ? standardRate : premiumRate)),
  }));
  const standard = options.find((o) => o.id === "padrao")!;

  const quote: FreightQuote = {
    cep, city, state, district,
    distanceKm: standard.distanceKm,
    rateCentsPerKm: standard.rateCentsPerKm,
    freightCents: standard.freightCents,
    freeShipping, freeShippingThresholdCents: threshold,
    originCep: ORIGIN_CEP, originLabel: origin.label,
    options,
  };
  cache.set(cacheKey, { quote, at: Date.now() });
  return quote;
}
