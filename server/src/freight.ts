// Frete da 2K Imports — duas zonas, decididas pela UF do CEP de destino
// (ViaCEP). A origem fica só no servidor, no Rio de Janeiro — o CEP, a
// rua e o número da casa do dono NUNCA aparecem na vitrine, no checkout,
// no painel nem nas respostas da API.
// 1. Destino no RJ: por km — Padrão R$ 1,30/km (até 15 dias) ou Premium
//    R$ 1,70/km (até 9 dias), distância exata com metros (linha reta x 1,3).
// 2. Destino fora do RJ (qualquer outra UF): frete FIXO de R$ 30,00 nas
//    duas opções (Padrão até 15 dias / Premium até 9 dias).
// MÉTODO RJ (documentado com honestidade — não é distância rodoviária exata):
// ViaCEP resolve o CEP de destino; Nominatim geocodifica o destino
// (bairro só se estiver a até 50 km do centro da cidade, senão o centro);
// distância em linha reta (haversine) entre origem e destino, vezes
// fator de estrada 1,3. A distância é usada EXATA, com metros (km com
// decimais), frete = distância_km x tarifa, arredondado só no final.
// Sem nome de empresa inventado: só "Frete" / "Entrega Padrão" / "Entrega Premium".
// Frete grátis (se o dono configurar um valor mínimo no painel) é aplicado
// por cima, em calcFreight, e o frete é recalculado no servidor em
// createOrder — o valor do frontend nunca é confiado.
// Cache em memória por CEP (ViaCEP + Nominatim são lentos e têm limite).
export const ORIGIN_CEP = "20770240"; // corrigido pelo Lima em 2026-12-13 (era 27700-240, Vassouras)
export const ORIGIN_LABEL = "Rio de Janeiro/RJ"; // rótulo interno genérico — nunca exposto ao cliente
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
  distanceKm: number; // RJ: distância aproximada exata (linha reta × 1,3), em km com decimais; fora do RJ: 0 (frete fixo)
  freightCents: number;
  flatRate: boolean; // true = frete fixo de R$ 30,00 (fora do RJ), sem cálculo por km
}

export const FLAT_FREIGHT_OUTSIDE_RJ_CENTS = 3000; // R$ 30,00 fixo fora do RJ, nas duas opções

export interface FreightQuote {
  cep: string;
  city: string;
  state: string;
  district: string;
  zone: "RJ" | "fora-RJ"; // decidido pela UF do CEP de destino
  distanceKm: number;
  rateCentsPerKm: number; // tarifa da opção padrão (compatibilidade; 0 quando frete fixo)
  freightCents: number; // frete da opção padrão (compatibilidade)
  freeShipping: boolean;
  freeShippingThresholdCents: number | null;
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

// Coordenadas do centro de 53 cidades (capitais + principais cidades do
// RJ/SP), consultadas no Nominatim em 2026-12-13 e fixadas aqui. Motivo:
// o Nominatim é gratuito mas limita 1 req/s e bloqueia IPs de nuvem
// compartilhada (o Render devolveu HTTP 629 no ar) — com a tabela, o
// frete para essas cidades não depende da rede. Cidade fora da tabela
// usa o Nominatim com retry; se ele falhar, o pedido nem é criado
// (melhor recusar do que cobrar frete errado).
const STATIC_CITY_COORDS: Record<string, [number, number]> = {
  "Vassouras, RJ": [-22.3706, -43.5923],
  "Todos os Santos, Rio de Janeiro, RJ": [-22.894563, -43.28506], // origem do frete (CEP 20770-240), Nominatim 2026-12-13
  "Rio de Janeiro, RJ": [-22.911, -43.2094],
  "Niterói, RJ": [-22.9184, -43.0345],
  "São Gonçalo, RJ": [-22.8216, -42.9957],
  "Duque de Caxias, RJ": [-22.6429, -43.3021],
  "Nova Iguaçu, RJ": [-22.6956, -43.4654],
  "Belford Roxo, RJ": [-22.731, -43.3796],
  "Campos dos Goytacazes, RJ": [-21.7546, -41.3242],
  "Petrópolis, RJ": [-22.388, -43.1753],
  "Volta Redonda, RJ": [-22.5235, -44.0902],
  "Magé, RJ": [-22.6043, -43.1081],
  "Itaboraí, RJ": [-22.7558, -42.883],
  "Cabo Frio, RJ": [-22.7378, -42.0241],
  "Macaé, RJ": [-22.2828, -41.9649],
  "Angra dos Reis, RJ": [-23.1555, -44.2345],
  "Resende, RJ": [-22.4419, -44.4205],
  "Barra Mansa, RJ": [-22.4853, -44.1971],
  "Mesquita, RJ": [-22.8025, -43.4603],
  "Nilópolis, RJ": [-22.8203, -43.428],
  "Nova Friburgo, RJ": [-22.3062, -42.4934],
  "Teresópolis, RJ": [-22.2978, -42.8646],
  "Araruama, RJ": [-22.7447, -42.3231],
  "Maricá, RJ": [-22.9089, -42.8172],
  "São Paulo, SP": [-23.5507, -46.6334],
  "Guarulhos, SP": [-23.4676, -46.5278],
  "Campinas, SP": [-22.9056, -47.0596],
  "Santos, SP": [-23.9609, -46.3166],
  "São Bernardo do Campo, SP": [-23.708, -46.5507],
  "Belo Horizonte, MG": [-19.9227, -43.9451],
  "Vitória, ES": [-20.2796, -40.315],
  "Curitiba, PR": [-25.4296, -49.2713],
  "Porto Alegre, RS": [-30.1009, -51.1888],
  "Florianópolis, SC": [-27.5973, -48.5496],
  "Salvador, BA": [-12.9822, -38.4813],
  "Recife, PE": [-8.0585, -34.8848],
  "Fortaleza, CE": [-3.7932, -38.528],
  "Goiânia, GO": [-16.6433, -49.2656],
  "Brasília, DF": [-15.794, -47.8828],
  "Manaus, AM": [-3.1316, -59.9825],
  "Belém, PA": [-1.4506, -48.4682],
  "São Luís, MA": [-2.5295, -44.2964],
  "Natal, RN": [-5.8054, -35.2081],
  "João Pessoa, PB": [-7.1216, -34.882],
  "Maceió, AL": [-9.6477, -35.7339],
  "Aracaju, SE": [-10.9162, -37.0775],
  "Teresina, PI": [-5.0875, -42.805],
  "Cuiabá, MT": [-15.5987, -56.0991],
  "Campo Grande, MS": [-20.464, -54.6163],
  "Palmas, TO": [-10.1914, -48.1118],
  "Rio Branco, AC": [-9.9765, -67.8221],
  "Porto Velho, RO": [-8.7495, -63.8735],
  "Boa Vista, RR": [2.8208, -60.672],
  "Macapá, AP": [0.0402, -51.057],
};

const geocodeCache = new Map<string, { lat: number; lon: number } | null>();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function geocode(query: string): Promise<{ lat: number; lon: number } | null> {
  const cached = geocodeCache.get(query);
  if (cached !== undefined) return cached;
  // Consulta de cidade ("Cidade, UF, Brasil"): tabela estática primeiro.
  const cityKey = query.replace(/, Brasil$/, "");
  const stat = STATIC_CITY_COORDS[cityKey];
  if (stat) {
    const pos = { lat: stat[0], lon: stat[1] };
    geocodeCache.set(query, pos);
    return pos;
  }
  // Nominatim com até 3 tentativas (o serviço limita 1 req/s e às vezes
  // devolve 429/629 de IP compartilhado — espera e tenta de novo).
  let pos: { lat: number; lon: number } | null = null;
  for (let attempt = 0; attempt < 3 && !pos; attempt++) {
    if (attempt > 0) await sleep(900 * attempt);
    try {
      const data = await fetchJson(
        `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(query)}`,
      );
      if (Array.isArray(data) && data.length > 0) {
        const lat = Number(data[0].lat);
        const lon = Number(data[0].lon);
        if (Number.isFinite(lat) && Number.isFinite(lon)) pos = { lat, lon };
      }
    } catch (e) {
      console.error(`Frete: geocode falhou (tentativa ${attempt + 1}/3) para "${query}":`, e);
    }
  }
  geocodeCache.set(query, pos);
  return pos;
}

// Origem (interna, RJ): resolve o CEP de origem via ViaCEP e
// geocodifica o BAIRRO primeiro (mais preciso que o centro da cidade),
// caindo para a cidade se o bairro falhar.
// Resolvido uma vez por processo e cacheado — o checkout não pode
// pagar 2 chamadas externas a cada CEP digitado.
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
        const district = String(via?.bairro || "").trim();
        if (!via?.erro && city && state) {
          // Bairro primeiro (ex.: Todos os Santos, Rio de Janeiro, RJ).
          if (district) {
            const dPos = await geocode(`${district}, ${city}, ${state}, Brasil`);
            if (dPos) return { ...dPos, label: `${district}, ${city}/${state}` };
          }
          const pos = await geocode(`${city}, ${state}, Brasil`);
          if (pos) return { ...pos, label: `${city}/${state}` };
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

  // FORA DO RJ: frete fixo de R$ 30,00 nas duas opções — sem geocodificar
  // nem calcular distância (é o que deixa o frete para longe viável).
  const threshold0 = opts.freeShippingThresholdCents ?? null;
  const free0 = threshold0 !== null && threshold0 > 0 && (opts.subtotalCents ?? 0) >= threshold0;
  if (state !== "RJ") {
    const options: FreightOption[] = DELIVERY_OPTIONS.map((o) => ({
      id: o.id, label: o.label, detail: o.detail,
      rateCentsPerKm: 0, days: o.days, distanceKm: 0,
      freightCents: free0 ? 0 : FLAT_FREIGHT_OUTSIDE_RJ_CENTS, flatRate: true,
    }));
    const quote: FreightQuote = {
      cep, city, state, district, zone: "fora-RJ",
      distanceKm: 0, rateCentsPerKm: 0, freightCents: options[0].freightCents,
      freeShipping: free0, freeShippingThresholdCents: threshold0, options,
    };
    cache.set(cacheKey, { quote, at: Date.now() });
    return quote;
  }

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
    flatRate: false,
  }));
  const standard = options.find((o) => o.id === "padrao")!;

  const quote: FreightQuote = {
    cep, city, state, district, zone: "RJ",
    distanceKm: standard.distanceKm,
    rateCentsPerKm: standard.rateCentsPerKm,
    freightCents: standard.freightCents,
    freeShipping, freeShippingThresholdCents: threshold,
    options,
  };
  cache.set(cacheKey, { quote, at: Date.now() });
  return quote;
}
