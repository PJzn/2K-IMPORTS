import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
ArrowLeft, BadgeCheck, Bell, Clock, CreditCard, Heart, Landmark, Loader2, Lock, Mail, MessageCircle, Minus, Pause, Play, Plus,
Instagram, LogOut, QrCode, Ruler, Search, Share2, ShieldCheck, ShoppingBag, Star, Trash2, Truck, User, Wrench, X,
} from "lucide-react";
import { api, getCustomerToken, saveCustomerToken, type Customer, type DeliveryOptionId, type FreightQuote, type Product, type StoreSettings } from "./api";
import conjuntoImg from "./assets/conjunto.webp";
import blusaImg from "./assets/blusa.webp";
import calcaImg from "./assets/calca.webp";
import casacoImg from "./assets/casaco.webp";
// Conjuntos — fotos chapadas enviadas pelo Lima + fotos com modelo vestindo.
import conjuntoAzulFlat from "./assets/conjunto-azul.jpg";
import conjuntoRosaFlat from "./assets/conjunto-rosa.jpg";
import conjuntoPretoFlat from "./assets/conjunto-preto.jpg";
import conjuntoBrancoAzulFlat from "./assets/conjunto-branco-azul.jpg";
import conjuntoPretoBrancoFlat from "./assets/conjunto-preto-branco.jpg";
import modeloAzul from "./assets/modelo-azul.webp";
import modeloRosa from "./assets/modelo-rosa.webp";
import modeloPreto from "./assets/modelo-preto.webp";
import modeloBrancoAzul from "./assets/modelo-branco-azul.webp";
import modeloPretoBranco from "./assets/modelo-preto-branco.webp";
// Óculos / Lupas — feitos a partir da foto real do óculos que o dono
// mandou (armação dourada sem aro, detalhe de onça): ouro com modelo
// vestindo, prata e preto em foto de produto.
import oculosPrataImg from "./assets/oculos-prata.webp";
import oculosDouradoImg from "./assets/oculos-dourado.webp";
import oculosPretoImg from "./assets/oculos-preto.webp";
// 4 novos casacos (fotos enviadas pelo dono). Cinza/rosa, puffer e azul
// foram compostos sobre o gradiente escuro da loja (#0d1220 -> preto),
// igual aos casacos que já estavam no site; o branco ficou com a foto
// original, pois o moletom branco é indistinguível do fundo branco e
// recortar o fundo apagaria a peça.
import casacoCinzaRosaImg from "./assets/casaco-cinza-rosa.jpg";
import casacoBrancoImg from "./assets/casaco-branco.jpg";
import casacoPufferPretoImg from "./assets/casaco-puffer-preto.jpg";
import casacoAzulImg from "./assets/casaco-azul.jpg";
// Vídeo promocional (vertical 9:16, sem som): clips gerados para a loja,
// comprimidos para ~1–2,5 MB cada. Não há música embutida no vídeo.
import promo1Video from "./assets/promo1.mp4";
import promo2Video from "./assets/promo2.mp4";
import promo3Video from "./assets/promo3.mp4";

const MP_PUBLIC_KEY =
  (import.meta as any).env?.VITE_MERCADOPAGO_PUBLIC_KEY ||
  "APP_USR-8825be01-2978-4a91-91cf-f0b8970914de"; // chave pública: pode ir ao frontend
const IMAGES: Record<string, string> = {
  conjunto: conjuntoImg, blusa: blusaImg, calca: calcaImg, casaco: casacoImg,
  "conjunto-azul": conjuntoAzulFlat, "conjunto-rosa": conjuntoRosaFlat,
  "conjunto-preto": conjuntoPretoFlat, "conjunto-branco-azul": conjuntoBrancoAzulFlat,
  "conjunto-preto-branco": conjuntoPretoBrancoFlat,
  "oculos-prata": oculosPrataImg, "oculos-dourado": oculosDouradoImg, "oculos-preto": oculosPretoImg,
  "casaco-cinza-rosa": casacoCinzaRosaImg, "casaco-branco": casacoBrancoImg,
  "casaco-puffer-preto": casacoPufferPretoImg, "casaco-azul": casacoAzulImg,
};
// Foto de identificação de cada produto: cada conjunto aparece com a
// sua foto chapada (a cor certa), não com a foto genérica de conjunto.
// Assim o dono reconhece a peça no painel e o cliente na vitrine/sacola.
function productImage(p: { slug: string; imageKey: string }): string {
  // A foto chapada de cada conjunto é identificada pelo slug (o banco
  // ao vivo ainda guarda imageKey "conjunto" nos 2 conjuntos antigos);
  // os 3 novos já nascem com imageKey próprio, que também resolve aqui.
  const bySlug: Record<string, string> = {
    "conjunto-azul-preto": conjuntoAzulFlat, "conjunto-rosa": conjuntoRosaFlat,
    "conjunto-cinza-preto": conjuntoPretoFlat, "conjunto-branco-azul": conjuntoBrancoAzulFlat,
    "conjunto-preto-branco": conjuntoPretoBrancoFlat,
    "casaco-cinza-rosa": casacoCinzaRosaImg, "casaco-branco": casacoBrancoImg,
    "casaco-puffer-preto": casacoPufferPretoImg, "casaco-azul": casacoAzulImg,
  };
  return bySlug[p.slug] ?? IMAGES[p.imageKey] ?? IMAGES.conjunto;
}
const CATEGORIES = ["Tudo", "Conjuntos", "Calças", "Casacos", "Shorts", "Óculos"] as const; // "Blusas" saiu: vazia desde a migração 0009 (Blusas -> Casacos).
/** Rótulo exibido na aba e no título da seção (a categoria no banco é "Óculos"). */
const CATEGORY_LABELS: Record<string, string> = { "Óculos": "Óculos / Lupas" };
const categoryLabel = (c: string) => CATEGORY_LABELS[c] ?? c;

/**
 * Variantes de cor dos conjuntos (só na aba Conjuntos).
 * Cada cor tem a foto chapada + a foto com modelo vestindo.
 * `productSlug` liga a cor ao produto real no backend (preço e estoque
 * vêm de lá, nada inventado aqui). Desde a migração 0006, as 5 cores
 * têm produto no backend — nenhuma aparece mais como "em breve".
 */
type ConjuntoVariant = {
  id: string;
  label: string;
  swatch: string; // fundo do quadradinho de cor
  flat: string;
  model: string;
  productSlug: string | null;
};
const CONJUNTO_VARIANTS: ConjuntoVariant[] = [
  { id: "azul", label: "Azul claro", swatch: "linear-gradient(135deg,#7cc7f2 50%,#e8f4fd 50%)", flat: conjuntoAzulFlat, model: modeloAzul, productSlug: "conjunto-azul-preto" },
  { id: "rosa", label: "Rosa", swatch: "linear-gradient(135deg,#f7a8c4 50%,#ffffff 50%)", flat: conjuntoRosaFlat, model: modeloRosa, productSlug: "conjunto-rosa" },
  { id: "preto", label: "Preto / Cinza", swatch: "linear-gradient(135deg,#111111 50%,#9ca3af 50%)", flat: conjuntoPretoFlat, model: modeloPreto, productSlug: "conjunto-cinza-preto" },
  { id: "branco-azul", label: "Branco / Azul", swatch: "linear-gradient(135deg,#ffffff 50%,#7cc7f2 50%)", flat: conjuntoBrancoAzulFlat, model: modeloBrancoAzul, productSlug: "conjunto-branco-azul" },
  { id: "preto-branco", label: "Preto / Branco", swatch: "linear-gradient(135deg,#111111 50%,#ffffff 50%)", flat: conjuntoPretoBrancoFlat, model: modeloPretoBranco, productSlug: "conjunto-preto-branco" },
];
const SIZES = ["P", "M", "G", "GG"] as const;
/** "Único" é o tamanho dos óculos (sem grade P–GG); o checkout recebe
    esse valor e grava no pedido como tamanho da peça. */
type Size = (typeof SIZES)[number] | "Único";
type CartItem = { productId: number; size: Size; qty: number };
type View = "loja" | "checkout" | "confirmacao" | "painel";
type PayMethod = "pix" | "credit" | "debit";
type SortOrder = "recentes" | "menor-preco" | "maior-preco";

const FAVORITES_KEY = "imports-favorites";
const RECENT_KEY = "imports-recent";
const DEFAULT_SHIPPING_NOTE = "Frete calculado no checkout pelo seu CEP. Enviado do RJ: no Rio de Janeiro, Entrega Padrão R$ 1,30/km (até 15 dias) ou Entrega Premium R$ 1,70/km (até 9 dias). Fora do RJ, frete fixo de R$ 30,00 nas duas opções.";
const DEFAULT_INSTAGRAM_HANDLE = "@2kimports_reserva"; // o dono pode trocar no painel da loja
/** E-mail de contato da loja (exibido no rodapé e na seção de contato).
    Não há CNPJ ainda — por isso nenhum CNPJ é exibido. Também não há
    telefone nem endereço expostos: só Instagram e e-mail. */
const STORE_EMAIL = "loja@2kimports.com";
const DEFAULT_SETTINGS: StoreSettings = {
  instagramHandle: DEFAULT_INSTAGRAM_HANDLE,
  shippingNote: DEFAULT_SHIPPING_NOTE,
  freeShippingThresholdCents: null,
  freightRateCentsPerKm: 130,
  standardRateCentsPerKm: 130,
  premiumRateCentsPerKm: 170,
  maintenanceMode: false,
};

function readIdList(key: string): number[] {
  try {
    const raw = JSON.parse(localStorage.getItem(key) ?? "[]") as unknown;
    return Array.isArray(raw) ? raw.filter((v): v is number => typeof v === "number") : [];
  } catch { return []; }
}
function readSlugList(key: string): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(key) ?? "[]") as unknown;
    return Array.isArray(raw) ? raw.filter((v): v is string => typeof v === "string") : [];
  } catch { return []; }
}

/** Link público de uma peça, para compartilhar. */
function productLink(slug: string): string {
  return `https://2k-imports.pages.dev/#produto-${slug}`;
}

/** Compartilha a peça (navigator.share) ou copia o link. Devolve o texto de feedback. */
async function shareProductLink(product: Product): Promise<string> {
  const url = productLink(product.slug);
  const text = `${product.name} — 2K IMPORTS (Syna World)`;
  if (typeof navigator !== "undefined" && navigator.share) {
    try {
      await navigator.share({ title: "2K IMPORTS", text, url });
      return "Compartilhado!";
    } catch {
      // Usuário fechou o menu de compartilhar: não é erro, sem feedback.
      return "";
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    return "Link copiado!";
  } catch {
    return "Não foi possível copiar o link.";
  }
}

/** Rótulo amigável do status do pedido (aguardando/aprovado/recusado/cancelado). */
function orderStatusLabel(order: { status: string; paymentStatus: string }): string {
  if (order.status === "cancelado_cliente") return "Cancelado por você";
  if (order.status === "cancelado_expirado") return "Cancelado (tempo esgotado)";
  if (order.paymentStatus === "approved") return "Aprovado";
  if (order.paymentStatus === "rejected") return "Recusado";
  if (order.paymentStatus === "cancelled") return "Cancelado";
  return "Aguardando pagamento";
}

function formatPrice(cents: number): string {
  if (cents <= 0) return "R$ 0,00";
  return (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}
const onlyDigits = (v: string) => v.replace(/\D/g, "");
function maskCpf(v: string) {
  const d = onlyDigits(v).slice(0, 11);
  return d.replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d{1,2})$/, "$1-$2");
}
function maskCard(v: string) {
  return onlyDigits(v).slice(0, 19).replace(/(\d{4})(?=\d)/g, "$1 ");
}
function maskCep(v: string) {
  const d = onlyDigits(v).slice(0, 8);
  return d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d;
}
function maskPhone(v: string) {
  const d = onlyDigits(v).slice(0, 11);
  if (d.length <= 10) return d.replace(/(\d{2})(\d)/, "($1) $2").replace(/(\d{4})(\d)/, "$1-$2");
  return d.replace(/(\d{2})(\d)/, "($1) $2").replace(/(\d{5})(\d)/, "$1-$2");
}
function isValidEmail(v: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());
}
/** CPF com checksum: rejeita 11 dígitos iguais e valida os 2 verificadores. */
function isValidCpf(v: string): boolean {
  const d = onlyDigits(v);
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
  const check = (len: number) => {
    let sum = 0;
    for (let i = 0; i < len; i++) sum += Number(d[i]) * (len + 1 - i);
    const r = (sum * 10) % 11;
    return (r === 10 ? 0 : r) === Number(d[len]);
  };
  return check(9) && check(10);
}
/** Validade do cartão MM/AA: digitou o mês (2 números), a barra entra sozinha. */
function maskExpiry(v: string, deleting: boolean) {
  const d = onlyDigits(v).slice(0, 4);
  if (d.length > 2) return `${d.slice(0, 2)}/${d.slice(2)}`;
  if (d.length === 2 && !deleting) return `${d}/`;
  return d;
}

/** Contagem regressiva ao vivo para o lançamento: 30/01/2027, 16h. */
const LAUNCH_AT = new Date("2027-01-30T16:00:00-03:00").getTime();
function LaunchCountdown() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);
  if (now >= LAUNCH_AT) {
    return (
      <div className="mt-6 w-fit rounded-2xl border border-emerald-400/30 bg-emerald-400/10 p-4" aria-label="Lançamento aberto">
        <p className="flex items-center gap-2 text-sm font-black uppercase tracking-[0.2em] text-emerald-300">
          <span className="h-2 w-2 rounded-full bg-emerald-400" aria-hidden />
          Lançamento aberto — já disponível
        </p>
        <p className="mt-1 text-sm text-[var(--dim)]">A coleção já está à venda — escolha sua peça abaixo.</p>
      </div>
    );
  }
  const diff = Math.max(0, LAUNCH_AT - now);
  const days = Math.floor(diff / 86_400_000);
  const hours = Math.floor((diff / 3_600_000) % 24);
  const minutes = Math.floor((diff / 60_000) % 60);
  const seconds = Math.floor((diff / 1000) % 60);
  const units = [
    { v: days, label: "dias" },
    { v: hours, label: "horas" },
    { v: minutes, label: "min" },
    { v: seconds, label: "seg" },
  ];
  return (
    <div className="mt-6 w-fit rounded-2xl border border-sky-400/30 bg-sky-400/10 p-4" aria-label="Contagem regressiva para o lançamento">
      <p className="flex items-center gap-2 text-xs font-black uppercase tracking-[0.25em] text-sky-300">
        <span className="h-2 w-2 animate-pulse-soft rounded-full bg-sky-400" aria-hidden />
        Lançamento em breve · 30 de janeiro de 2027, às 16h
      </p>
      <div className="mt-3 flex gap-2 sm:gap-3">
        {units.map((u) => (
          <div key={u.label} className="min-w-14 rounded-xl bg-black/50 px-2 py-2 text-center sm:min-w-16">
            <span className="font-display block text-2xl tabular-nums text-white sm:text-3xl">{String(u.v).padStart(2, "0")}</span>
            <span className="text-[11px] font-bold uppercase tracking-widest text-[var(--dim)]">{u.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/** 16 linhas brancas inclinadas atrás dos produtos, aparecendo e sumindo ao rolar. */
function SlantedLines() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const el = ref.current;
        if (!el) return;
        const y = window.scrollY;
        el.style.opacity = String(0.25 + 0.55 * Math.abs(Math.sin(y / 420)));
        el.style.transform = `translateY(${-(y % 240) / 3}px)`;
      });
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => { window.removeEventListener("scroll", onScroll); cancelAnimationFrame(raf); };
  }, []);
  return (
    <div ref={ref} aria-hidden className="pointer-events-none fixed inset-0 z-0 overflow-hidden transition-opacity duration-300" style={{ opacity: 0.4 }}>
      {Array.from({ length: 16 }).map((_, i) => (
        <span
          key={i}
          className="absolute top-[-30%] h-[160%] w-[2px] rotate-[24deg] bg-gradient-to-b from-transparent via-white/50 to-transparent"
          style={{ left: `${(i * 100) / 15}%` }}
        />
      ))}
    </div>
  );
}

/** Tela de manutenção (tela cheia, azul): a vitrine fica fechada enquanto
    o modo manutenção está ON no servidor. O dono entra pelo link abaixo
    (com o token do painel) para desligar — sem ele, não haveria como
    reabrir a loja. Catálogo, sacola e checkout ficam bloqueados. */
function MaintenanceScreen({ instagramHandle, onOwnerAccess }: {
  instagramHandle: string;
  onOwnerAccess: () => void;
}) {
  const handle = (instagramHandle || DEFAULT_INSTAGRAM_HANDLE).replace(/^@/, "");
  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-gradient-to-b from-[#061a33] via-[#0a2a52] to-[#05070d] px-4 py-16 text-center text-white">
      <SlantedLines />
      <div className="relative z-10 flex max-w-xl flex-col items-center">
        <p className="font-display text-4xl italic tracking-tight sm:text-5xl">
          2K IMPORTS<span className="text-sky-400">.</span>
        </p>
        <p className="mt-1 text-[11px] font-semibold uppercase tracking-[0.22em] text-sky-300/80">
          Syna World · Streetwear
        </p>
        <span className="mt-8 flex h-20 w-20 items-center justify-center rounded-full border border-sky-400/40 bg-sky-400/10">
          <Wrench size={36} className="text-sky-300" />
        </span>
        <h1 className="font-display mt-6 text-4xl italic sm:text-5xl">Site em manutenção</h1>
        <p className="mt-4 max-w-md text-base leading-relaxed text-sky-100/80 sm:text-lg">
          Estamos preparando novidades para você. Voltamos em breve!
        </p>
        <p className="mt-3 rounded-2xl border border-sky-400/30 bg-sky-400/10 px-4 py-3 text-sm font-bold text-sky-200">
          Lançamento 30/01/2027 às 16h
        </p>
        <a
          href={`https://instagram.com/${handle}`}
          target="_blank" rel="noreferrer"
          className="mt-6 inline-flex items-center gap-2 rounded-full border border-white/25 px-5 py-3 text-sm font-bold text-white transition hover:border-sky-400 hover:text-sky-300"
        >
          Instagram @{handle}
        </a>
        <a
          href={`mailto:${STORE_EMAIL}`}
          className="mt-3 inline-flex items-center gap-2 rounded-full border border-white/25 px-5 py-3 text-sm font-bold text-white transition hover:border-sky-400 hover:text-sky-300"
        >
          <Mail size={16} /> {STORE_EMAIL}
        </a>
        <button
          type="button" onClick={onOwnerAccess}
          className="mt-10 text-xs font-semibold text-sky-300/60 underline underline-offset-4 transition hover:text-sky-300"
        >
          Acesso do dono / Painel
        </button>
      </div>
    </div>
  );
}

/** Conta do cliente (criar conta / login).
    Cadastro em 2 passos: 1) nome, e-mail, telefone e senha -> o servidor
    envia um código de 6 dígitos para o e-mail; 2) o cliente digita o
    código -> o servidor confirma e cria a conta. Sem código confirmado,
    não há conta. Login com e-mail + senha; a sessão fica guardada no
    navegador (token) e é validada no servidor a cada abertura. */
function AccountModal({ open, onClose, customer, onLogin, onLogout }: {
  open: boolean;
  onClose: () => void;
  customer: Customer | null;
  onLogin: (customer: Customer, token: string) => void;
  onLogout: () => void;
}) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [step, setStep] = useState<"dados" | "codigo">("dados");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);
  if (!open) return null;
  const switchMode = (m: "login" | "register") => { setMode(m); setStep("dados"); setError(""); setInfo(""); };
  const sendCode = async () => {
    setError(""); setInfo("");
    if (name.trim().length < 2) { setError("Informe seu nome completo."); return; }
    if (!isValidEmail(email)) { setError("Informe um e-mail válido."); return; }
    if (onlyDigits(phone).length < 10) { setError("Informe um telefone com DDD (10 ou 11 dígitos)."); return; }
    if (password.length < 6) { setError("A senha precisa ter pelo menos 6 caracteres."); return; }
    setBusy(true);
    try {
      const res = await api.requestVerificationCode(email.trim().toLowerCase());
      if (res.sent) {
        setStep("codigo");
        setInfo(`Enviamos um código de 6 dígitos para ${email.trim().toLowerCase()}. Ele expira em 10 minutos.`);
      } else {
        // O Resend recusou o envio (ex.: domínio ainda não verificado):
        // o código não chegaria — avisa em vez de fingir que enviou.
        setError("Não foi possível enviar o código por e-mail agora. Tente de novo em alguns minutos ou fale com a loja pelo Instagram.");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível enviar o código.");
    } finally { setBusy(false); }
  };
  const confirmAndRegister = async () => {
    setError(""); setInfo("");
    if (!/^\d{6}$/.test(code.trim())) { setError("O código tem 6 dígitos."); return; }
    setBusy(true);
    try {
      const verified = await api.verifyEmailCode(email.trim().toLowerCase(), code.trim());
      const res = await api.register({
        name: name.trim(), email: email.trim().toLowerCase(),
        phone: onlyDigits(phone), password, verificationToken: verified.verificationToken,
      });
      saveCustomerToken(res.token);
      onLogin(res.customer, res.token);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível criar a conta.");
    } finally { setBusy(false); }
  };
  const doLogin = async () => {
    setError(""); setInfo("");
    if (!isValidEmail(email)) { setError("Informe um e-mail válido."); return; }
    if (!password) { setError("Informe sua senha."); return; }
    setBusy(true);
    try {
      const res = await api.login(email.trim().toLowerCase(), password);
      saveCustomerToken(res.token);
      onLogin(res.customer, res.token);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível entrar.");
    } finally { setBusy(false); }
  };
  const doLogout = async () => {
    const token = getCustomerToken();
    if (token) { try { await api.logout(token); } catch { /* sessão já inválida */ } }
    saveCustomerToken(null);
    onLogout();
    onClose();
  };
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" role="dialog" aria-label="Minha conta" onClick={onClose}>
      <div className="w-full max-w-md rounded-3xl border border-white/15 bg-[#0d1220] p-6 text-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-2xl italic">Minha conta</h2>
            <p className="mt-1 text-sm text-[var(--dim)]">
              {customer ? "Você está logado na 2K Imports." : mode === "login" ? "Entre com seu e-mail e senha." : "Crie sua conta — confirmamos seu e-mail com um código."}
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Fechar" className="rounded-full border border-white/20 p-2 text-white"><X size={18} /></button>
        </div>
        {customer ? (
          <div className="mt-5">
            <p className="rounded-2xl bg-white/5 p-4 text-sm leading-relaxed">
              <span className="block text-base font-black">{customer.name}</span>
              <span className="block text-[var(--dim)]">{customer.email}</span>
              <span className="block text-[var(--dim)]">{maskPhone(customer.phone)}</span>
            </p>
            <p className="mt-3 text-sm text-[var(--dim)]">Seus dados já vêm preenchidos no checkout.</p>
            <button type="button" onClick={doLogout} className="mt-5 flex w-full items-center justify-center gap-2 rounded-2xl border border-white/20 px-4 py-3 text-sm font-bold text-white transition hover:border-red-400 hover:text-red-300">
              <LogOut size={18} /> Sair da conta
            </button>
          </div>
        ) : mode === "login" ? (
          <div className="mt-5 flex flex-col gap-3">
            <label className="text-sm font-bold">E-mail
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="voce@email.com" autoComplete="email" className={`${inputCls} mt-1 w-full`} />
            </label>
            <label className="text-sm font-bold">Senha
              <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Sua senha" autoComplete="current-password" className={`${inputCls} mt-1 w-full`} />
            </label>
            {error && <p className="text-sm font-semibold text-red-400">{error}</p>}
            <button type="button" onClick={doLogin} disabled={busy} className="mt-1 rounded-2xl bg-[var(--accent)] px-4 py-3 text-sm font-black uppercase tracking-wide text-white disabled:opacity-50">
              {busy ? "Entrando…" : "Entrar"}
            </button>
            <button type="button" onClick={() => switchMode("register")} className="text-sm font-semibold text-sky-300 hover:underline">
              Ainda não tem conta? Criar conta
            </button>
          </div>
        ) : step === "dados" ? (
          <div className="mt-5 flex flex-col gap-3">
            <label className="text-sm font-bold">Nome completo
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Seu nome" autoComplete="name" className={`${inputCls} mt-1 w-full`} />
            </label>
            <label className="text-sm font-bold">E-mail
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="voce@email.com" autoComplete="email" className={`${inputCls} mt-1 w-full`} />
            </label>
            <label className="text-sm font-bold">Telefone (com DDD)
              <input value={maskPhone(phone)} onChange={(e) => setPhone(e.target.value)} placeholder="(21) 99999-9999" autoComplete="tel" inputMode="tel" className={`${inputCls} mt-1 w-full`} />
            </label>
            <label className="text-sm font-bold">Senha (mín. 6 caracteres)
              <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Crie uma senha" autoComplete="new-password" className={`${inputCls} mt-1 w-full`} />
            </label>
            {error && <p className="text-sm font-semibold text-red-400">{error}</p>}
            <button type="button" onClick={sendCode} disabled={busy} className="mt-1 rounded-2xl bg-[var(--accent)] px-4 py-3 text-sm font-black uppercase tracking-wide text-white disabled:opacity-50">
              {busy ? "Enviando…" : "Enviar código por e-mail"}
            </button>
            <button type="button" onClick={() => switchMode("login")} className="text-sm font-semibold text-sky-300 hover:underline">
              Já tem conta? Entrar
            </button>
          </div>
        ) : (
          <div className="mt-5 flex flex-col gap-3">
            {info && <p className="rounded-2xl bg-sky-400/10 p-3 text-sm text-sky-200">{info}</p>}
            <label className="text-sm font-bold">Código de 6 dígitos
              <input value={code} onChange={(e) => setCode(onlyDigits(e.target.value).slice(0, 6))} placeholder="000000" inputMode="numeric" autoComplete="one-time-code" className={`${inputCls} mt-1 w-full text-center text-2xl font-black tracking-[0.5em]`} />
            </label>
            <p className="text-xs text-[var(--dim)]">O código expira em 10 minutos e só vale para este cadastro.</p>
            {error && <p className="text-sm font-semibold text-red-400">{error}</p>}
            <button type="button" onClick={confirmAndRegister} disabled={busy} className="mt-1 rounded-2xl bg-[var(--accent)] px-4 py-3 text-sm font-black uppercase tracking-wide text-white disabled:opacity-50">
              {busy ? "Confirmando…" : "Confirmar código e criar conta"}
            </button>
            <button type="button" onClick={() => { setStep("dados"); setError(""); setInfo(""); }} className="text-sm font-semibold text-sky-300 hover:underline">
              Voltar e corrigir os dados
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export function App() {
  const queryClient = useQueryClient();
  const store = useQuery({ queryKey: ["store"], queryFn: () => api.getStore() });
  // Pedido em andamento sobrevive a recarregar/remontar a página: se a tela
  // recarregar no meio do pagamento, volta direto para a confirmação com o
  // QR Code aberto, em vez de cair na loja e parecer que a aba fechou.
  const [orderCode, setOrderCode] = useState<string | null>(() => {
    try {
      const raw = localStorage.getItem("imports-active-order");
      if (!raw) return null;
      const saved = JSON.parse(raw) as { code?: string; savedAt?: number };
      if (saved.code && saved.savedAt && Date.now() - saved.savedAt < 30 * 60 * 1000) return saved.code;
    } catch { /* sem restauração */ }
    return null;
  });
  const [view, setView] = useState<View>(() => (orderCode ? "confirmacao" : "loja"));
  // Conta do cliente: sessão restaurada do token guardado no navegador.
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [accountOpen, setAccountOpen] = useState(false);
  useEffect(() => {
    const token = getCustomerToken();
    if (!token) return;
    void api.getMe(token)
      .then((res) => setCustomer(res.customer))
      .catch(() => saveCustomerToken(null));
  }, []);
  // QR Code Pix que veio na resposta do createOrder (quando o Mercado
  // Pago devolveu): a confirmação mostra ele na hora, sem esperar o
  // polling. Limpo ao voltar para a loja.
  const [initialPix, setInitialPix] = useState<{ qr: string; copyPaste: string } | null>(null);
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>("Tudo");
  // Link #produto-<slug>: abre a categoria da peça e rola até ela.
  const [deepLinkSlug] = useState<string | null>(() => {
    try {
      const m = window.location.hash.match(/^#produto-(.+)$/);
      return m ? decodeURIComponent(m[1]) : null;
    } catch { return null; }
  });
  // Acesso escondido ao painel do dono (não há mais botão visível na
  // vitrine): ?admin=1 ou #painel / #admin na URL abre o prompt do token.
  const [adminRequested] = useState<boolean>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      return params.get("admin") === "1" || ["#painel", "#admin"].includes(window.location.hash);
    } catch { return false; }
  });
  const [cart, setCart] = useState<CartItem[]>(() => {
    try { return JSON.parse(localStorage.getItem("imports-cart") ?? "[]") as CartItem[]; } catch { return []; }
  });
  const [cartOpen, setCartOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<SortOrder>("recentes");
  const [showFavoritesOnly, setShowFavoritesOnly] = useState(false);
  const [favorites, setFavorites] = useState<number[]>(() => readIdList(FAVORITES_KEY));
  const [recent, setRecent] = useState<string[]>(() => readSlugList(RECENT_KEY));
  // Configurações da loja (Instagram, aviso de frete, frete grátis):
  // se o backend ainda não tiver a rota, cai no padrão sem quebrar a loja.
  const settingsQuery = useQuery({
    queryKey: ["settings"],
    queryFn: () => api.getSettings(),
    retry: false,
  });
  const settings: StoreSettings = settingsQuery.data ?? DEFAULT_SETTINGS;
  // Modo manutenção: lido do servidor no carregamento (getSettings).
  // Só vale o que o servidor devolve — se a consulta falhar, a loja
  // abre normalmente (não tranca a vitrine por erro de rede).
  const maintenanceOn = settingsQuery.data?.maintenanceMode === true;
  // Acesso do dono com a loja em manutenção: quem já tem o token vai
  // direto ao painel; quem não tem, informa o token (ADMIN_TOKEN).
  const openOwnerPanel = () => {
    if (store.data?.isOwner) { setView("painel"); return; }
    const t = window.prompt("Token do painel do dono (o ADMIN_TOKEN que você colocou no Render):");
    if (t) {
      try { localStorage.setItem("imports-admin-token", t); } catch { /* segue sem persistir */ }
      void queryClient.invalidateQueries({ queryKey: ["store"] });
      setView("painel");
    }
  };

  // Acesso escondido (?admin=1 / #painel / #admin): abre o prompt do
  // token uma única vez. Limpa a URL logo depois, para um recarregamento
  // não pedir o token de novo (o token já fica guardado no navegador).
  const adminPromptedRef = useRef(false);
  useEffect(() => {
    if (!adminRequested || adminPromptedRef.current) return;
    adminPromptedRef.current = true;
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete("admin");
      if (url.hash === "#painel" || url.hash === "#admin") url.hash = "";
      window.history.replaceState(null, "", url.toString());
    } catch { /* segue com o prompt mesmo assim */ }
    openOwnerPanel();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adminRequested]);

  useEffect(() => { localStorage.setItem(FAVORITES_KEY, JSON.stringify(favorites)); }, [favorites]);
  useEffect(() => { localStorage.setItem(RECENT_KEY, JSON.stringify(recent)); }, [recent]);

  const toggleFavorite = (productId: number) => {
    setFavorites((prev) =>
      prev.includes(productId) ? prev.filter((id) => id !== productId) : [...prev, productId],
    );
  };
  const recordRecent = (slug: string) => {
    setRecent((prev) => [slug, ...prev.filter((s) => s !== slug)].slice(0, 6));
  };

  useEffect(() => { localStorage.setItem("imports-cart", JSON.stringify(cart)); }, [cart]);

  const products = useMemo(() => store.data?.products ?? [], [store.data]);
  const byId = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  // Link #produto-<slug>: quando o catálogo carrega, muda para a
  // categoria da peça e rola até o card dela (inclusive na aba Conjuntos).
  useEffect(() => {
    if (!deepLinkSlug || products.length === 0) return;
    const target = products.find((pp) => pp.slug === deepLinkSlug);
    if (!target) return;
    const cat = (CATEGORIES as readonly string[]).includes(target.category)
      ? (target.category as (typeof CATEGORIES)[number])
      : "Tudo";
    setCategory(cat);
    const t = window.setTimeout(() => {
      document.getElementById(`produto-${target.slug}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 300);
    return () => window.clearTimeout(t);
  }, [deepLinkSlug, products]);

  // Valida a sacola salva no navegador quando o catálogo carrega:
  // descarta linhas com formato inválido, de produtos que não existem
  // mais na loja, e trava a quantidade no estoque atual da peça.
  useEffect(() => {
    if (products.length === 0) return;
    setCart((prev) => {
      const clean = (Array.isArray(prev) ? prev : []).filter(
        (i): i is CartItem =>
          !!i && typeof i === "object" && typeof (i as CartItem).productId === "number" &&
          typeof (i as CartItem).qty === "number" &&
          ((i as CartItem).size === "Único" || (SIZES as readonly string[]).includes((i as CartItem).size)),
      );
      const next: CartItem[] = [];
      for (const item of clean) {
        const prod = byId.get(item.productId);
        if (!prod) continue;
        const clamped = Math.min(Math.max(1, Math.floor(item.qty)), prod.stock);
        if (clamped <= 0) continue;
        const found = next.find((n) => n.productId === item.productId && n.size === item.size);
        if (found) found.qty = Math.min(found.qty + clamped, prod.stock);
        else next.push({ ...item, qty: clamped });
      }
      return JSON.stringify(next) === JSON.stringify(prev) ? prev : next;
    });
  }, [products, byId]);
  // Estoque é por PEÇA, não por tamanho: o limite da sacola é o total
  // daquele produto em todos os tamanhos juntos.
  const qtyInCart = (productId: number) => cart.reduce((s, i) => (i.productId === productId ? s + i.qty : s), 0);
  const stockLabel = (stock: number) => (stock === 1 ? "Só 1 em estoque" : `Só ${stock} em estoque`);
  // Aviso de estoque na sacola (ex.: tentou passar do limite).
  const [cartNotice, setCartNotice] = useState<string | null>(null);
  const cartLines = cart
    .map((item) => ({ item, product: byId.get(item.productId) }))
    .filter((l): l is { item: CartItem; product: Product } => Boolean(l.product));
  const cartCount = cart.reduce((sum, i) => sum + i.qty, 0);
  const cartTotal = cartLines.reduce((sum, l) => sum + l.product.priceCents * l.item.qty, 0);
  const visible = useMemo(() => {
    const query = search.trim().toLowerCase();
    let list = category === "Tudo" ? products : products.filter((p) => p.category === category);
    if (showFavoritesOnly) list = list.filter((p) => favorites.includes(p.id));
    if (query) list = list.filter((p) => p.name.toLowerCase().includes(query));
    const sorted = [...list];
    if (sort === "menor-preco") sorted.sort((a, b) => a.priceCents - b.priceCents);
    if (sort === "maior-preco") sorted.sort((a, b) => b.priceCents - a.priceCents);
    if (sort === "recentes") sorted.sort((a, b) => b.id - a.id);
    return sorted;
  }, [products, category, search, showFavoritesOnly, favorites, sort]);
  const recentProducts = useMemo(
    () => recent.map((slug) => products.find((p) => p.slug === slug)).filter((p): p is Product => Boolean(p)),
    [recent, products],
  );

  // Adicionar respeita o estoque: nunca deixa a sacola passar do
  // estoque da peça (somando todos os tamanhos). Devolve false quando
  // não adicionou, para o card/conjunto mostrar o aviso no lugar.
  const addToCart = (productId: number, size: Size): boolean => {
    const product = byId.get(productId);
    if (!product || product.stock <= 0) {
      setCartNotice(`"${product?.name ?? "Produto"}" está esgotado.`);
      setCartOpen(true);
      return false;
    }
    const inCart = qtyInCart(productId);
    if (inCart >= product.stock) {
      setCartNotice(`Estoque máximo atingido — ${stockLabel(product.stock)} de "${product.name}" e já está na sua sacola.`);
      setCartOpen(true);
      return false;
    }
    setCartNotice(null);
    setCart((prev) => {
      const found = prev.find((i) => i.productId === productId && i.size === size);
      // Teto desta linha: o que ainda cabe do estoque, descontando os
      // outros tamanhos do mesmo produto que já estão na sacola.
      const maxForLine = product.stock - (inCart - (found?.qty ?? 0));
      if (found) return prev.map((i) => (i === found ? { ...i, qty: Math.min(i.qty + 1, maxForLine) } : i));
      return [...prev, { productId, size, qty: 1 }];
    });
    setCartOpen(true);
    return true;
  };
  // Quantidade na sacola também respeita o estoque: o "+" trava no
  // máximo e, se tentarem passar, mostra o aviso em vez de somar.
  const setQty = (productId: number, size: Size, qty: number) => {
    const product = byId.get(productId);
    const stock = product?.stock ?? 0;
    const otherQty = cart.reduce((s, i) => (i.productId === productId && i.size !== size ? s + i.qty : s), 0);
    const maxForLine = Math.max(0, stock - otherQty);
    if (qty > maxForLine) {
      setCartNotice(product ? `Estoque máximo atingido — ${stockLabel(stock)} de "${product.name}".` : null);
      qty = maxForLine;
    } else {
      setCartNotice(null);
    }
    setCart((prev) => qty <= 0
      ? prev.filter((i) => !(i.productId === productId && i.size === size))
      : prev.map((i) => (i.productId === productId && i.size === size ? { ...i, qty } : i)));
  };

  // Modo manutenção ON: a vitrine inteira vira a tela de manutenção
  // (catálogo, sacola e checkout bloqueados). O painel do dono e o
  // acompanhamento de um pedido já feito continuam acessíveis.
  if (maintenanceOn && view !== "painel" && view !== "confirmacao") {
    return (
      <MaintenanceScreen
        instagramHandle={settings.instagramHandle || DEFAULT_INSTAGRAM_HANDLE}
        onOwnerAccess={openOwnerPanel}
      />
    );
  }

  return (
    <div className="relative min-h-screen text-[var(--text)]">
      <SlantedLines />
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#05070d]/85 pt-safe backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
          <button type="button" onClick={() => setView("loja")} aria-label="2K Imports, voltar para a loja" className="text-left">
            <span className="font-display whitespace-nowrap text-xl italic tracking-tight text-white sm:text-2xl">
              2K IMPORTS<span className="text-sky-400">.</span>
            </span>
            <span className="block whitespace-nowrap text-[11px] font-semibold uppercase tracking-[0.22em] text-[var(--dim)]">
              Syna World · Streetwear
            </span>
          </button>
          <nav className="flex items-center gap-2">
            {/* Sem botão visível de acesso ao painel na vitrine: o dono
                entra pelo link escondido ?admin=1 (ver README). O botão
                "Painel" abaixo só aparece quando o token já está guardado
                neste navegador — cliente nenhum o vê. */}
            {store.data?.isOwner && (
              <button type="button" onClick={() => setView("painel")} className="rounded-full border border-white/20 px-2.5 py-2 text-[13px] font-semibold text-white sm:px-3 sm:text-sm">
                Painel
              </button>
            )}
            <button type="button" onClick={() => setAccountOpen(true)} aria-label={customer ? `Minha conta, ${customer.name}` : "Entrar ou criar conta"} className="flex items-center gap-1.5 rounded-full border border-white/20 px-3 py-2 text-[13px] font-semibold text-white sm:text-sm">
              <User size={16} /> {customer ? customer.name.split(" ")[0] : "Entrar"}
            </button>
            <button type="button" onClick={() => setView("checkout")} className="hidden rounded-full border border-white/20 px-3 py-2 text-sm font-semibold text-white sm:block">
              Checkout
            </button>
            <button
              type="button" onClick={() => setCartOpen(true)} aria-label={`Abrir sacola, ${cartCount} itens`}
              className="relative flex items-center gap-1.5 rounded-full bg-[var(--accent)] px-3 py-2 text-[13px] font-bold text-white sm:gap-2 sm:px-4 sm:text-sm"
            >
              <ShoppingBag size={18} /> Sacola
              {cartCount > 0 && (
                <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-600 px-1 text-[11px] font-black">
                  {cartCount}
                </span>
              )}
            </button>
          </nav>
        </div>
      </header>

      <AccountModal
        open={accountOpen} onClose={() => setAccountOpen(false)} customer={customer}
        onLogin={(c) => setCustomer(c)} onLogout={() => setCustomer(null)}
      />

      <main className="relative z-10 mx-auto max-w-6xl px-4 pb-24">
        {view === "loja" && (
          <>
            <section className="animate-fade-up py-10 sm:py-14">
              <p className="inline-flex items-center gap-2 rounded-full border border-sky-400/30 bg-sky-400/10 px-3 py-1.5 text-xs font-black uppercase tracking-[0.25em] text-sky-300">
                <span className="h-2 w-2 animate-pulse-soft rounded-full bg-sky-400" aria-hidden />
                {Date.now() < LAUNCH_AT ? "Nova coleção · Syna World · Lançamento em breve" : "Nova coleção · Syna World · Lançamento aberto"}
              </p>
              <h1 className="font-display mt-4 max-w-3xl text-5xl italic leading-[0.98] text-white sm:text-7xl">
                STREETWEAR<br />
                <span className="bg-gradient-to-r from-sky-400 via-white to-sky-400 bg-clip-text text-transparent">PESADO.</span>{" "}
                <span className="text-[var(--dim)]">SEM FRESCURA.</span>
              </h1>
              <p className="mt-5 max-w-xl text-base leading-relaxed text-[var(--dim)] sm:text-lg">
                Conjuntos, blusas, calças, casacos, shorts e óculos Syna World. Pague no checkout da própria 2K Imports,
                com Pix, cartão de crédito ou débito — sem sair da loja.
              </p>
              <LaunchCountdown />
              <div className="mt-6 flex flex-wrap items-center gap-3">
                <a href="#catalogo" className="rounded-2xl bg-[var(--accent)] px-6 py-3.5 text-sm font-black uppercase tracking-wide text-white shadow-lg shadow-blue-900/50 transition hover:bg-blue-600">
                  Ver a coleção ↓
                </a>
                <a href="#acompanhar" className="rounded-2xl border border-white/25 px-6 py-3.5 text-sm font-black uppercase tracking-wide text-white transition hover:border-sky-400 hover:text-sky-300">
                  Acompanhar pedido
                </a>
              </div>
              <div className="mt-6 flex flex-wrap gap-2 text-sm font-semibold">
                <span className="flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-2"><QrCode size={16} className="text-sky-400" /> Pix na hora</span>
                <span className="flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-2"><CreditCard size={16} className="text-sky-400" /> Crédito e débito</span>
                <span className="flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-2"><Truck size={16} className="text-sky-400" /> Entrega no seu endereço</span>
              </div>
              <p className="mt-4 flex flex-wrap items-center gap-2 text-sm font-semibold text-[var(--dim)]">
                <Truck size={16} className="shrink-0 text-sky-400" />
                <span>{settings.shippingNote || DEFAULT_SHIPPING_NOTE}</span>
                {/* Frete por CEP: no RJ por km (Padrão R$ 1,30/km até
                    15 dias / Premium R$ 1,70/km até 9 dias); fora do RJ,
                    frete fixo de R$ 30,00 nas duas opções — calculado no
                    checkout. Enviado do RJ, sem exibir endereço de origem. */}
              </p>
            </section>

            {/* Instagram em destaque no topo: segue a loja e vê os vídeos e
                novidades por lá. O vídeo promocional fica logo abaixo. */}
            <a
              href={`https://instagram.com/${(settings.instagramHandle || DEFAULT_INSTAGRAM_HANDLE).replace(/^@/, "")}`}
              target="_blank" rel="noreferrer"
              className="mt-8 flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-sky-400/40 bg-gradient-to-r from-sky-500/25 via-[#0d1220] to-fuchsia-500/20 p-4 shadow-lg shadow-black/20 transition hover:border-sky-400"
              aria-label="Seguir a 2K Imports no Instagram"
            >
              <span className="flex items-center gap-3">
                <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-sky-400 to-fuchsia-500 text-white">
                  <Instagram size={24} />
                </span>
                <span>
                  <span className="block text-sm font-black uppercase tracking-wide text-white">Siga a loja no Instagram</span>
                  <span className="block text-sm font-semibold text-sky-300">{settings.instagramHandle || DEFAULT_INSTAGRAM_HANDLE} · novidades, vídeos e bastidores</span>
                </span>
              </span>
              <span className="rounded-2xl bg-white px-4 py-2.5 text-sm font-black uppercase tracking-wide text-black">Seguir →</span>
            </a>

            <PromoVideoSection />

            <div id="catalogo" className="mt-10 flex items-end justify-between gap-3 scroll-mt-24 border-t border-white/10 pt-8">
              <div>
                <p className="text-xs font-black uppercase tracking-[0.25em] text-sky-400">Catálogo</p>
                <h2 className="font-display mt-1 text-2xl italic text-white sm:text-3xl">
                  {category === "Tudo" ? "TODA A COLEÇÃO" : `${categoryLabel(category).toUpperCase()}`}
                </h2>
              </div>
              <p className="shrink-0 text-sm font-semibold text-[var(--dim)]">
                {visible.length} {visible.length === 1 ? "peça" : "peças"}
              </p>
            </div>

            <div className="mt-5 flex flex-wrap gap-2" role="tablist" aria-label="Categorias">
              {CATEGORIES.map((c) => (
                <button
                  key={c} type="button" role="tab" aria-selected={category === c}
                  onClick={() => setCategory(c)}
                  className={`rounded-full px-4 py-2 text-sm font-bold uppercase tracking-wide ${category === c ? "bg-white text-black" : "border border-white/20 text-white"}`}
                >
                  {categoryLabel(c)}
                </button>
              ))}
              <button
                type="button" aria-pressed={showFavoritesOnly}
                onClick={() => setShowFavoritesOnly((v) => !v)}
                className={`flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-bold uppercase tracking-wide ${showFavoritesOnly ? "bg-red-600 text-white" : "border border-white/20 text-white"}`}
              >
                <Heart size={15} fill={showFavoritesOnly ? "currentColor" : "none"} /> Favoritos{favorites.length > 0 ? ` (${favorites.length})` : ""}
              </button>
            </div>

            <div className="mt-4 flex flex-col gap-2 sm:flex-row">
              <label className="relative flex-1">
                <span className="sr-only">Buscar produto pelo nome</span>
                <Search size={18} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--dim)]" />
                <input
                  type="search" value={search} onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar produto pelo nome…"
                  aria-label="Buscar produto pelo nome"
                  className={`${inputCls} w-full pl-10`}
                />
              </label>
              <label className="w-full sm:w-56">
                <span className="sr-only">Ordenar produtos</span>
                <select
                  value={sort} onChange={(e) => setSort(e.target.value as SortOrder)}
                  aria-label="Ordenar produtos"
                  className="w-full rounded-xl border border-white/15 bg-[#0d1220] px-3.5 py-3 text-base font-semibold text-white outline-none focus:border-sky-400"
                >
                  <option value="recentes">Mais recentes</option>
                  <option value="menor-preco">Menor preço</option>
                  <option value="maior-preco">Maior preço</option>
                </select>
              </label>
            </div>

            {store.isPending && <p className="flex items-center gap-2 py-16 text-[var(--dim)]"><Loader2 className="animate-spin" size={18} /> Carregando a loja…</p>}
            {store.error && <p className="py-16 text-red-400">Não foi possível carregar a loja. Recarregue a página.</p>}

            {category === "Conjuntos" ? (
              <ConjuntosVariants
                products={products} onAdd={addToCart} cart={cart}
                favorites={favorites} onToggleFavorite={toggleFavorite} onView={recordRecent}
                search={search} showFavoritesOnly={showFavoritesOnly} deepLinkSlug={deepLinkSlug}
              />
            ) : (
              <>
                {visible.length === 0 && !store.isPending && (
                  <p className="py-10 text-[var(--dim)]">
                    {showFavoritesOnly
                      ? "Você ainda não favoritou nenhuma peça — toque no coração de um produto para guardar aqui."
                      : search.trim()
                        ? "Nenhum produto encontrado com essa busca. Tente outro nome."
                        : "Nenhuma peça nesta categoria por enquanto."}
                  </p>
                )}
                <section className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4" aria-label="Produtos">
                  {visible.map((product) => (
                    <ProductCard
                      key={product.id} product={product} onAdd={addToCart}
                      inCartQty={qtyInCart(product.id)}
                      isFavorite={favorites.includes(product.id)}
                      onToggleFavorite={() => toggleFavorite(product.id)}
                      onView={() => recordRecent(product.slug)}
                    />
                  ))}
                </section>
              </>
            )}

            {recentProducts.length > 0 && (
              <section className="mt-10" aria-label="Vistos recentemente">
                <h2 className="text-xs font-black uppercase tracking-[0.25em] text-sky-400">Vistos recentemente</h2>
                <div className="mt-3 flex gap-3 overflow-x-auto pb-2 [scrollbar-width:thin]">
                  {recentProducts.map((p) => (
                    <button
                      key={p.id} type="button"
                      onClick={() => {
                        recordRecent(p.slug);
                        document.getElementById(`produto-${p.slug}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
                      }}
                      className="w-36 shrink-0 overflow-hidden rounded-2xl border border-white/10 bg-[#0d1220]/90 text-left"
                    >
                      <img src={productImage(p)} alt={p.name} loading="lazy" className={p.category === "Óculos" ? "aspect-[16/10] w-full bg-white object-contain p-2" : "aspect-[4/5] w-full object-cover"} />
                      <span className="block truncate p-2 text-xs font-bold text-white">{p.name}</span>
                      <span className="block px-2 pb-2 text-xs font-black text-sky-300">{formatPrice(p.priceCents)}</span>
                    </button>
                  ))}
                </div>
              </section>
            )}

            <ReviewsSection />

            <TrackOrder />

            <HelpSections instagramHandle={settings.instagramHandle || DEFAULT_INSTAGRAM_HANDLE} />

            {/* Contato visível: Instagram e e-mail da loja. Sem telefone,
                endereço nem CNPJ expostos (a loja ainda não tem CNPJ). */}
            <section id="contato" aria-label="Contato da loja" className="mt-12 scroll-mt-24 rounded-3xl border border-sky-400/30 bg-gradient-to-r from-sky-500/15 via-[#0d1220] to-fuchsia-500/10 p-5 sm:p-6">
              <h2 className="text-xs font-black uppercase tracking-[0.25em] text-sky-400">Fale com a gente</h2>
              <p className="mt-2 text-base font-semibold text-white">Dúvida sobre um pedido, troca ou tamanho? Chama a loja:</p>
              <div className="mt-4 flex flex-wrap gap-3">
                <a
                  href={`https://instagram.com/${(settings.instagramHandle || DEFAULT_INSTAGRAM_HANDLE).replace(/^@/, "")}`}
                  target="_blank" rel="noreferrer"
                  className="inline-flex items-center gap-2 rounded-2xl bg-white px-5 py-3 text-sm font-black uppercase tracking-wide text-black transition hover:bg-sky-200"
                >
                  <Instagram size={18} /> Instagram {settings.instagramHandle || DEFAULT_INSTAGRAM_HANDLE}
                </a>
                <a
                  href={`mailto:${STORE_EMAIL}`}
                  className="inline-flex items-center gap-2 rounded-2xl border border-white/25 px-5 py-3 text-sm font-black uppercase tracking-wide text-white transition hover:border-sky-400 hover:text-sky-300"
                >
                  <Mail size={18} /> {STORE_EMAIL}
                </a>
              </div>
              <p className="mt-3 text-sm text-[var(--dim)]">Respondemos pelo Instagram e por e-mail. Enviado do RJ — sem atendimento por telefone.</p>
            </section>

            <footer className="mt-16 border-t border-white/10 pt-8 text-sm text-[var(--dim)]">
              <div className="grid gap-8 sm:grid-cols-3">
                <div>
                  <p className="font-display text-xl italic text-white">2K IMPORTS<span className="text-sky-400">.</span></p>
                  <p className="mt-1 font-semibold text-white">Syna World · Streetwear</p>
                  <p className="mt-2">Lançamento: 30 de janeiro de 2027, às 16h</p>
                  <p className="mt-2 flex items-center gap-2"><ShieldCheck size={16} className="shrink-0 text-sky-400" /> Pagamento processado pelo Mercado Pago, dentro do checkout da 2K Imports.</p>
                </div>
                <div>
                  <p className="text-xs font-black uppercase tracking-[0.25em] text-sky-400">Ajuda</p>
                  <nav className="mt-3 flex flex-col gap-2 font-semibold">
                    <a href="#faq" className="w-fit text-sky-300 hover:underline">Dúvidas frequentes</a>
                    <a href="#trocas" className="w-fit text-sky-300 hover:underline">Trocas e devoluções</a>
                    <a href="#privacidade" className="w-fit text-sky-300 hover:underline">Privacidade</a>
                    <a href="#acompanhar" className="w-fit text-sky-300 hover:underline">Acompanhar pedido</a>
                  </nav>
                </div>
                <div>
                  <p className="text-xs font-black uppercase tracking-[0.25em] text-sky-400">Contato</p>
                  <a
                    href={`https://instagram.com/${(settings.instagramHandle || DEFAULT_INSTAGRAM_HANDLE).replace(/^@/, "")}`}
                    target="_blank" rel="noreferrer" className="mt-3 inline-flex items-center gap-2 rounded-full border border-white/20 px-4 py-2.5 font-bold text-white transition hover:border-sky-400 hover:text-sky-300"
                  >
                    <Instagram size={16} /> Instagram {settings.instagramHandle || DEFAULT_INSTAGRAM_HANDLE}
                  </a>
                  <a
                    href={`mailto:${STORE_EMAIL}`}
                    className="mt-2 flex w-fit items-center gap-2 rounded-full border border-white/20 px-4 py-2.5 font-bold text-white transition hover:border-sky-400 hover:text-sky-300"
                  >
                    <Mail size={16} /> {STORE_EMAIL}
                  </a>
                  <p className="mt-3">Pix, crédito em até 12x e débito — direto no checkout da loja.</p>
                </div>
              </div>
              <p className="mt-8 border-t border-white/10 pt-4 text-center text-xs">© 2027 2K IMPORTS · Syna World · Todos os direitos reservados</p>
            </footer>
          </>
        )}

        {view === "checkout" && (
          <Checkout
            lines={cartLines} totalCents={cartTotal} settings={settings} customer={customer}
            onBack={() => setView("loja")}
            onDone={(code, email, pix) => {
              setOrderCode(code);
              setInitialPix(pix ?? null);
              try {
                localStorage.setItem("imports-active-order", JSON.stringify({ code, savedAt: Date.now() }));
                if (email) localStorage.setItem(`imports-order-email-${code}`, email);
              } catch { /* segue sem persistir */ }
              setCart([]); setView("confirmacao");
              void queryClient.invalidateQueries({ queryKey: ["store"] });
            }}
          />
        )}
        {view === "confirmacao" && orderCode && (
          <Confirmation
            code={orderCode}
            initialPix={initialPix}
            onBack={() => {
              try { localStorage.removeItem("imports-active-order"); } catch { /* ok */ }
              setOrderCode(null); setInitialPix(null); setView("loja");
            }}
          />
        )}
        {view === "painel" && store.data?.isOwner && (
          <OwnerPanel products={products} onBack={() => setView("loja")} />
        )}
      </main>

      {cartOpen && (
        <div className="fixed inset-0 z-40 bg-black/70" role="dialog" aria-label="Sacola">
          <div className="absolute bottom-0 left-0 right-0 max-h-[88vh] overflow-y-auto rounded-t-3xl border-t border-white/15 bg-[#0a0f1c] p-5 pb-safe sm:left-auto sm:top-0 sm:h-full sm:max-h-none sm:w-[420px] sm:rounded-none sm:border-l">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-xl italic text-white">SUA SACOLA</h2>
              <button type="button" onClick={() => setCartOpen(false)} aria-label="Fechar sacola" className="rounded-full border border-white/20 p-2 text-white"><X size={18} /></button>
            </div>
            {cartLines.length === 0 ? (
              <p className="py-10 text-[var(--dim)]">Sua sacola está vazia.</p>
            ) : (
              <>
                {cartNotice && (
                  <p role="alert" className="mt-4 rounded-xl border border-amber-400/40 bg-amber-400/10 px-3 py-2.5 text-sm font-bold text-amber-300">
                    {cartNotice}
                  </p>
                )}
                <ul className="mt-4 space-y-4">
                  {cartLines.map(({ item, product }) => {
                    // Máximo desta linha: estoque da peça menos os outros
                    // tamanhos dela que já estão na sacola.
                    const otherQty = cart.reduce((s, i) => (i.productId === item.productId && i.size !== item.size ? s + i.qty : s), 0);
                    const atMax = item.qty >= Math.max(0, product.stock - otherQty);
                    return (
                    <li key={`${item.productId}-${item.size}`} className="flex gap-3">
                      <img src={productImage(product)} alt={product.name} className="h-20 w-16 rounded-xl object-cover" />
                      <div className="flex-1">
                        <p className="font-bold text-white">{product.name}</p>
                        <p className="text-sm text-[var(--dim)]">Tamanho {item.size} · {formatPrice(product.priceCents)}</p>
                        {atMax && <p className="mt-0.5 text-xs font-bold text-amber-300">{stockLabel(product.stock)}</p>}
                        <div className="mt-2 flex items-center gap-2">
                          <button type="button" aria-label="Diminuir quantidade" onClick={() => setQty(item.productId, item.size, item.qty - 1)} className="rounded-full border border-white/20 p-1.5 text-white"><Minus size={14} /></button>
                          <span className="min-w-6 text-center font-bold">{item.qty}</span>
                          <button type="button" aria-label="Aumentar quantidade" disabled={atMax} title={atMax ? stockLabel(product.stock) : undefined} onClick={() => setQty(item.productId, item.size, item.qty + 1)} className="rounded-full border border-white/20 p-1.5 text-white disabled:cursor-not-allowed disabled:opacity-40"><Plus size={14} /></button>
                          <button type="button" aria-label={`Remover ${product.name}`} onClick={() => setQty(item.productId, item.size, 0)} className="ml-auto p-1.5 text-red-400"><Trash2 size={16} /></button>
                        </div>
                      </div>
                    </li>
                    );
                  })}
                </ul>
                <div className="mt-6 flex items-center justify-between border-t border-white/10 pt-4 text-lg font-black text-white">
                  <span>Total</span><span>{formatPrice(cartTotal)}</span>
                </div>
                <button
                  type="button"
                  onClick={() => { setCartOpen(false); setView("checkout"); }}
                  className="mt-4 w-full rounded-2xl bg-[var(--accent)] py-4 text-base font-black uppercase tracking-wide text-white"
                >
                  Finalizar compra
                </button>
                <p className="mt-3 flex items-center justify-center gap-2 text-xs text-[var(--dim)]">
                  <Lock size={13} /> Checkout próprio da 2K Imports · Pix, crédito e débito
                </p>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/** Guia de medidas genérico (P–GG), expandível, perto dos botões de tamanho. */
function SizeGuide() {
  return (
    <details className="mt-3 rounded-xl border border-white/10 bg-white/5 p-3">
      <summary className="flex cursor-pointer items-center gap-2 text-sm font-bold text-white">
        <Ruler size={16} className="text-sky-400" /> Guia de medidas
      </summary>
      <p className="mt-2 text-xs text-[var(--dim)]">
        Medidas aproximadas em cm, guia genérico – pode variar por peça.
      </p>
      <table className="mt-2 w-full text-left text-sm">
        <thead>
          <tr className="text-xs uppercase tracking-wide text-[var(--dim)]">
            <th className="py-1 pr-2">Tamanho</th><th className="py-1 pr-2">Tórax</th><th className="py-1 pr-2">Comprimento</th><th className="py-1">Manga</th>
          </tr>
        </thead>
        <tbody className="text-white">
          <tr><td className="py-1 pr-2 font-bold">P</td><td className="py-1 pr-2">96–100</td><td className="py-1 pr-2">66–68</td><td className="py-1">20–21</td></tr>
          <tr><td className="py-1 pr-2 font-bold">M</td><td className="py-1 pr-2">100–104</td><td className="py-1 pr-2">68–70</td><td className="py-1">21–22</td></tr>
          <tr><td className="py-1 pr-2 font-bold">G</td><td className="py-1 pr-2">104–108</td><td className="py-1 pr-2">70–72</td><td className="py-1">22–23</td></tr>
          <tr><td className="py-1 pr-2 font-bold">GG</td><td className="py-1 pr-2">108–112</td><td className="py-1 pr-2">72–74</td><td className="py-1">23–24</td></tr>
        </tbody>
      </table>
      <p className="mt-2 text-xs text-[var(--dim)]">
        Na dúvida entre dois tamanhos, prefira o maior. Para calças e casacos, as medidas seguem a mesma referência de P a GG.
      </p>
    </details>
  );
}

/** Botões de tamanho (mín. 44px de altura) + aviso quando falta escolher. */
function SizeSelector({ size, onPick, showError, label }: {
  size: Size | null;
  onPick: (s: Size) => void;
  showError: boolean;
  label: string;
}) {
  return (
    <>
      <div className="mt-3 flex gap-1.5" aria-label={label}>
        {SIZES.map((s) => (
          <button
            key={s} type="button" onClick={() => onPick(s)} aria-pressed={size === s}
            aria-label={`Tamanho ${s}`}
            className={`min-h-11 flex-1 rounded-lg py-3 text-sm font-bold ${size === s ? "bg-white text-black" : "border border-white/20 text-white"}`}
          >
            {s}
          </button>
        ))}
      </div>
      {showError && (
        <p role="alert" className="mt-2 text-sm font-semibold text-red-300">
          Escolha um tamanho (P, M, G ou GG) antes de adicionar.
        </p>
      )}
    </>
  );
}

/** "Avise-me quando voltar": peça esgotada. E-mail obrigatório,
    WhatsApp opcional. Grava no backend (tabela restock_alerts, dedupe
    por e-mail). Se o registro falhar, mostra erro — nunca sucesso
    falso salvo só neste aparelho. */
function RestockAlertForm({ productSlug, productName }: { productSlug: string; productName: string }) {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const mail = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) {
      setError("Digite um e-mail válido para avisarmos você.");
      return;
    }
    setError("");
    setSending(true);
    try {
      await api.notifyRestock({ productSlug, email: mail, phone: phone.trim() || undefined });
      setDone(true);
    } catch {
      // Nunca mostra sucesso quando só salvou local: sem registro no
      // servidor, ninguém seria avisado. Mostra erro e deixa tentar de novo.
      setError("Não conseguimos registrar, tente de novo.");
    }
    setSending(false);
  };

  if (done) {
    return (
      <p role="status" className="mt-3 rounded-xl bg-emerald-500/15 p-3 text-sm font-bold text-emerald-300">
        Você será avisado!
      </p>
    );
  }
  if (!open) {
    return (
      <button
        type="button" onClick={() => setOpen(true)}
        className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-sky-400/50 bg-sky-400/10 py-3 text-sm font-black uppercase tracking-wide text-sky-300 transition hover:bg-sky-400/20"
      >
        <Bell size={16} /> Avise-me quando voltar
      </button>
    );
  }
  return (
    <form onSubmit={submit} className="mt-3 rounded-2xl border border-sky-400/30 bg-sky-400/5 p-3" aria-label={`Avise-me quando ${productName} voltar ao estoque`}>
      <p className="text-sm font-bold text-white">Avise-me quando voltar</p>
      <p className="mt-0.5 text-xs text-[var(--dim)]">Deixe seu e-mail e avisamos assim que {productName} voltar ao estoque.</p>
      <label className="mt-2 block text-xs font-bold text-white">
        E-mail*
        <input
          type="email" required value={email} onChange={(e) => setEmail(e.target.value)}
          placeholder="voce@email.com" aria-label="Seu e-mail para o aviso de volta ao estoque"
          className={`${inputCls} mt-1 w-full`} />
      </label>
      <label className="mt-2 block text-xs font-bold text-white">
        WhatsApp (opcional)
        <input
          type="tel" value={phone} onChange={(e) => setPhone(e.target.value)}
          placeholder="(21) 99999-9999" aria-label="Seu WhatsApp, opcional"
          className={`${inputCls} mt-1 w-full`} />
      </label>
      {error && <p role="alert" className="mt-2 text-sm font-semibold text-red-300">{error}</p>}
      <button
        type="submit" disabled={sending}
        className="mt-3 w-full rounded-xl bg-[var(--accent)] py-3 text-sm font-black uppercase tracking-wide text-white disabled:opacity-50"
      >
        {sending ? "Salvando…" : "Quero ser avisado"}
      </button>
    </form>
  );
}

/** Vídeo promocional da loja (vertical 9:16, sem som): 3 clips com as
    roupas novas que o dono mandou — as peças penduradas, o modelo
    andando com o conjunto azul claro e o modelo andando com o
    conjunto preto. Mudo, em loop, com botão de pausar/retomar. */
const PROMO_VIDEOS = [
  { src: promo1Video, poster: conjuntoRosaFlat, label: "As peças penduradas", caption: "Os conjuntos novos pendurados" },
  { src: promo2Video, poster: conjuntoAzulFlat, label: "Vestindo o conjunto azul", caption: "Conjunto azul claro Syna World no corpo" },
  { src: promo3Video, poster: conjuntoPretoFlat, label: "Vestindo o conjunto preto", caption: "Conjunto preto Syna World no corpo" },
];
function PromoVideoSection() {
  const refs = useRef<(HTMLVideoElement | null)[]>([]);
  const [paused, setPaused] = useState<boolean[]>(PROMO_VIDEOS.map(() => false));
  const toggle = (i: number) => {
    const v = refs.current[i];
    if (!v) return;
    // O estado do botão vem dos eventos onPlay/onPause do vídeo, não
    // da leitura síncrona de v.paused (que ainda não mudou na hora).
    if (v.paused) void v.play();
    else v.pause();
  };
  const onPlayState = (i: number, isPaused: boolean) =>
    setPaused((prev) => prev.map((p, j) => (j === i ? isPaused : p)));
  // Pausa os vídeos fora da tela: sem isso, os 3 clips tocam (sem som)
  // o tempo todo, mesmo com a seção fora da vista.
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) {
            const v = entry.target as HTMLVideoElement;
            if (!v.paused) v.pause();
          }
        }
      },
      { threshold: 0.25 },
    );
    for (const v of refs.current) if (v) observer.observe(v);
    return () => observer.disconnect();
  }, []);
  return (
    <section className="mt-10" aria-label="Assista — vídeo promocional">
      <p className="text-xs font-black uppercase tracking-[0.25em] text-sky-400">Assista</p>
      <h2 className="font-display mt-1 text-2xl italic text-white sm:text-3xl">
        A COLEÇÃO <span className="text-sky-400">EM MOVIMENTO</span>
      </h2>
      <p className="mt-1 text-sm text-[var(--dim)]">Vídeo sem som · lançamento 30 de janeiro de 2027, às 16h.</p>
      <div className="mt-4 flex gap-4 overflow-x-auto pb-2 [scrollbar-width:thin] sm:grid sm:grid-cols-3 sm:overflow-visible">
        {PROMO_VIDEOS.map((v, i) => (
          <figure key={v.label} className="relative w-56 shrink-0 overflow-hidden rounded-3xl border border-white/10 bg-[#0d1220]/90 sm:w-auto">
            <video
              ref={(el) => { refs.current[i] = el; }}
              src={v.src} muted loop autoPlay playsInline preload="metadata"
              poster={PROMO_VIDEOS[i].poster}
              onPlay={() => onPlayState(i, false)}
              onPause={() => onPlayState(i, true)}
              aria-label={v.label}
              className="aspect-[9/16] w-full object-cover"
            />
            <figcaption className="absolute bottom-3 left-3 right-3 flex items-end justify-between gap-2">
              <span className="rounded-full bg-black/60 px-2.5 py-1 text-[11px] font-bold text-white">{v.caption}</span>
              <button
                type="button" onClick={() => toggle(i)}
                aria-label={paused[i] ? `Retomar vídeo: ${v.label}` : `Pausar vídeo: ${v.label}`}
                className="rounded-full bg-black/60 p-2.5 text-white"
              >
                {paused[i] ? <Play size={16} /> : <Pause size={16} />}
              </button>
            </figcaption>
          </figure>
        ))}
      </div>
    </section>
  );
}

/** Avaliações de clientes (demonstração, pedidas pelo dono para mostrar
    na vitrine). Não são apresentadas como compras verificadas. */
const DEMO_REVIEWS = [
  { name: "Gabriel", text: "O conjunto vestiu perfeito, caimento pesado e tecido grosso. Chegou rapidinho." },
  { name: "Ana", text: "Qualidade surreal pelo preço, o conjunto é igualzinho ao da foto. Amei!" },
  { name: "Lucas", text: "Comprei o conjunto preto e a entrega foi super rápida. Virou minha peça favorita." },
  { name: "Beatriz", text: "O tecido é grosso e o caimento é ótimo. Já quero outro conjunto!" },
  { name: "Rafael", text: "Atendimento top e o conjunto chegou antes do prazo. Recomendo demais." },
];
function ReviewsSection() {
  return (
    <section className="mt-12" aria-label="O que dizem os clientes">
      <p className="text-xs font-black uppercase tracking-[0.25em] text-sky-400">Avaliações</p>
      <h2 className="font-display mt-1 text-2xl italic text-white sm:text-3xl">O QUE DIZEM OS CLIENTES</h2>
      <p className="mt-1 text-xs font-bold uppercase tracking-[0.2em] text-[var(--dim)]">Avaliações de demonstração</p>
      <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {DEMO_REVIEWS.map((r) => (
          <figure key={r.name} className="rounded-3xl border border-white/10 bg-[#0d1220]/90 p-4">
            <div className="flex gap-0.5" aria-label="5 de 5 estrelas">
              {Array.from({ length: 5 }).map((_, i) => (
                <Star key={i} size={16} className="text-amber-400" fill="currentColor" />
              ))}
            </div>
            <blockquote className="mt-2 text-sm leading-relaxed text-white">“{r.text}”</blockquote>
            <figcaption className="mt-3 text-sm font-black text-sky-300">{r.name}</figcaption>
          </figure>
        ))}
      </div>
    </section>
  );
}

/** Acompanhar pedido: consulta o status pelo código (ex.: IMP-XXXX-0000). */
function TrackOrder() {
  const [code, setCode] = useState("");
  const [result, setResult] = useState<{ code: string; status: string; totalCents: number; items: { name: string; size: string; qty: number }[] } | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const track = useMutation({
    mutationFn: (c: string) => api.getOrderStatus(c),
    onError: (e) => {
      setResult(null);
      setLoading(false);
      const msg = e instanceof Error ? e.message : "";
      setError(/não encontrado|404/i.test(msg) ? "Pedido não encontrado." : "Não foi possível consultar, tente de novo.");
    },
    onSuccess: (data) => {
      setLoading(false);
      if (!data.order) { setResult(null); setError("Pedido não encontrado."); return; }
      setError("");
      setResult({
        code: data.order.code,
        status: orderStatusLabel(data.order),
        totalCents: data.order.totalCents,
        items: data.order.items.map((i) => ({ name: i.name, size: i.size, qty: i.qty })),
      });
    },
  });
  return (
    <section id="acompanhar" className="mt-12 scroll-mt-24 rounded-3xl border border-white/10 bg-[#0d1220]/90 p-5 shadow-lg shadow-black/20" aria-label="Acompanhar pedido">
      <h2 className="font-display text-xl italic text-white">ACOMPANHAR PEDIDO</h2>
      <p className="mt-1 text-sm text-[var(--dim)]">
        Digitou o código do pedido (ex.: IMP-XXXX-0000) e veja o status, o total e as peças.
      </p>
      <form
        className="mt-4 flex flex-col gap-2 sm:flex-row"
        onSubmit={(e) => {
          e.preventDefault();
          const c = code.trim().toUpperCase();
          if (!c) { setError("Digite o código do pedido."); setResult(null); return; }
          setError(""); setResult(null); setLoading(true);
          track.mutate(c);
        }}
      >
        <input
          value={code} onChange={(e) => setCode(e.target.value.toUpperCase())}
          placeholder="IMP-XXXX-0000" aria-label="Código do pedido"
          className={`${inputCls} w-full flex-1 uppercase`}
        />
        <button
          type="submit" disabled={loading}
          className="w-full rounded-xl bg-[var(--accent)] px-6 py-3 text-sm font-black uppercase tracking-wide text-white disabled:opacity-50 sm:w-auto"
        >
          {loading ? "Buscando…" : "Acompanhar"}
        </button>
      </form>
      {error && <p role="alert" className="mt-3 text-sm font-semibold text-red-300">{error}</p>}
      {result && (
        <div className="mt-4 rounded-2xl border border-white/10 bg-white/5 p-4 text-sm">
          <p className="font-black text-white">
            Pedido {result.code} · {result.status} · {formatPrice(result.totalCents)}
          </p>
          {result.items.length > 0 ? (
            <ul className="mt-2 space-y-1 text-[var(--dim)]">
              {result.items.map((i, idx) => (
                <li key={idx} className="text-white">{i.qty}x {i.name} ({i.size})</li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-[var(--dim)]">As peças deste pedido não aparecem aqui — fale com a loja pelo Instagram.</p>
          )}
          <p className="mt-2 text-[var(--dim)]">
            {result.status === "Aprovado"
              ? "Pagamento aprovado! Seu pedido já está sendo preparado para envio."
              : result.status.startsWith("Cancelado") || result.status === "Recusado"
                ? "Este pedido não segue para envio. Se pagou e acha que houve erro, fale com a loja."
                : "Aguardando a confirmação do pagamento. Pagou no Pix? A confirmação aparece em poucos instantes."}
          </p>
        </div>
      )}
    </section>
  );
}

/** Ajuda e informações da loja, em acordeões para a página ficar compacta. */
function HelpSections({ instagramHandle }: { instagramHandle: string }) {
  const itemCls = "rounded-2xl border border-white/10 bg-[#0d1220]/90 px-4 py-3";
  const summaryCls = "cursor-pointer text-sm font-bold text-white";
  const textCls = "mt-2 text-sm leading-relaxed text-[var(--dim)]";
  return (
    <section className="mt-12 space-y-3" aria-label="Ajuda e informações da loja">
      <h2 className="font-display text-2xl italic text-white">AJUDA E <span className="text-sky-400">INFORMAÇÕES</span></h2>

      <details id="faq" className={itemCls} open>
        <summary className={summaryCls}>Dúvidas frequentes (FAQ)</summary>
        <div className={textCls}>
          <p><strong className="text-white">Como escolho o tamanho?</strong> As peças vão de P a GG. Toque em “Guia de medidas” ao lado dos tamanhos para ver a tabela aproximada em cm.</p>
          <p className="mt-2"><strong className="text-white">Como recebo meu pedido?</strong> Enviamos do Rio de Janeiro para o endereço do checkout. O frete é calculado no checkout pelo seu CEP: no RJ, Entrega Padrão R$ 1,30/km (até 15 dias) ou Entrega Premium R$ 1,70/km (até 9 dias); fora do RJ, frete fixo de R$ 30,00 nas duas opções. Você escolhe a opção no checkout.</p>
          <p className="mt-2"><strong className="text-white">Como pago?</strong> No checkout da própria loja: Pix, cartão de crédito em até 12x ou débito. O pagamento é processado pelo Mercado Pago, por trás, sem sair da loja.</p>
          <p className="mt-2"><strong className="text-white">Quanto tempo tenho para pagar no Pix?</strong> 5 minutos a partir do momento em que o QR Code aparece na tela. Acabou o tempo sem pagamento, o pedido é cancelado e a peça volta ao estoque.</p>
          <p className="mt-2"><strong className="text-white">Posso trocar?</strong> Sim, em até 7 dias por arrependimento (CDC), com a peça sem uso e com etiqueta. Troca por tamanho ou defeito também é possível — fale com a loja pelo Instagram {instagramHandle}.</p>
        </div>
      </details>

      <details id="entrega" className={itemCls}>
        <summary className={summaryCls}>Entrega</summary>
        <p className={textCls}>
          Enviamos do Rio de Janeiro para todo o Brasil. O frete é calculado no checkout pelo seu CEP
          e já vem somado ao total do pedido. Você escolhe: no RJ, Entrega Padrão
          R$ 1,30/km (até 15 dias) ou Entrega Premium R$ 1,70/km (até 9 dias); fora do RJ,
          frete fixo de R$ 30,00 nas duas opções. Assim que o pedido
          sai, você acompanha o status pelo código do pedido aqui na loja.
        </p>
      </details>

      <details id="trocas" className={itemCls}>
        <summary className={summaryCls}>Trocas e devoluções</summary>
        <p className={textCls}>
          Você tem 7 dias corridos após o recebimento para desistir da compra (arrependimento, conforme o CDC),
          com a peça sem uso e com a etiqueta. Também trocamos por tamanho ou por defeito. Para trocar ou devolver,
          fale com a loja pelo Instagram {instagramHandle} informando o código do pedido.
        </p>
      </details>

      <details id="pagamento" className={itemCls}>
        <summary className={summaryCls}>Pagamento</summary>
        <p className={textCls}>
          Pix, cartão de crédito em até 12x e cartão de débito, direto no checkout da 2K Imports. O pagamento é
          processado pelo Mercado Pago por trás — seus dados de pagamento não passam pelo servidor da loja.
        </p>
      </details>

      <details id="privacidade" className={itemCls}>
        <summary className={summaryCls}>Privacidade (LGPD)</summary>
        <p className={textCls}>
          Seus dados (nome, e-mail, telefone, CPF e endereço) são usados só para processar o pedido, o pagamento e
          a entrega. Não vendemos nem compartilhamos seus dados com terceiros fora do necessário para cumprir o
          pedido (pagamento via Mercado Pago e envio via Correios/transportadora).
        </p>
      </details>

      <details id="termos" className={itemCls}>
        <summary className={summaryCls}>Termos de compra</summary>
        <p className={textCls}>
          Ao comprar na 2K Imports você confirma que os dados informados estão corretos e que leu as informações de
          entrega, pagamento e trocas desta página. Preços e estoque são os exibidos na vitrine no momento da compra.
          O pedido só é confirmado após a aprovação do pagamento. Em caso de divergência, fale com a loja pelo
          Instagram {instagramHandle}.
        </p>
      </details>
    </section>
  );
}

/**
 * Aba Conjuntos: quadradinhos de cor + carrossel do conjunto escolhido.
 * Escolher uma cor mostra SÓ aquele conjunto: desliza pro lado para ver
 * a foto chapada, o modelo vestindo e um detalhe aproximado do modelo.
 * Preço e estoque são sempre os do backend (produto ligado pela cor);
 * as 5 cores têm produto real no backend; "em breve" só aparece se
 * o produto ainda não existir no banco (ex.: antes do deploy).
 */
function ConjuntosVariants({ products, onAdd, cart, favorites, onToggleFavorite, onView, search, showFavoritesOnly, deepLinkSlug }: {
  products: Product[];
  onAdd: (id: number, size: Size) => boolean;
  cart: CartItem[];
  favorites: number[];
  onToggleFavorite: (productId: number) => void;
  onView: (slug: string) => void;
  search: string;
  showFavoritesOnly: boolean;
  deepLinkSlug?: string | null;
}) {
  // Busca e Favoritos valem aqui também: a lista de cores é filtrada
  // pelo nome do produto e, com "Favoritos" ligado, só cores favoritadas.
  const query = search.trim().toLowerCase();
  const visibleVariants = CONJUNTO_VARIANTS.filter((v) => {
    const p = v.productSlug ? products.find((pp) => pp.slug === v.productSlug) : undefined;
    if (showFavoritesOnly && (!p || !favorites.includes(p.id))) return false;
    if (query && !(p?.name.toLowerCase().includes(query) ?? v.label.toLowerCase().includes(query))) return false;
    return true;
  });
  const initialVariant =
    CONJUNTO_VARIANTS.find((v) => v.productSlug === deepLinkSlug) ??
    visibleVariants[0] ??
    CONJUNTO_VARIANTS[0];
  const [variantId, setVariantId] = useState(initialVariant.id);
  const [slide, setSlide] = useState(0);
  const [size, setSize] = useState<Size | null>(null);
  const [sizeError, setSizeError] = useState(false);
  const [shareFeedback, setShareFeedback] = useState("");
  const [addFeedback, setAddFeedback] = useState("");
  const trackRef = useRef<HTMLDivElement>(null);
  const variant = visibleVariants.find((v) => v.id === variantId) ?? visibleVariants[0] ?? CONJUNTO_VARIANTS[0];
  const product = variant.productSlug ? products.find((p) => p.slug === variant.productSlug) : undefined;
  const soldOut = !product || product.stock <= 0;
  // Quantidade deste conjunto já na sacola (todos os tamanhos): o
  // botão trava quando chega no estoque da peça.
  const inCartQty = product ? cart.reduce((s, i) => (i.productId === product.id ? s + i.qty : s), 0) : 0;
  const atMax = !soldOut && !!product && inCartQty >= product.stock;

  const slides = [
    { label: "Foto do produto", src: variant.flat, zoom: false },
    { label: "Vestindo", src: variant.model, zoom: false },
    { label: "Detalhe do logo", src: variant.model, zoom: true },
  ];

  const goTo = (i: number) => {
    const el = trackRef.current;
    if (!el) return;
    el.scrollTo({ left: i * el.clientWidth, behavior: "smooth" });
  };
  const onScroll = () => {
    const el = trackRef.current;
    if (!el || el.clientWidth === 0) return;
    setSlide(Math.round(el.scrollLeft / el.clientWidth));
  };
  const pickColor = (id: string) => {
    setVariantId(id);
    setSlide(0);
    setSize(null);
    setSizeError(false);
    setShareFeedback("");
    trackRef.current?.scrollTo({ left: 0 });
  };
  const isFavorite = product ? favorites.includes(product.id) : false;

  // "Monte seu look": uma peça de cima (casaco/blusa — as blusas foram
  // movidas para Casacos, migração 0009) + uma calça do catálogo ao vivo,
  // de preferência com estoque. Sem calça, só a peça de cima aparece.
  // O look usa o mesmo tamanho do conjunto; peça esgotada fica de fora.
  const lookBlusa = products.find((p) => p.category === "Casacos" && p.stock > 0)
    ?? products.find((p) => p.category === "Casacos");
  // A parte de baixo é SEMPRE uma calça — nunca um casaco como
  // substituto. Sem calça em estoque, a linha some (sem inventar peça).
  const lookBottom = products.find((p) => p.category === "Calças" && p.stock > 0)
    ?? products.find((p) => p.category === "Calças");
  // Dedupe por id: a mesma peça não aparece duas vezes no look.
  const lookPieces = [lookBlusa, lookBottom]
    .filter((p): p is Product => Boolean(p))
    .filter((p, i, arr) => arr.findIndex((x) => x.id === p.id) === i);
  const addLook = () => {
    if (!product || soldOut) return;
    if (!size) { setSizeError(true); return; }
    onView(product.slug);
    // Cada peça entra respeitando o próprio estoque (onAdd trava no
    // máximo); peça que já está no máximo fica de fora do look.
    if (!onAdd(product.id, size)) setAddFeedback(`Estoque máximo atingido — ${product.stock === 1 ? "só 1 em estoque" : `só ${product.stock} em estoque`} de "${product.name}".`);
    else setAddFeedback("");
    for (const piece of lookPieces) {
      if (piece.stock > 0) onAdd(piece.id, size);
    }
  };

  if (visibleVariants.length === 0) {
    return (
      <p className="py-10 text-[var(--dim)]">
        {showFavoritesOnly
          ? "Você ainda não favoritou nenhum conjunto — toque no coração de um conjunto para guardar aqui."
          : "Nenhum conjunto encontrado com essa busca. Tente outro nome."}
      </p>
    );
  }
  return (
    <section id={product ? `produto-${product.slug}` : "produto-conjuntos"} className="mt-6 scroll-mt-24" aria-label="Conjuntos por cor">
      <p className="text-xs font-black uppercase tracking-[0.25em] text-sky-400">Escolha a cor</p>
      <div className="mt-3 flex flex-wrap gap-3" role="tablist" aria-label="Cores dos conjuntos">
        {visibleVariants.map((v) => (
          <button
            key={v.id} type="button" role="tab" aria-selected={variant.id === v.id}
            onClick={() => pickColor(v.id)}
            title={v.label}
            className={`flex flex-col items-center gap-1.5 ${variant.id === v.id ? "" : "opacity-70"}`}
          >
            <span
              aria-hidden
              className={`block h-10 w-10 rounded-lg border-2 ${variant.id === v.id ? "border-white ring-2 ring-sky-400" : "border-white/30"}`}
              style={{ background: v.swatch }}
            />
            <span className={`text-[11px] font-bold ${variant.id === v.id ? "text-white" : "text-[var(--dim)]"}`}>{v.label}</span>
          </button>
        ))}
      </div>

      <div className="mt-5 overflow-hidden rounded-3xl border border-white/10 bg-[#0d1220]/90 shadow-xl shadow-black/40">
        <p className="border-b border-white/10 px-4 py-2.5 text-center text-xs font-bold uppercase tracking-[0.2em] text-[var(--dim)]">
          Deslize para o lado para ver a peça e o modelo vestindo →
        </p>
        <div
          ref={trackRef} onScroll={onScroll}
          className="flex snap-x snap-mandatory overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          aria-label={`Fotos do conjunto ${variant.label} — deslize para o lado`}
        >
          {slides.map((s, i) => (
            <figure key={s.label} className="relative min-w-full snap-center bg-gradient-to-b from-[#0d1220] to-black">
              <img
                src={s.src} alt={`${s.label} — conjunto Syna World ${variant.label}`}
                // 1ª foto (chapada, original do dono): máxima resolução
                // disponível e carregamento imediato, sem preguiça.
                loading={i === 0 ? "eager" : "lazy"}
                {...(i === 0 ? { fetchPriority: "high" as const } : {})}
                decoding={i === 0 ? "sync" : "async"}
                // Foto inteira, sem corte: object-contain mostra o corpo
                // todo do modelo (antes o object-cover + aspect 4/5 e
                // 16/10 cortava a perna). Só o slide "Detalhe" é um
                // close proposital no logo, no peito da peça.
                className={`h-[540px] w-full sm:h-[600px] ${s.zoom ? "object-cover object-[50%_18%] scale-[1.6]" : "object-contain"}`}
              />
              <figcaption className="absolute bottom-3 left-3 rounded-full bg-black/60 px-2.5 py-1 text-[11px] font-bold uppercase tracking-widest text-white">
                {s.label}
              </figcaption>
              <span className="absolute bottom-3 right-3 rounded-full bg-black/60 px-2.5 py-1 text-[11px] font-bold text-white">
                {i + 1} / {slides.length}
              </span>
            </figure>
          ))}
        </div>
        <div className="flex items-center justify-between gap-3 p-4">
          <button
            type="button" onClick={() => goTo(Math.max(0, slide - 1))} disabled={slide === 0}
            aria-label="Foto anterior"
            className="rounded-full border border-white/20 px-3 py-2 text-sm font-bold text-white disabled:opacity-40"
          >
            ← Anterior
          </button>
          <div className="flex gap-2" aria-label="Escolher foto">
            {slides.map((s, i) => (
              <button
                key={s.label} type="button" onClick={() => goTo(i)} aria-label={`Ver ${s.label}`}
                className={`h-2.5 rounded-full transition-all ${slide === i ? "w-7 bg-white" : "w-2.5 bg-white/30"}`}
              />
            ))}
          </div>
          <button
            type="button" onClick={() => goTo(Math.min(slides.length - 1, slide + 1))} disabled={slide === slides.length - 1}
            aria-label="Próxima foto"
            className="rounded-full border border-white/20 px-3 py-2 text-sm font-bold text-white disabled:opacity-40"
          >
            Próxima →
          </button>
        </div>
        <div className="border-t border-white/10 p-4">
          <h3 className="font-bold leading-snug text-white">Conjunto Syna World — {variant.label}</h3>
          <p className="mt-1 text-sm text-[var(--dim)]">Camiseta + bermuda Syna World. Deslize para ver a peça e o modelo vestindo.</p>
          {product ? (
            <>
              <p className="mt-3 text-xl font-black text-white">{formatPrice(product.priceCents)}</p>
              <p className="mt-1 text-xs font-semibold text-sky-300">Preço único dos conjuntos: ao alterar o preço de um conjunto no painel, os outros conjuntos passam a custar o mesmo valor — exceto o conjunto azul/preto de teste (R$ 1,00).</p>
              <p className="text-sm text-[var(--dim)]">{product.name}{product.stock <= 0 ? " · Esgotado" : product.stock === 1 ? " · Só 1 em estoque" : ` · ${product.stock} em estoque`}{inCartQty > 0 ? ` · ${inCartQty} na sacola` : ""}</p>
              <div className="mt-3 flex gap-2">
                <button
                  type="button" onClick={() => onToggleFavorite(product.id)}
                  aria-pressed={isFavorite} aria-label={isFavorite ? "Remover dos favoritos" : "Adicionar aos favoritos"}
                  className={`flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-sm font-bold ${isFavorite ? "border-red-500/50 bg-red-600/15 text-red-300" : "border-white/20 text-white"}`}
                >
                  <Heart size={16} fill={isFavorite ? "currentColor" : "none"} />
                  {isFavorite ? "Favoritado" : "Favoritar"}
                </button>
                <button
                  type="button"
                  onClick={() => void shareProductLink(product).then((msg) => { if (msg) setShareFeedback(msg); })}
                  aria-label={`Compartilhar ${product.name}`}
                  className="flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl border border-white/20 px-3 py-2 text-sm font-bold text-white"
                >
                  <Share2 size={16} /> {shareFeedback || "Compartilhar"}
                </button>
              </div>
              <SizeSelector size={size} onPick={(s) => { setSize(s); setSizeError(false); }} showError={sizeError} label="Tamanho do conjunto" />
              <SizeGuide />
              <button
                type="button" disabled={soldOut || atMax}
                onClick={() => {
                  if (!size) { setSizeError(true); return; }
                  onView(product.slug);
                  if (!onAdd(product.id, size)) setAddFeedback(`Estoque máximo atingido — ${product.stock === 1 ? "só 1 em estoque" : `só ${product.stock} em estoque`} de "${product.name}".`);
                  else setAddFeedback("");
                }}
                className={`mt-3 w-full rounded-xl py-3 text-sm font-black uppercase tracking-wide ${soldOut || atMax ? "cursor-not-allowed bg-red-600/15 text-red-400" : "bg-[var(--accent)] text-white"}`}
              >
                {soldOut ? "Esgotado" : atMax ? "Estoque máximo atingido" : "Adicionar à sacola"}
              </button>
              {addFeedback && <p role="alert" className="mt-2 text-sm font-bold text-amber-300">{addFeedback}</p>}
              {soldOut && <RestockAlertForm productSlug={product.slug} productName={product.name} />}
              {lookPieces.length > 0 && (
                <div className="mt-4 rounded-2xl border border-white/10 bg-white/5 p-4" aria-label="Monte seu look">
                  <p className="text-sm font-black uppercase tracking-wide text-white">Monte seu look</p>
                  <p className="mt-1 text-xs text-[var(--dim)]">
                    Complete o conjunto com peças do catálogo, no mesmo tamanho escolhido acima.
                  </p>
                  <ul className="mt-3 space-y-2">
                    {lookPieces.map((piece) => (
                      <li key={piece.id} className="flex items-center gap-3 text-sm">
                        <img src={productImage(piece)} alt={piece.name} className="h-10 w-8 rounded-lg object-cover" />
                        <span className="flex-1 font-semibold text-white">{piece.name}</span>
                        <span className="font-bold text-white">{formatPrice(piece.priceCents)}</span>
                        <span className={`text-xs font-bold ${piece.stock > 0 ? "text-emerald-300" : "text-red-300"}`}>
                          {piece.stock > 0 ? (piece.stock === 1 ? "só 1 em estoque" : "em estoque") : "esgotado"}
                        </span>
                      </li>
                    ))}
                  </ul>
                  <button
                    type="button" disabled={soldOut || atMax} onClick={addLook}
                    className={`mt-3 w-full rounded-xl py-3 text-sm font-black uppercase tracking-wide ${soldOut || atMax ? "cursor-not-allowed bg-white/5 text-[var(--dim)]" : "border border-sky-400/60 bg-sky-400/10 text-sky-300"}`}
                  >
                    {atMax ? "Estoque máximo atingido" : "Adicionar look"}
                  </button>
                  {addFeedback && <p role="alert" className="mt-2 text-sm font-bold text-amber-300">{addFeedback}</p>}
                  {lookPieces.some((p) => p.stock <= 0) && (
                    <p className="mt-2 text-xs text-[var(--dim)]">Só entram na sacola as peças com estoque; as esgotadas ficam de fora do look.</p>
                  )}
                </div>
              )}
            </>
          ) : (
            <>
              <p className="mt-3 text-xl font-black text-white">Em breve</p>
              <p className="text-sm text-[var(--dim)]">Preço e estoque desta cor ainda serão definidos pelo dono da loja.</p>
              <button
                type="button" disabled
                className="mt-3 w-full cursor-not-allowed rounded-xl bg-red-600/15 py-3 text-sm font-black uppercase tracking-wide text-red-400"
              >
                Em breve
              </button>
            </>
          )}
        </div>
      </div>
    </section>
  );
}

function ProductCard({ product, onAdd, inCartQty, isFavorite, onToggleFavorite, onView }: {
  product: Product;
  onAdd: (id: number, size: Size) => boolean;
  inCartQty: number;
  isFavorite: boolean;
  onToggleFavorite: () => void;
  onView: () => void;
}) {
  const [size, setSize] = useState<Size | null>(null);
  const [sizeError, setSizeError] = useState(false);
  const [shareFeedback, setShareFeedback] = useState("");
  const [addFeedback, setAddFeedback] = useState("");
  const soldOut = product.stock <= 0;
  // Trava no estoque: com 1 em estoque e 1 já na sacola, o botão
  // vira "Estoque máximo atingido" em vez de somar de novo.
  const atMax = !soldOut && inCartQty >= product.stock;
  // Óculos / Lupas não têm grade P–GG: tamanho único, sem seletor.
  const isGlasses = product.category === "Óculos";
  const grayscale = product.slug.endsWith("cinza-preto") || product.slug.endsWith("preta-branca") || product.slug.endsWith("preto-cinza");
  return (
    <article id={`produto-${product.slug}`} className="group flex h-full flex-col overflow-hidden rounded-3xl border border-white/10 bg-[#0d1220]/90 shadow-lg shadow-black/30 transition duration-300 hover:-translate-y-1 hover:border-sky-400/40 hover:shadow-xl hover:shadow-blue-900/30">
      <div className="relative overflow-hidden">
        <img
          src={productImage(product)} alt={product.name} loading="lazy"
          onClick={onView}
          // Óculos: foto larga só do produto — object-contain com
          // padding e fundo branco, sem corte e sem zoom, para o
          // óculos inteiro aparecer. Roupas continuam object-cover.
          className={isGlasses
            ? `aspect-[16/10] w-full cursor-pointer bg-white object-contain p-3 ${soldOut ? "opacity-80" : ""}`
            : `aspect-[4/5] w-full cursor-pointer object-cover transition duration-500 group-hover:scale-[1.04] ${soldOut ? "opacity-80" : ""} ${grayscale ? "saturate-[0.35]" : ""}`}
        />
        {soldOut && (
          <span className="absolute left-3 top-3 -rotate-3 rounded-md bg-red-600 px-3 py-1 text-xs font-black uppercase tracking-widest text-white shadow-lg shadow-red-900/50">
            Esgotado
          </span>
        )}
        {!soldOut && product.stock <= 2 && (
          <span className="absolute left-3 top-3 rounded-md bg-amber-500 px-3 py-1 text-xs font-black uppercase tracking-widest text-black shadow-lg">
            Últimas unidades
          </span>
        )}
        <button
          type="button" onClick={onToggleFavorite} aria-pressed={isFavorite}
          aria-label={isFavorite ? `Remover ${product.name} dos favoritos` : `Adicionar ${product.name} aos favoritos`}
          className="absolute right-3 top-3 rounded-full bg-black/60 p-2.5 text-white"
        >
          <Heart size={18} fill={isFavorite ? "#f87171" : "none"} className={isFavorite ? "text-red-400" : ""} />
        </button>
        <span className="absolute bottom-3 left-3 rounded-full bg-black/60 px-2.5 py-1 text-[11px] font-bold uppercase tracking-widest text-white">
          {product.category}
        </span>
      </div>
      <div className="flex flex-1 flex-col p-4">
        <h3 className="min-h-11 font-bold leading-snug text-white">{product.name}</h3>
        <p className="mt-1 line-clamp-2 min-h-10 text-sm text-[var(--dim)]">{product.description}</p>
        <p className="mt-3 text-xl font-black text-white">{formatPrice(product.priceCents)}</p>
        {!soldOut && product.stock === 1 && (
          <p className="mt-1 text-xs font-bold text-amber-300">Só 1 em estoque{inCartQty > 0 ? " · já está na sua sacola" : ""}</p>
        )}
        {!soldOut && product.stock > 1 && inCartQty > 0 && (
          <p className="mt-1 text-xs font-bold text-sky-300">{inCartQty} na sacola · {product.stock} em estoque</p>
        )}
        <div className="mt-auto pt-1">
        {isGlasses ? (
          <p className="mt-3 rounded-lg border border-white/15 bg-white/5 px-3 py-2.5 text-sm font-bold text-white">
            Tamanho único
          </p>
        ) : (
          <>
            <SizeSelector size={size} onPick={(s) => { setSize(s); setSizeError(false); }} showError={sizeError} label={`Tamanho de ${product.name}`} />
            <SizeGuide />
          </>
        )}
        <button
          type="button" disabled={soldOut || atMax}
          onClick={() => {
            if (!isGlasses && !size) { setSizeError(true); return; }
            onView();
            if (!onAdd(product.id, isGlasses ? "Único" : size as Size)) setAddFeedback(`Estoque máximo atingido — ${product.stock === 1 ? "só 1 em estoque" : `só ${product.stock} em estoque`}.`);
            else setAddFeedback("");
          }}
          className={`mt-3 w-full rounded-xl py-3 text-sm font-black uppercase tracking-wide transition ${soldOut || atMax ? "cursor-not-allowed bg-red-600/15 text-red-400" : "bg-[var(--accent)] text-white shadow-md shadow-blue-900/40 hover:bg-blue-600"}`}
        >
          {soldOut ? "Esgotado" : atMax ? "Estoque máximo atingido" : "Adicionar à sacola"}
        </button>
        {addFeedback && <p role="alert" className="mt-2 text-sm font-bold text-amber-300">{addFeedback}</p>}
        {soldOut && <RestockAlertForm productSlug={product.slug} productName={product.name} />}
        <button
          type="button"
          onClick={() => void shareProductLink(product).then((msg) => { if (msg) setShareFeedback(msg); })}
          aria-label={`Compartilhar ${product.name}`}
          className="mt-2 flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-white/20 py-2 text-sm font-bold text-white transition hover:border-sky-400/60 hover:text-sky-300"
        >
          <Share2 size={16} /> {shareFeedback || "Compartilhar"}
        </button>
        </div>
      </div>
    </article>
  );
}

// ---------- Checkout próprio da 2K Imports (Mercado Pago por trás) ----------

type MpSecureField = {
  mount: (containerId: string) => MpSecureField;
  unmount: () => void;
  on: (event: string, fn: (data: Record<string, unknown>) => void) => MpSecureField;
  update: (props: Record<string, unknown>) => void;
};
type MpInstance = {
  fields: {
    create: (type: string, opts: Record<string, unknown>) => MpSecureField;
    createCardToken: (data: Record<string, string>) => Promise<{ id: string }>;
  };
};

declare global {
  interface Window {
    MercadoPago?: new (key: string, opts?: { locale?: string }) => MpInstance;
  }
}

let mpScriptPromise: Promise<void> | null = null;
function loadMercadoPago(): Promise<void> {
  if (window.MercadoPago) return Promise.resolve();
  mpScriptPromise ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://sdk.mercadopago.com/js/v2";
    script.onload = () => resolve();
    script.onerror = () => {
      // Não cachear a falha: a próxima tentativa tenta carregar de novo.
      mpScriptPromise = null;
      script.remove();
      reject(new Error("Não foi possível carregar o SDK do Mercado Pago (https://sdk.mercadopago.com/js/v2). Confira sua conexão e tente de novo."));
    };
    document.head.appendChild(script);
  });
  return mpScriptPromise;
}

/**
 * O cliente nunca vê o erro técnico do Mercado Pago (message/cause/código):
 * na tela vai só a mensagem amigável de pagamento não aprovado. O erro real
 * continua gravado no pedido e visível para o dono no painel da loja, e
 * também vai para o console do navegador para diagnóstico.
 */
const FRIENDLY_PAYMENT_ERROR =
  "Pagamento não aprovado. Confira os dados do cartão e tente de novo, ou escolha outra forma de pagamento, como o Pix. Nenhum valor foi cobrado.";
const FRIENDLY_CHECKOUT_ERROR =
  "Não foi possível concluir o pagamento agora. Confira os dados e tente de novo, ou escolha outra forma de pagamento.";

/** Só mensagens amigáveis de validação chegam à tela; o resto vira genérico. */
function friendlyCheckoutError(error: unknown): string {
  const message = error instanceof Error ? error.message : "";
  const friendlyPrefixes = [
    "Confira", "Sua sacola", "Pagamento não aprovado", "Não foi possível concluir",
    "Cartão não reconhecido", "Os campos seguros", "Só ",
  ];
  if (friendlyPrefixes.some((prefix) => message.startsWith(prefix))) return message;
  // Avisos do servidor que ajudam o cliente e não expõem nada técnico.
  if (message.includes("está esgotado") || message.includes("em estoque") || message.includes("sem preço definido") || message.includes("não existe mais")) {
    return message;
  }
  return FRIENDLY_CHECKOUT_ERROR;
}

/**
 * Erro exato do Mercado Pago, só para o console (diagnóstico). O MP.js
 * rejeita createCardToken/getPaymentMethods com um objeto
 * { message, cause: [{ code, description }] } — não é um Error.
 */
function describePaymentError(error: unknown, fallback: string): string {
  if (typeof error === "string" && error.trim()) return error;
  // Os campos seguros rejeitam com uma lista de erros de validação.
  if (Array.isArray(error) && error.length > 0) {
    return error.map((item) => describePaymentError(item, fallback)).join(" | ");
  }
  if (error && typeof error === "object") {
    const record = error as Record<string, unknown>;
    const parts: string[] = [];
    if (typeof record.message === "string" && record.message.trim()) parts.push(record.message.trim());
    else if (error instanceof Error && error.message.trim()) parts.push(error.message.trim());
    const causes = Array.isArray(record.cause) ? record.cause : record.cause ? [record.cause] : [];
    for (const cause of causes) {
      if (cause && typeof cause === "object") {
        const c = cause as Record<string, unknown>;
        const code = c.code !== undefined ? String(c.code) : "";
        const description = typeof c.description === "string" ? c.description : "";
        if (code || description) parts.push(`cause ${code}${code && description ? ": " : ""}${description}`.trim());
      } else if (cause) {
        parts.push(`cause: ${String(cause)}`);
      }
    }
    if (typeof record.error === "string" && record.error.trim() && !parts.includes(record.error.trim())) {
      parts.push(record.error.trim());
    }
    if (record.status !== undefined && record.status !== null) parts.push(`status ${String(record.status)}`);
    if (parts.length > 0) return parts.join(" | ");
    try {
      const raw = JSON.stringify(error);
      if (raw && raw !== "{}") return raw;
    } catch { /* cai no fallback */ }
  }
  return fallback;
}

/**
 * Por que campos seguros: dentro do app da Muse a página da loja não roda
 * num endereço https:// comum, e o createCardToken de campos comuns do
 * MercadoPago.js recusa tokenizar fora de HTTPS ("SSL certificate is
 * required to operate"). Nos campos seguros (Secure Fields), número,
 * validade e CVV são digitados em iframes hospedados pelo Mercado Pago em
 * HTTPS — o dado do cartão nem passa pela página da loja — e a tokenização
 * não depende do endereço da página. Se os campos seguros não carregarem
 * (rede/webview), o checkout cai para campos comuns tokenizando direto na
 * API HTTPS do Mercado Pago com a chave pública: o dado vai do navegador
 * do cliente para o Mercado Pago, nunca para o servidor da loja.
 */
type CardMethodInfo = {
  id: string;
  issuerId?: string;
  paymentTypeId?: string;
  settings?: { card_number?: unknown; security_code?: unknown }[];
};

async function fetchCardMethod(bin: string): Promise<CardMethodInfo> {
  const url = `https://api.mercadopago.com/v1/payment_methods/search?public_key=${MP_PUBLIC_KEY}&locale=pt-BR&marketplace=NONE&status=active&bins=${encodeURIComponent(bin)}&processing_mode=aggregator`;
  let data: { results?: Record<string, unknown>[] } | null = null;
  try {
    const response = await fetch(url);
    data = (await response.json().catch(() => null)) as { results?: Record<string, unknown>[] } | null;
    if (!response.ok) {
      console.error("Mercado Pago recusou a identificação do cartão:", describePaymentError(data, `HTTP ${response.status}`));
      throw new Error(FRIENDLY_PAYMENT_ERROR);
    }
  } catch (e) {
    if (e instanceof Error && e.message === FRIENDLY_PAYMENT_ERROR) throw e;
    console.error("Busca do método de pagamento falhou:", describePaymentError(e, "sem detalhe retornado pelo Mercado Pago."));
    throw new Error(FRIENDLY_PAYMENT_ERROR);
  }
  const found = data?.results?.[0];
  if (!found || typeof found.id !== "string") {
    throw new Error("Cartão não reconhecido. Confira o número do cartão e tente de novo.");
  }
  const issuer = found.issuer as { id?: number } | undefined;
  return {
    id: found.id,
    issuerId: issuer?.id !== undefined ? String(issuer.id) : undefined,
    paymentTypeId: typeof found.payment_type_id === "string" ? found.payment_type_id : undefined,
    settings: Array.isArray(found.settings) ? (found.settings as CardMethodInfo["settings"]) : undefined,
  };
}

/** Tokenização reserva (campos comuns): direto na API HTTPS do Mercado Pago. */
async function tokenizeCardDirect(data: {
  cardNumber: string; cardholderName: string; expirationMonth: string;
  expirationYear: string; securityCode: string; cpf: string;
}): Promise<string> {
  let body: { id?: string } | null = null;
  let tokenId = "";
  try {
    const response = await fetch(
      `https://api.mercadopago.com/v1/card_tokens?public_key=${MP_PUBLIC_KEY}&locale=pt-BR`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          card_number: data.cardNumber,
          expiration_month: Number(data.expirationMonth),
          expiration_year: Number(data.expirationYear),
          security_code: data.securityCode,
          cardholder: {
            name: data.cardholderName,
            identification: { type: "CPF", number: data.cpf },
          },
        }),
      },
    );
    body = (await response.json().catch(() => null)) as { id?: string } | null;
    if (!response.ok || !body?.id) {
      console.error("Mercado Pago recusou a tokenização do cartão:", describePaymentError(body, `HTTP ${response.status}`));
      throw new Error(FRIENDLY_PAYMENT_ERROR);
    }
    tokenId = body.id;
  } catch (e) {
    if (e instanceof Error && e.message === FRIENDLY_PAYMENT_ERROR) throw e;
    console.error("Tokenização direta do cartão falhou:", describePaymentError(e, "sem detalhe retornado pelo Mercado Pago."));
    throw new Error(FRIENDLY_PAYMENT_ERROR);
  }
  return tokenId;
}

const UF_NAMES: Record<string, string> = {
  AC: "Acre", AL: "Alagoas", AP: "Amapá", AM: "Amazonas", BA: "Bahia",
  CE: "Ceará", DF: "Distrito Federal", ES: "Espírito Santo", GO: "Goiás",
  MA: "Maranhão", MT: "Mato Grosso", MS: "Mato Grosso do Sul", MG: "Minas Gerais",
  PA: "Pará", PB: "Paraíba", PR: "Paraná", PE: "Pernambuco", PI: "Piauí",
  RJ: "Rio de Janeiro", RN: "Rio Grande do Norte", RS: "Rio Grande do Sul",
  RO: "Rondônia", RR: "Roraima", SC: "Santa Catarina", SP: "São Paulo",
  SE: "Sergipe", TO: "Tocantins",
};

const inputCls = "w-full rounded-xl border border-white/15 bg-white/5 px-3.5 py-3 text-base text-white placeholder:text-[var(--dim)] outline-none focus:border-sky-400";
const labelCls = "mb-1.5 block text-sm font-bold text-white";

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div><span className={labelCls}>{label}</span>{children}</div>;
}

function Checkout({ lines, totalCents, settings, customer, onBack, onDone }: {
  lines: { item: CartItem; product: Product }[];
  totalCents: number;
  settings: StoreSettings;
  // Cliente logado: nome, e-mail e telefone já vêm preenchidos.
  customer?: Customer | null;
  onBack: () => void;
  // onDone recebe também o QR Code Pix da resposta do createOrder
  // (quando o Mercado Pago devolveu), para a tela de confirmação
  // mostrar o QR na hora, sem depender só do polling do pedido.
  onDone: (code: string, email?: string, pix?: { qr: string; copyPaste: string } | null) => void;
}) {
  const [method, setMethod] = useState<PayMethod>("pix");
  const [form, setForm] = useState({
    name: "", email: "", phone: "", cpf: "",
    cep: "", street: "", number: "", complement: "", district: "", city: "", state: "",
    cardNumber: "", cardName: "", cardExpiry: "", cardCvv: "", installments: 1,
  });
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  // Cliente logado: preenche nome, e-mail e telefone da conta (só os
  // campos ainda vazios — o que o cliente já digitou não é apagado).
  useEffect(() => {
    if (!customer) return;
    setForm((f) => ({
      ...f,
      name: f.name || customer.name,
      email: f.email || customer.email,
      phone: f.phone || maskPhone(customer.phone),
    }));
  }, [customer]);
  const [stateName, setStateName] = useState("");
  const [cepStatus, setCepStatus] = useState<"idle" | "loading" | "found" | "notfound" | "error">("idle");
  const cepAbort = useRef<AbortController | null>(null);
  const cepFetched = useRef("");
  // Frete (duas zonas, pela UF do CEP): no RJ por km (Padrão R$ 1,30/km
  // até 15 dias; Premium R$ 1,70/km até 9 dias); fora do RJ, frete fixo
  // de R$ 30,00 nas duas opções. Calculado pelo servidor ao digitar o
  // CEP completo. O valor aqui é só a prévia — o total cobrado é
  // recalculado no servidor em createOrder, então o cliente não consegue
  // alterar o frete. Sem CEP válido, não há frete nem total.
  const [freight, setFreight] = useState<FreightQuote | null>(null);
  const [freightStatus, setFreightStatus] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [freightError, setFreightError] = useState("");
  const freightFetched = useRef("");
  const [deliveryOption, setDeliveryOption] = useState<DeliveryOptionId>("padrao");
  const chosenFreight = freight?.options?.find((o) => o.id === deliveryOption) ?? freight?.options?.[0];
  const freightCents = freight?.freeShipping ? 0 : (chosenFreight?.freightCents ?? 0);
  const grandTotalCents = totalCents + freightCents;
  useEffect(() => {
    const digits = onlyDigits(form.cep);
    if (digits.length !== 8) { setFreight(null); setFreightStatus("idle"); setFreightError(""); freightFetched.current = ""; return; }
    if (freightFetched.current === `${digits}:${totalCents}`) return;
    freightFetched.current = `${digits}:${totalCents}`;
    setFreightStatus("loading");
    setFreightError("");
    let cancelled = false;
    void api.calcFreight(digits, totalCents)
      .then((q) => { if (!cancelled) { setFreight(q); setFreightStatus("ready"); } })
      .catch((e: unknown) => {
        if (cancelled) return;
        setFreight(null); setFreightStatus("error");
        setFreightError(e instanceof Error ? e.message : "Não foi possível calcular o frete para esse CEP.");
      });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.cep, totalCents]);
  const numberRef = useRef<HTMLInputElement>(null);
  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm((f) => ({ ...f, [key]: key === "installments" ? Number(e.target.value) : e.target.value }));

  // Cartão: campos seguros do Mercado Pago (iframes HTTPS dele). Se não
  // carregarem dentro do app, cai para campos comuns + tokenização direta
  // na API HTTPS do Mercado Pago — nunca pelo servidor da loja.
  const [cardMode, setCardMode] = useState<"loading" | "secure" | "plain">("loading");
  const [focusedField, setFocusedField] = useState("");
  const mpRef = useRef<MpInstance | null>(null);
  const secureFieldsRef = useRef<Record<string, MpSecureField>>({});
  const secureReadyRef = useRef<Set<string>>(new Set());
  const cardInfoRef = useRef<CardMethodInfo | null>(null);
  const cardInfoErrorRef = useRef("");
  const lastBinRef = useRef("");
  const methodRef = useRef(method);
  methodRef.current = method;

  useEffect(() => {
    if (method === "pix" || cardMode === "plain") return;
    if (secureFieldsRef.current.cardNumber) return;
    let cancelled = false;
    const fallbackToPlain = (reason: unknown) => {
      console.error("Campos seguros do Mercado Pago não carregaram; usando campos comuns:", reason);
      for (const field of Object.values(secureFieldsRef.current)) {
        try { field.unmount(); } catch { /* já desmontado */ }
      }
      secureFieldsRef.current = {};
      if (!cancelled) setCardMode("plain");
    };
    const timeout = window.setTimeout(() => {
      if (secureReadyRef.current.size < 3) fallbackToPlain(new Error("tempo esgotado aguardando os campos seguros"));
    }, 8000);
    void (async () => {
      try {
        await loadMercadoPago();
        if (cancelled) return;
        if (!window.MercadoPago) throw new Error("SDK do Mercado Pago carregou, mas window.MercadoPago não está disponível.");
        const mp = mpRef.current ?? new window.MercadoPago(MP_PUBLIC_KEY, { locale: "pt-BR" });
        mpRef.current = mp;
        const style = {
          fontSize: "16px",
          fontFamily: "Archivo, Arial, sans-serif",
          color: "#ffffff",
          placeholderColor: "#9aa3b2",
        };
        const defs: { type: string; container: string; placeholder: string; srLabel: string }[] = [
          { type: "cardNumber", container: "mp-secure-card-number", placeholder: "0000 0000 0000 0000", srLabel: "Número do cartão" },
          { type: "expirationDate", container: "mp-secure-expiration-date", placeholder: "MM/AA", srLabel: "Validade do cartão" },
          { type: "securityCode", container: "mp-secure-security-code", placeholder: "123", srLabel: "Código de segurança do cartão" },
        ];
        for (const def of defs) {
          const field = mp.fields.create(def.type, { placeholder: def.placeholder, style, srLabel: def.srLabel });
          field.on("ready", () => {
            secureReadyRef.current.add(def.type);
            if (secureReadyRef.current.size >= 3) {
              window.clearTimeout(timeout);
              setCardMode("secure");
            }
          });
          field.on("error", (data) => {
            if (secureReadyRef.current.size < 3) fallbackToPlain(data);
            else console.error(`Erro no campo seguro ${def.type}:`, data);
          });
          field.on("focus", () => setFocusedField(def.type));
          field.on("blur", () => setFocusedField(""));
          if (def.type === "cardNumber") {
            field.on("binChange", (data) => {
              const bin = typeof data.bin === "string" ? data.bin.replace(/\D/g, "").slice(0, 8) : "";
              if (bin.length < 6) { cardInfoRef.current = null; lastBinRef.current = ""; return; }
              if (bin === lastBinRef.current) return;
              lastBinRef.current = bin;
              void fetchCardMethod(bin)
                .then((info) => {
                  cardInfoRef.current = info;
                  cardInfoErrorRef.current = "";
                  const settings = info.settings?.[0];
                  if (settings?.card_number) secureFieldsRef.current.cardNumber?.update({ settings: settings.card_number });
                  if (settings?.security_code) secureFieldsRef.current.securityCode?.update({ settings: settings.security_code });
                  // A aba acompanha o tipo real do cartão digitado.
                  if (info.paymentTypeId === "debit_card" && methodRef.current === "credit") setMethod("debit");
                  if (info.paymentTypeId === "credit_card" && methodRef.current === "debit") setMethod("credit");
                })
                .catch((e: unknown) => {
                  cardInfoRef.current = null;
                  cardInfoErrorRef.current = e instanceof Error ? e.message : FRIENDLY_PAYMENT_ERROR;
                  console.error("Identificação do cartão pelo BIN falhou:", describePaymentError(e, "sem detalhe retornado pelo Mercado Pago."));
                });
            });
          }
          field.mount(def.container);
          secureFieldsRef.current[def.type] = field;
        }
      } catch (e) {
        if (!cancelled) fallbackToPlain(e);
      }
    })();
    return () => { cancelled = true; window.clearTimeout(timeout); };
  }, [method, cardMode]);

  // Desmonta os campos seguros ao sair do checkout.
  useEffect(() => () => {
    for (const field of Object.values(secureFieldsRef.current)) {
      try { field.unmount(); } catch { /* já desmontado */ }
    }
    secureFieldsRef.current = {};
  }, []);

  /**
   * CEP completo (8 dígitos) busca o endereço no ViaCEP e preenche rua,
   * bairro, cidade, UF e estado. Os campos continuam editáveis: o
   * preenchimento só acontece na busca, nunca trava nem sobrescreve depois.
   * CEP genérico de cidade vem sem rua/bairro — aí esses campos ficam
   * como estão para o cliente completar na mão.
   */
  async function lookupCep(rawCep: string) {
    const digits = onlyDigits(rawCep);
    if (digits.length !== 8 || cepFetched.current === digits) return;
    cepFetched.current = digits;
    cepAbort.current?.abort();
    const controller = new AbortController();
    cepAbort.current = controller;
    setCepStatus("loading");
    try {
      const response = await fetch(`https://viacep.com.br/ws/${digits}/json/`, { signal: controller.signal });
      if (!response.ok) throw new Error(`ViaCEP respondeu HTTP ${response.status}`);
      const data = (await response.json()) as {
        erro?: boolean | string; logradouro?: string; bairro?: string;
        localidade?: string; uf?: string; estado?: string;
      };
      if (data.erro) { setCepStatus("notfound"); return; }
      setForm((f) => ({
        ...f,
        street: data.logradouro?.trim() ? data.logradouro.trim() : f.street,
        district: data.bairro?.trim() ? data.bairro.trim() : f.district,
        city: data.localidade?.trim() ? data.localidade.trim() : f.city,
        state: data.uf?.trim() ? data.uf.trim().toUpperCase() : f.state,
      }));
      if (data.estado?.trim()) setStateName(data.estado.trim());
      else if (data.uf?.trim()) setStateName(UF_NAMES[data.uf.trim().toUpperCase()] ?? "");
      setCepStatus("found");
      // Endereço pronto: o próximo passo do cliente é o número da casa.
      if (data.logradouro?.trim()) numberRef.current?.focus();
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return;
      console.error("Busca de CEP falhou:", e);
      cepFetched.current = "";
      setCepStatus("error");
    }
  }

  function onCepChange(e: React.ChangeEvent<HTMLInputElement>) {
    const masked = maskCep(e.target.value);
    setForm((f) => ({ ...f, cep: masked }));
    if (onlyDigits(masked).length === 8) void lookupCep(masked);
    else { cepFetched.current = ""; setCepStatus("idle"); }
  }

  const createOrder = useMutation({
    mutationFn: (args: Parameters<typeof api.createOrder>[0]) => api.createOrder(args),
    onError: (e) => { console.error("createOrder falhou:", e); setError(friendlyCheckoutError(e)); setSubmitting(false); },
    onSuccess: (data) => {
      // Pagamento já recusado pelo Mercado Pago: não abre a tela de
      // "aguardando" — mostra o erro no checkout, sem criar limbo.
      if (data.paymentStatus === "rejected") {
        setError(data.friendlyError || "Pagamento não aprovado. Tente de novo no Pix, ou pague com cartão.");
        setSubmitting(false);
        return;
      }
      // QR Code Pix veio na resposta do createOrder: repassa para a
      // confirmação mostrar na hora (o polling continua como reforço).
      const pix = data.pixQrBase64 || data.pixCopyPaste
        ? { qr: data.pixQrBase64 ?? "", copyPaste: data.pixCopyPaste ?? "" }
        : null;
      onDone(data.code, form.email, pix);
    },
  });

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    if (lines.length === 0) { setError("Sua sacola está vazia."); return; }
    // Última checagem no cliente antes de criar o pedido: o estoque
    // pode ter mudado desde que a peça entrou na sacola (a sacola
    // salva no navegador é antiga). O servidor revalida de qualquer
    // forma e é ele quem decide — isto só evita o cliente preencher
    // tudo para descobrir no fim.
    {
      const totalByProduct = new Map<number, number>();
      for (const { item } of lines) totalByProduct.set(item.productId, (totalByProduct.get(item.productId) ?? 0) + item.qty);
      const over = [...totalByProduct.entries()]
        .map(([id, qty]) => ({ product: lines.find((l) => l.item.productId === id)?.product, qty }))
        .find(({ product, qty }) => product && qty > product.stock);
      if (over?.product) {
        const p = over.product;
        setError(p.stock <= 0 ? `"${p.name}" está esgotado.` : `Só ${p.stock} ${p.stock === 1 ? "unidade" : "unidades"} em estoque de "${p.name}" — ajuste a quantidade na sacola.`);
        return;
      }
    }
    if (!isValidEmail(form.email)) { setError("Confira o e-mail: parece incompleto."); return; }
    const phoneDigits = onlyDigits(form.phone);
    if (phoneDigits.length < 10 || phoneDigits.length > 11) { setError("Confira o telefone/WhatsApp: são 10 ou 11 números (DDD + número)."); return; }
    if (onlyDigits(form.cep).length !== 8) { setError("Confira o CEP: são 8 números."); return; }
    // Frete: sem a cotação do servidor não dá para fechar o pedido —
    // o total cobrado inclui o frete, e só o servidor calcula o valor.
    if (freightStatus === "loading") { setError("Calculando o frete pelo seu CEP… aguarde um instante e tente de novo."); return; }
    if (freightStatus !== "ready" || !freight) { setError(freightError || "Não foi possível calcular o frete para esse CEP. Confira o CEP e tente de novo."); return; }
    if (!isValidCpf(form.cpf)) { setError("Confira o CPF: número inválido."); return; }
    setSubmitting(true);
    try {
      let payment: { method: PayMethod; cardToken?: string; paymentMethodId?: string; issuerId?: string; installments: number } =
        { method, installments: 1 };
      if (method !== "pix") {
        let info: CardMethodInfo;
        let cardToken: string;
        if (cardMode === "plain") {
          // Reserva: campos comuns, tokenização direto na API HTTPS do
          // Mercado Pago (o dado não passa pelo servidor da loja).
          const digits = onlyDigits(form.cardNumber);
          const [mm = "", yy = ""] = form.cardExpiry.split("/").map((part) => part.trim());
          if (digits.length < 13 || !mm || !yy || form.cardCvv.length < 3) {
            throw new Error("Confira número, validade e código de segurança do cartão.");
          }
          if (Number(mm) < 1 || Number(mm) > 12 || yy.length !== 2) {
            throw new Error("Confira a validade do cartão no formato MM/AA (mês/ano).");
          }
          info = await fetchCardMethod(digits.slice(0, 8));
          cardToken = await tokenizeCardDirect({
            cardNumber: digits,
            cardholderName: form.cardName || form.name,
            expirationMonth: mm.padStart(2, "0"),
            expirationYear: `20${yy}`,
            securityCode: form.cardCvv,
            cpf: onlyDigits(form.cpf),
          });
        } else {
          // Campos seguros: número, validade e CVV vivem nos iframes HTTPS
          // do Mercado Pago; aqui só vão nome do titular e CPF.
          if (cardMode !== "secure" || !mpRef.current) {
            throw new Error("Os campos seguros do cartão ainda estão carregando. Aguarde um instante e tente de novo.");
          }
          if (!cardInfoRef.current) {
            throw new Error(cardInfoErrorRef.current || "Confira o número do cartão e tente de novo.");
          }
          info = cardInfoRef.current;
          let token: { id: string };
          try {
            token = await mpRef.current.fields.createCardToken({
              cardholderName: form.cardName || form.name,
              identificationType: "CPF",
              identificationNumber: onlyDigits(form.cpf),
            });
          } catch (e) {
            console.error("Mercado Pago fields.createCardToken falhou:", describePaymentError(e, "sem detalhe retornado pelo Mercado Pago."));
            throw new Error(FRIENDLY_PAYMENT_ERROR);
          }
          if (!token?.id) {
            console.error("Mercado Pago fields.createCardToken sem id:", describePaymentError(token, "resposta vazia do Mercado Pago."));
            throw new Error(FRIENDLY_PAYMENT_ERROR);
          }
          cardToken = token.id;
        }
        const finalMethod: PayMethod = info.paymentTypeId === "debit_card" ? "debit"
          : info.paymentTypeId === "credit_card" ? "credit" : method;
        payment = {
          method: finalMethod,
          cardToken,
          paymentMethodId: info.id,
          issuerId: info.issuerId,
          installments: finalMethod === "credit" ? form.installments : 1,
        };
      }
      createOrder.mutate({
        items: lines.map(({ item }) => ({ productId: item.productId, size: item.size, qty: item.qty })),
        customer: { name: form.name, email: form.email, phone: form.phone, cpf: form.cpf },
        address: {
          cep: form.cep, street: form.street, number: form.number,
          complement: form.complement || undefined, district: form.district,
          city: form.city, state: form.state.toUpperCase(),
        },
        payment,
        delivery: { option: deliveryOption },
      });
    } catch (e) {
      console.error("Checkout falhou:", e);
      setError(friendlyCheckoutError(e));
      setSubmitting(false);
    }
  }

  const methods: { id: PayMethod; label: string; hint: string; icon: React.ReactNode }[] = [
    { id: "pix", label: "Pix", hint: "QR Code na hora, 5 minutos para pagar", icon: <QrCode size={20} /> },
    { id: "credit", label: "Crédito", hint: "Parcele em até 12x no cartão", icon: <CreditCard size={20} /> },
    { id: "debit", label: "Débito", hint: "Débito direto na conta", icon: <Landmark size={20} /> },
  ];

  return (
    <section className="py-8">
      <button type="button" onClick={onBack} className="flex items-center gap-2 text-sm font-bold text-[var(--dim)]">
        <ArrowLeft size={16} /> Voltar para a loja
      </button>
      <h2 className="font-display mt-4 text-3xl italic text-white sm:text-4xl">
        CHECKOUT <span className="text-sky-400">2K IMPORTS</span>
      </h2>
      <p className="mt-2 flex items-center gap-2 text-sm text-[var(--dim)]">
        <Lock size={14} className="text-sky-400" />
        Você paga aqui, sem sair da loja. O Mercado Pago processa o pagamento por trás.
      </p>

      <form onSubmit={submit} className="mt-8 grid gap-8 lg:grid-cols-[1fr_380px]">
        <div className="space-y-8">
          <fieldset className="rounded-3xl border border-white/10 bg-[#0d1220]/90 p-5">
            <legend className="font-display px-2 text-base italic text-white">1 · SEUS DADOS</legend>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Nome completo"><input aria-label="Nome completo" required autoComplete="name" className={inputCls} value={form.name} onChange={set("name")} placeholder="Seu nome" /></Field>
              <div>
                <Field label="E-mail"><input aria-label="E-mail" required type="email" autoComplete="email" className={inputCls} value={form.email} onChange={set("email")} placeholder="voce@email.com" /></Field>
                <p className="mt-1.5 flex items-center gap-1.5 text-xs font-semibold text-[var(--dim)]">
                  <Mail size={13} className="text-blue-400" /> É para esse e-mail que mandamos a confirmação do pedido.
                </p>
              </div>
              <div>
                <Field label="WhatsApp / telefone"><input aria-label="WhatsApp ou telefone" required autoComplete="tel" inputMode="tel" className={inputCls} value={form.phone} onChange={(e) => setForm((f) => ({ ...f, phone: maskPhone(e.target.value) }))} placeholder="(21) 99999-9999" /></Field>
                <p className="mt-1.5 flex items-center gap-1.5 text-xs font-semibold text-[var(--dim)]">
                  <MessageCircle size={13} className="text-emerald-400" /> Usamos esse número só para contato sobre a entrega, se precisar.
                </p>
              </div>
              <Field label="CPF"><input aria-label="CPF" required inputMode="numeric" className={inputCls} value={form.cpf} onChange={(e) => setForm((f) => ({ ...f, cpf: maskCpf(e.target.value) }))} placeholder="000.000.000-00" /></Field>
            </div>
          </fieldset>

          <fieldset className="rounded-3xl border border-white/10 bg-[#0d1220]/90 p-5">
            <legend className="font-display px-2 text-base italic text-white">2 · ENDEREÇO DE ENTREGA</legend>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Field label="CEP">
                  <input aria-label="CEP" required inputMode="numeric" autoComplete="postal-code" className={inputCls}
                    value={form.cep} onChange={onCepChange} onBlur={() => void lookupCep(form.cep)} placeholder="00000-000" />
                </Field>
                {cepStatus === "loading" && (
                  <p role="status" className="mt-1.5 flex items-center gap-1.5 text-xs font-semibold text-sky-300">
                    <Loader2 size={13} className="animate-spin" /> Buscando endereço pelo CEP…
                  </p>
                )}
                {cepStatus === "found" && (
                  <p role="status" className="mt-1.5 text-xs font-semibold text-emerald-300">
                    Endereço preenchido pelo CEP — confira e ajuste o que precisar.
                  </p>
                )}
                {cepStatus === "notfound" && (
                  <p role="status" className="mt-1.5 text-xs font-semibold text-amber-300">
                    CEP não encontrado. Confira os números ou preencha o endereço na mão.
                  </p>
                )}
                {cepStatus === "error" && (
                  <p role="status" className="mt-1.5 text-xs font-semibold text-amber-300">
                    Não foi possível buscar o CEP agora. Preencha o endereço na mão.
                  </p>
                )}
              </div>
              <Field label="Rua / avenida"><input aria-label="Rua ou avenida" required autoComplete="street-address" className={inputCls} value={form.street} onChange={set("street")} placeholder="Nome da rua" /></Field>
              <Field label="Número"><input ref={numberRef} aria-label="Número" required className={inputCls} value={form.number} onChange={set("number")} placeholder="123" /></Field>
              <Field label="Complemento (opcional)"><input aria-label="Complemento" className={inputCls} value={form.complement} onChange={set("complement")} placeholder="Casa, apto, bloco…" /></Field>
              <Field label="Bairro"><input aria-label="Bairro" required className={inputCls} value={form.district} onChange={set("district")} placeholder="Seu bairro" /></Field>
              <Field label="Cidade"><input aria-label="Cidade" required autoComplete="address-level2" className={inputCls} value={form.city} onChange={set("city")} placeholder="Cidade" /></Field>
              <div className="grid grid-cols-[84px_1fr] gap-3">
                <Field label="UF">
                  <input aria-label="UF" required maxLength={2} autoComplete="address-level1" className={`${inputCls} uppercase`}
                    value={form.state} placeholder="RJ"
                    onChange={(e) => {
                      const uf = e.target.value.toUpperCase().replace(/[^A-Z]/g, "");
                      setForm((f) => ({ ...f, state: uf }));
                      setStateName(UF_NAMES[uf] ?? "");
                    }} />
                </Field>
                <Field label="Estado">
                  <input aria-label="Estado" readOnly className={`${inputCls} opacity-70`} value={stateName}
                    placeholder="Preenchido pela UF" title="O estado vem da UF digitada" />
                </Field>
              </div>
            </div>
          </fieldset>

          <fieldset className="rounded-3xl border border-white/10 bg-[#0d1220]/90 p-5">
            <legend className="font-display px-2 text-base italic text-white">3 · PAGAMENTO</legend>
            <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Forma de pagamento">
              {methods.map((m) => (
                <button
                  key={m.id} type="button" role="radio" aria-checked={method === m.id}
                  onClick={() => setMethod(m.id)}
                  className={`rounded-2xl border p-3 text-left ${method === m.id ? "border-sky-400 bg-sky-400/10 text-white" : "border-white/15 text-[var(--dim)]"}`}
                >
                  <span className={method === m.id ? "text-sky-400" : ""}>{m.icon}</span>
                  <span className="mt-1 block font-black">{m.label}</span>
                  <span className="mt-0.5 hidden text-xs sm:block">{m.hint}</span>
                </button>
              ))}
            </div>

            {method === "pix" && (
              <p className="mt-4 rounded-2xl bg-white/5 p-4 text-sm text-[var(--dim)]">
                Ao confirmar, o QR Code Pix abre aqui mesmo, na cara da 2K Imports, e fica aberto na tela.
                A <strong className="text-white">contagem regressiva de 5 minutos</strong> só começa quando o
                QR Code e o código copia e cola aparecerem na tela — antes disso não conta nada.
                Se o tempo acabar sem pagamento, o pedido é cancelado e o produto volta ao estoque.
                Se desistir, dá para cancelar a compra na própria tela do Pix.
                Pagou, a confirmação aparece na tela e vai para o seu e-mail.
              </p>
            )}
            {/* Campos do cartão ficam montados (ocultos no Pix) para os
                iframes seguros do Mercado Pago não perderem o digitado. */}
            <div className={method === "pix" ? "hidden" : "mt-4 grid gap-4 sm:grid-cols-2"} aria-hidden={method === "pix"}>
              {cardMode === "plain" ? (
                <Field label="Número do cartão">
                  <input aria-label="Número do cartão" required={method !== "pix"} inputMode="numeric" autoComplete="cc-number" className={inputCls}
                    value={form.cardNumber} onChange={(e) => setForm((f) => ({ ...f, cardNumber: maskCard(e.target.value) }))}
                    placeholder="0000 0000 0000 0000" />
                </Field>
              ) : (
                <Field label="Número do cartão">
                  <div id="mp-secure-card-number" aria-label="Número do cartão"
                    className={`h-[50px] w-full overflow-hidden rounded-xl border bg-white/5 px-3.5 ${focusedField === "cardNumber" ? "border-sky-400" : "border-white/15"}`} />
                </Field>
              )}
              <Field label="Nome impresso no cartão">
                <input aria-label="Nome impresso no cartão" required={method !== "pix"} autoComplete="cc-name" className={inputCls} value={form.cardName} onChange={set("cardName")} placeholder="COMO ESTÁ NO CARTÃO" />
              </Field>
              {cardMode === "plain" ? (
                <Field label="Validade (MM/AA)">
                  <input aria-label="Validade do cartão" required={method !== "pix"} inputMode="numeric" autoComplete="cc-exp" maxLength={5} className={inputCls}
                    value={form.cardExpiry}
                    onChange={(e) => setForm((f) => ({
                      ...f,
                      cardExpiry: maskExpiry(e.target.value, e.target.value.length < f.cardExpiry.length),
                    }))}
                    placeholder="MM/AA" />
                </Field>
              ) : (
                <Field label="Validade (MM/AA)">
                  <div id="mp-secure-expiration-date" aria-label="Validade do cartão"
                    className={`h-[50px] w-full overflow-hidden rounded-xl border bg-white/5 px-3.5 ${focusedField === "expirationDate" ? "border-sky-400" : "border-white/15"}`} />
                </Field>
              )}
              {cardMode === "plain" ? (
                <Field label="Código de segurança (CVV)">
                  <input aria-label="Código de segurança do cartão" required={method !== "pix"} inputMode="numeric" autoComplete="cc-csc" maxLength={4} className={inputCls} value={form.cardCvv} onChange={set("cardCvv")} placeholder="123" />
                </Field>
              ) : (
                <Field label="Código de segurança (CVV)">
                  <div id="mp-secure-security-code" aria-label="Código de segurança do cartão"
                    className={`h-[50px] w-full overflow-hidden rounded-xl border bg-white/5 px-3.5 ${focusedField === "securityCode" ? "border-sky-400" : "border-white/15"}`} />
                </Field>
              )}
              {method === "credit" && (
                <Field label="Parcelas">
                  <select aria-label="Parcelas" className={`${inputCls} [&>option]:bg-[#0d1220]`} value={form.installments} onChange={set("installments")}>
                    {Array.from({ length: 12 }).map((_, i) => (
                      <option key={i + 1} value={i + 1}>
                        {i + 1}x de {grandTotalCents > 0 ? formatPrice(Math.round(grandTotalCents / (i + 1))) : "R$ 0,00"}
                      </option>
                    ))}
                  </select>
                </Field>
              )}
              {cardMode === "loading" && (
                <p role="status" className="flex items-center gap-2 text-xs font-semibold text-sky-300 sm:col-span-2">
                  <Loader2 size={13} className="animate-spin" /> Carregando os campos seguros do Mercado Pago…
                </p>
              )}
              <p className="flex items-start gap-2 text-xs text-[var(--dim)] sm:col-span-2">
                <ShieldCheck size={15} className="mt-0.5 shrink-0 text-sky-400" />
                {cardMode === "plain"
                  ? "Os dados do cartão vão direto do seu navegador para o Mercado Pago, em conexão criptografada (HTTPS). A 2K Imports nunca vê nem guarda o número do seu cartão."
                  : "Número, validade e CVV são digitados nos campos seguros do Mercado Pago, em conexão criptografada (HTTPS): o dado do cartão nem passa pela página da 2K Imports, que nunca vê nem guarda o seu cartão."}
                {" "}O pagamento tem 5 minutos para ser aprovado; aprovado, a confirmação aparece na tela
                e vai para o seu e-mail. Sem aprovação nesse prazo, o pedido é cancelado e o produto volta ao estoque.
              </p>
            </div>
          </fieldset>
        </div>

        <aside className="h-fit rounded-3xl border border-white/10 bg-[#0d1220]/90 p-5 lg:sticky lg:top-24">
          <h3 className="font-display text-base italic text-white">RESUMO DO PEDIDO</h3>
          {lines.length === 0 ? (
            <p className="mt-3 text-sm text-[var(--dim)]">
              Sua sacola está vazia.
            </p>
          ) : (
            <ul className="mt-3 space-y-3">
              {lines.map(({ item, product }) => (
                <li key={`${item.productId}-${item.size}`} className="flex items-center gap-3 text-sm">
                  <img src={productImage(product)} alt={product.name} className="h-12 w-10 rounded-lg object-cover" />
                  <span className="flex-1 text-white">{item.qty}x {product.name} <span className="text-[var(--dim)]">({item.size})</span></span>
                  <span className="font-bold text-white">{formatPrice(product.priceCents * item.qty)}</span>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-4 space-y-2 border-t border-white/10 pt-4 text-sm font-semibold text-white">
            <div className="flex items-center justify-between"><span>Produtos</span><span>{formatPrice(totalCents)}</span></div>
            {/* Opções de entrega: o cliente escolhe Padrão ou Premium.
                O preço de cada uma já vem do servidor, por CEP. */}
            {freightStatus === "loading" && (
              <p role="status" className="flex items-center gap-2 text-sky-300"><Loader2 size={14} className="animate-spin" /> Calculando o frete pelo seu CEP…</p>
            )}
            {freightStatus === "ready" && freight?.options && (
              <div className="space-y-2" role="radiogroup" aria-label="Opção de entrega">
                {freight.options.map((o) => (
                  <button
                    key={o.id} type="button" role="radio" aria-checked={deliveryOption === o.id}
                    onClick={() => setDeliveryOption(o.id)}
                    className={`flex w-full items-center justify-between gap-2 rounded-2xl border p-3 text-left ${deliveryOption === o.id ? "border-sky-400 bg-sky-400/10" : "border-white/15"}`}
                  >
                    <span>
                      <span className="block font-black">{o.label} <span className="font-semibold text-[var(--dim)]">({o.detail})</span></span>
                      <span className="mt-0.5 block text-xs font-semibold text-[var(--dim)]">
                        {o.flatRate
                          ? `Frete fixo para fora do RJ · até ${o.days} dias`
                          : `${o.distanceKm.toLocaleString("pt-BR")} km · ${(o.rateCentsPerKm / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}/km · até ${o.days} dias`}
                      </span>
                    </span>
                    <span className="shrink-0 font-black">{freight.freeShipping ? "Grátis" : formatPrice(o.freightCents)}</span>
                  </button>
                ))}
              </div>
            )}
            {freightStatus === "idle" && (
              <p className="text-xs font-semibold text-[var(--dim)]">Frete: digite o CEP no endereço para ver as opções — no RJ, Padrão R$ 1,30/km (até 15 dias) ou Premium R$ 1,70/km (até 9 dias); fora do RJ, frete fixo de R$ 30,00 nas duas opções. Enviado do RJ.</p>
            )}
            {freight?.freeShipping && (
              <p className="text-xs font-semibold text-emerald-300">Frete grátis — pedido acima do valor mínimo configurado.</p>
            )}
            {freightStatus === "error" && freightError && (
              <p role="alert" className="text-xs font-semibold text-amber-300">{freightError}</p>
            )}
          </div>
          <div className="mt-2 flex items-center justify-between border-t border-white/10 pt-4 text-lg font-black text-white">
            <span>Total</span><span>{formatPrice(grandTotalCents)}</span>
          </div>
          <p className="mt-3 flex items-start gap-2 text-xs text-[var(--dim)]">
            <Truck size={14} className="mt-0.5 shrink-0 text-sky-400" />
            <span>
              {settings.shippingNote || DEFAULT_SHIPPING_NOTE}
              {/* Frete grátis acima de: vale quando o dono configurar um valor no painel. */}
            </span>
          </p>
          {error && <p role="alert" className="mt-3 whitespace-pre-wrap break-words rounded-xl bg-red-600/15 p-3 text-sm font-semibold text-red-300">{error}</p>}
          <button
            type="submit" disabled={submitting || lines.length === 0}
            className="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl bg-[var(--accent)] py-4 text-base font-black uppercase tracking-wide text-white disabled:cursor-not-allowed disabled:opacity-40"
          >
            {submitting ? <><Loader2 className="animate-spin" size={18} /> Processando…</> : method === "pix" ? "Gerar Pix e fechar pedido" : "Pagar agora"}
          </button>
          <p className="mt-3 text-center text-xs text-[var(--dim)]">
            Pagamento processado pelo Mercado Pago · Pix, crédito e débito
          </p>
        </aside>
      </form>
    </section>
  );
}

function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

function Countdown({ remainingMs }: { remainingMs: number }) {
  const urgent = remainingMs <= 60_000;
  return (
    <div aria-live="off">
      <p className={`font-display text-5xl italic tabular-nums ${urgent ? "text-red-400" : "text-white"}`}>
        {formatCountdown(remainingMs)}
      </p>
      <div className="mx-auto mt-3 h-2 w-full max-w-xs overflow-hidden rounded-full bg-white/10" aria-hidden>
        <div
          className={`h-full rounded-full transition-[width] duration-500 ${urgent ? "bg-red-500" : "bg-sky-400"}`}
          style={{ width: `${Math.min(100, Math.max(0, (remainingMs / (5 * 60 * 1000)) * 100))}%` }}
        />
      </div>
    </div>
  );
}

const PAYMENT_WINDOW_MS = 5 * 60 * 1000;

function Confirmation({ code, onBack, initialPix }: { code: string; onBack: () => void; initialPix?: { qr: string; copyPaste: string } | null }) {
  const queryClient = useQueryClient();
  // E-mail usado no pedido (guardado no checkout): é a prova que o
  // servidor exige para cancelar/expirar sem o token do dono.
  const orderEmail = useMemo(() => {
    try { return localStorage.getItem(`imports-order-email-${code}`); } catch { return null; }
  }, [code]);
  const [copied, setCopied] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  // QR Code e copia e cola travados assim que aparecem pela primeira vez:
  // nenhuma oscilação do polling (erro de rede, dado momentaneamente vazio)
  // consegue tirar o QR Code da tela enquanto o pagamento aguarda.
  // initialPix: o QR que veio na resposta do createOrder — já começa
  // travado, sem depender do primeiro polling.
  const [pixLatch, setPixLatch] = useState<{ qr: string; copyPaste: string; totalCents: number } | null>(() =>
    initialPix && (initialPix.qr || initialPix.copyPaste) ? { qr: initialPix.qr, copyPaste: initialPix.copyPaste, totalCents: 0 } : null,
  );
  // QR Code não apareceu: depois de 45s sem QR, mostra erro com saída
  // (verificar de novo / cancelar) em vez de girar para sempre.
  const [qrTimedOut, setQrTimedOut] = useState(false);
  const [qrRetry, setQrRetry] = useState(0);
  // Pix: instante em que o QR Code e o copia e cola apareceram nesta tela.
  // É daí que a contagem de 5 minutos corre — nunca da criação do pedido
  // nem do tempo de geração do QR Code.
  const [pixShownAt, setPixShownAt] = useState<number | null>(null);
  const expireAttemptAt = useRef(0);
  const query = useQuery({
    queryKey: ["order", code],
    queryFn: () => api.getOrderStatus(code),
    refetchInterval: (q) => {
      const order = q.state.data?.order;
      const status = order?.paymentStatus;
      if (status === "approved" || status === "rejected") return false;
      // Cancelado por expiração ainda pode virar aprovado se o cliente
      // pagou no limite do prazo: continua conferindo por mais 2 minutos.
      if (status === "cancelled") {
        const expires = order?.paymentExpiresAt ? new Date(order.paymentExpiresAt).getTime() : 0;
        return Date.now() < expires + 2 * 60 * 1000 ? 4000 : false;
      }
      return 2000;
    },
  });
  const order = query.data?.order;
  // Erro ao consultar (rede ou pedido inexistente): mostra o erro com
  // botão de tentar de novo, o código e o caminho para acompanhar.
  const orderError = query.isError || (!query.isPending && !!query.data && !query.data.order);
  const status = order?.paymentStatus ?? "processando";
  const isPix = order?.paymentMethod === "pix" || pixLatch !== null;
  // QR Code e copia e cola prontos para aparecer na tela (dado atual do
  // polling ou o que já foi travado na primeira exibição). Basta UM dos
  // dois: se o Mercado Pago devolver só a imagem ou só o código, mostra
  // o que veio — antes, exigir os dois travava a tela se um faltasse.
  const pixQr = order?.pixQrBase64 ?? pixLatch?.qr;
  const pixCopyPaste = order?.pixCopyPaste ?? pixLatch?.copyPaste;
  const pixReady = Boolean(isPix && (pixQr || pixCopyPaste));
  const waiting = status !== "approved" && status !== "rejected" && status !== "cancelled";

  useEffect(() => {
    if (order?.paymentMethod === "pix" && (order.pixQrBase64 || order.pixCopyPaste) && !pixLatch) {
      setPixLatch({ qr: order.pixQrBase64 ?? "", copyPaste: order.pixCopyPaste ?? "", totalCents: order.totalCents });
    }
  }, [order, pixLatch]);

  // QR Code não apareceu em 45s: marca o timeout (a tela mostra o erro
  // com saída). Limpa se o QR chegar depois.
  useEffect(() => {
    if (!isPix || pixReady) { setQrTimedOut(false); return; }
    const t = window.setTimeout(() => setQrTimedOut(true), 45000);
    return () => window.clearTimeout(t);
  }, [isPix, pixReady, qrRetry]);

  // Primeira exibição do QR Code + copia e cola: marca o início da
  // contagem (guardado para recarregar a página não reiniciar o prazo).
  useEffect(() => {
    if (!pixReady || pixShownAt !== null) return;
    let start = Date.now();
    try {
      const key = `imports-pix-shown-${code}`;
      const stored = Number(localStorage.getItem(key));
      if (Number.isFinite(stored) && stored > 0) start = stored;
      else localStorage.setItem(key, String(start));
    } catch { /* localStorage indisponível: contagem vale nesta tela */ }
    setPixShownAt(start);
    setNow(Date.now());
  }, [pixReady, pixShownAt, code]);

  const expiresAtMs = order?.paymentExpiresAt
    ? new Date(order.paymentExpiresAt).getTime()
    : order && !isPix
      ? new Date(order.createdAt).getTime() + PAYMENT_WINDOW_MS
      : null;
  // Pix antes do QR Code aparecer: contagem parada nos 5:00, sem fechar.
  // Pix com QR na tela: 5 minutos completos a partir da exibição.
  // Cartão: prazo gravado na criação do pedido.
  const remainingMs = isPix
    ? pixShownAt === null
      ? PAYMENT_WINDOW_MS
      : Math.max(0, pixShownAt + PAYMENT_WINDOW_MS - now)
    : expiresAtMs === null
      ? PAYMENT_WINDOW_MS
      : Math.max(0, expiresAtMs - now);
  const locallyExpired = waiting && isPix && pixShownAt !== null && remainingMs <= 0;
  // "Tempo esgotado" só vem do servidor (status cancelado_expirado):
  // a contagem local expirar não prova que o pedido expirou no servidor.
  const expired = order?.status === "cancelado_expirado";

  // Relógio da contagem regressiva (5 minutos para Pix, crédito e débito).
  useEffect(() => {
    if (!waiting) return;
    const timer = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, [waiting]);

  // Sem nenhum fechamento automático do QR Code: ele fica fixo na tela de
  // confirmação enquanto aguarda, e só sai quando o pagamento aprova,
  // recusa ou os 5 minutos acabam (a tela troca para o resultado).

  // Tempo esgotado sem aprovação: cancela o pedido e devolve o estoque.
  // (O agente também monitora o Mercado Pago e faz o mesmo; esta chamada
  // garante o fechamento mesmo se o monitoramento atrasar.)
  const expire = useMutation({
    mutationFn: () => api.expireOrder(code, orderEmail ?? undefined),
    onSuccess: () => {
      void query.refetch();
      void queryClient.invalidateQueries({ queryKey: ["store"] });
    },
  });
  useEffect(() => {
    if (!waiting || !order || remainingMs > 0) return;
    // Pix só expira depois que o QR Code apareceu e os 5 minutos dele
    // acabaram; antes disso, nunca fecha nem cancela.
    if (isPix && (!pixReady || pixShownAt === null)) return;
    if (Date.now() - expireAttemptAt.current < 5000) return;
    expireAttemptAt.current = Date.now();
    expire.mutate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waiting, order, remainingMs, isPix, pixReady, pixShownAt]);

  // Estoque da vitrine reflete aprovação/cancelamento sem recarregar.
  useEffect(() => {
    if (status === "approved" || status === "cancelled" || status === "rejected") {
      void queryClient.invalidateQueries({ queryKey: ["store"] });
    }
  }, [status, queryClient]);

  const copyPix = () => {
    void navigator.clipboard?.writeText(pixCopyPaste ?? "");
    setCopied(true);
  };

  // Cliente desistiu enquanto aguardava o Pix: cancela a compra, o produto
  // volta ao estoque e o pagamento pendente é cancelado no Mercado Pago.
  const [confirmingCancel, setConfirmingCancel] = useState(false);
  const [cancelError, setCancelError] = useState("");
  const cancelOrder = useMutation({
    mutationFn: () => api.cancelOrder(code, orderEmail ?? undefined),
    onError: (e) => {
      console.error("cancelOrder falhou:", e);
      setCancelError("Não foi possível cancelar agora. Tente de novo em instantes.");
    },
    onSuccess: () => {
      setConfirmingCancel(false);
      void query.refetch();
      void queryClient.invalidateQueries({ queryKey: ["store"] });
    },
  });
  const cancelButton = (
    <div className="mt-5">
      {confirmingCancel ? (
        <div className="rounded-2xl border border-red-500/30 bg-red-600/10 p-4">
          <p className="text-sm font-semibold text-white">
            Cancelar esta compra? O pedido é cancelado, nenhum valor é cobrado e o produto volta ao estoque.
          </p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button
              type="button" disabled={cancelOrder.isPending}
              onClick={() => { setCancelError(""); cancelOrder.mutate(); }}
              className="flex items-center justify-center gap-2 rounded-xl bg-red-600 py-3 text-sm font-black uppercase tracking-wide text-white disabled:opacity-50"
            >
              {cancelOrder.isPending ? <><Loader2 className="animate-spin" size={16} /> Cancelando…</> : "Sim, cancelar"}
            </button>
            <button
              type="button" disabled={cancelOrder.isPending}
              onClick={() => setConfirmingCancel(false)}
              className="rounded-xl border border-white/25 py-3 text-sm font-black uppercase tracking-wide text-white disabled:opacity-50"
            >
              Continuar pagando
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button" onClick={() => { setCancelError(""); setConfirmingCancel(true); }}
          className="w-full rounded-2xl border border-red-500/40 py-3.5 font-black uppercase tracking-wide text-red-300"
        >
          Cancelar compra
        </button>
      )}
      {cancelError && <p role="alert" className="mt-2 text-sm font-semibold text-red-300">{cancelError}</p>}
    </div>
  );

  if (orderError) {
    return (
      <section className="mx-auto max-w-xl py-10 text-center">
        <X size={56} className="mx-auto text-red-400" />
        <h2 className="font-display mt-4 text-3xl italic text-white">NÃO FOI POSSÍVEL ABRIR O PEDIDO</h2>
        <p className="mt-2 text-[var(--dim)]">
          Pedido <strong className="text-white">{code}</strong> — não conseguimos consultar o status agora.
          Pode ser a conexão, ou o pedido ainda está sendo criado.
        </p>
        <div className="mx-auto mt-6 flex max-w-sm flex-col gap-2">
          <button
            type="button" onClick={() => void query.refetch()}
            className="w-full rounded-2xl bg-[var(--accent)] py-3.5 font-black uppercase tracking-wide text-white"
          >
            Tentar de novo
          </button>
          <button type="button" onClick={onBack} className="w-full rounded-2xl border border-white/20 py-3.5 font-bold text-white">
            Voltar para a loja e acompanhar o pedido
          </button>
        </div>
        <p className="mt-4 text-sm text-[var(--dim)]">
          Na loja, use a seção "Acompanhar pedido" com o código {code}.
        </p>
      </section>
    );
  }

  return (
    <section className="mx-auto max-w-xl py-10 text-center">
      {status === "approved" ? (
        <>
          <BadgeCheck size={56} className="mx-auto text-emerald-400" />
          <h2 className="font-display mt-4 text-3xl italic text-white">PAGAMENTO APROVADO!</h2>
          <p className="mt-2 text-[var(--dim)]">
            Pedido <strong className="text-white">{code}</strong>
            {order ? <> · {formatPrice(order.totalCents)}</> : null} confirmado
            {isPix ? " no Pix" : order?.paymentMethod === "credit" ? " no cartão de crédito" : " no cartão de débito"}.
            A 2K Imports já vai preparar seu envio.
            {order && typeof order.freightCents === "number" && (
              <span className="mt-1 block text-sm">
                Produtos {formatPrice(order.totalCents - order.freightCents)} · Frete{" "}
                {order.freightCents === 0 ? "grátis" : formatPrice(order.freightCents)}
                {order.deliveryOption === "premium" ? " (Entrega Premium, até 9 dias)" : " (Entrega Padrão, até 15 dias)"}
                {order.distanceKm ? ` · ${order.distanceKm.toLocaleString("pt-BR")} km` : ""}.
              </span>
            )}
          </p>
          <p className="mx-auto mt-4 flex w-fit items-center gap-2 rounded-full bg-blue-500/15 px-4 py-2 text-sm font-bold text-blue-300">
            <Mail size={16} />
            {order?.emailNotified
              ? "E-mail de confirmação enviado para o seu e-mail."
              : "E-mail de confirmação a caminho do seu e-mail."}
          </p>
        </>
      ) : status === "rejected" ? (
        <>
          <X size={56} className="mx-auto text-red-400" />
          <h2 className="font-display mt-4 text-3xl italic text-white">PAGAMENTO NÃO APROVADO</h2>
          <p className="mt-2 text-[var(--dim)]">
            Pedido <strong className="text-white">{code}</strong> — nenhum valor foi cobrado e o produto voltou ao estoque.
            {isPix ? "O Pix não foi aprovado. Tente de novo no Pix, ou pague com cartão." : "Confira os dados do cartão e tente de novo, ou pague no Pix."}
          </p>
        </>
      ) : status === "cancelled" || locallyExpired ? (
        <>
          <Clock size={56} className="mx-auto text-red-400" />
          <h2 className="font-display mt-4 text-3xl italic text-white">
            {order?.status === "cancelado_cliente" ? "COMPRA CANCELADA" : expired ? "TEMPO ESGOTADO" : "PEDIDO CANCELADO"}
          </h2>
          <p className="mt-2 text-[var(--dim)]">
            {order?.status === "cancelado_cliente"
              ? <>Você cancelou a compra do pedido <strong className="text-white">{code}</strong> — nenhum valor foi cobrado e o produto voltou ao estoque. Quando quiser, é só comprar de novo na loja.</>
              : expired
                ? <>Os 5 minutos acabaram sem a confirmação do pagamento. O pedido <strong className="text-white">{code}</strong> foi cancelado, nenhum valor foi cobrado e o produto voltou ao estoque.</>
                : <>Pedido <strong className="text-white">{code}</strong> cancelado — nenhum valor foi cobrado e o produto voltou ao estoque.</>}
          </p>
          {order?.status !== "cancelado_cliente" && (
            <p className="mt-2 text-sm text-[var(--dim)]">Se você pagou no limite do prazo, a confirmação ainda pode aparecer aqui e no seu e-mail.</p>
          )}
        </>
      ) : (
        <>
          {pixReady ? (
            // QR Code fixo na própria tela de confirmação — não é uma aba
            // nem um modal, então nada consegue fechá-lo sozinho. Ele fica
            // aqui, estável, até aprovar ou os 5 minutos acabarem.
            // Imagem e copia e cola são independentes: mostra o que veio
            // (se o Mercado Pago devolver só um dos dois, o outro some
            // sem travar a tela).
            <div className="rounded-3xl border border-white/15 bg-[#0a0f1c] p-6">
              <h2 className="font-display text-3xl italic text-white">PAGUE COM <span className="text-sky-400">PIX</span></h2>
              <p className="mt-2 text-[var(--dim)]">
                Pedido <strong className="text-white">{code}</strong> · {formatPrice(order?.totalCents ?? pixLatch?.totalCents ?? 0)}
              </p>
              {order && typeof order.freightCents === "number" && order.freightCents > 0 && (
                <p className="mt-1 text-sm text-[var(--dim)]">
                  Produtos {formatPrice(order.totalCents - order.freightCents)} + Frete {formatPrice(order.freightCents)}
                  {order.deliveryOption === "premium" ? " (Entrega Premium, até 9 dias)" : " (Entrega Padrão, até 15 dias)"} · já incluído no total.
                </p>
              )}
              <div className="mt-5">
                <p className="text-xs font-black uppercase tracking-[0.25em] text-[var(--dim)]">Tempo para pagar</p>
                <div className="mt-1"><Countdown remainingMs={remainingMs} /></div>
              </div>
              {pixQr && (
                <div className="mx-auto mt-5 w-fit max-w-full rounded-3xl bg-white p-4">
                  <img src={`data:image/png;base64,${pixQr}`} alt="QR Code Pix do pedido" className="h-56 w-56 max-w-full" />
                </div>
              )}
              <p className="mt-4 text-sm text-[var(--dim)]">Escaneie com o app do seu banco ou copie o código Pix.</p>
              {pixCopyPaste && (
                <>
                  <p className="mt-3 break-all rounded-xl bg-white/5 p-3 text-left text-xs leading-relaxed text-[var(--dim)]">
                    {pixCopyPaste}
                  </p>
                  <button
                    type="button" onClick={copyPix}
                    className="mt-3 w-full rounded-2xl bg-[var(--accent)] py-3.5 font-black uppercase tracking-wide text-white"
                  >
                    {copied ? "Código copiado!" : "Copiar código Pix"}
                  </button>
                </>
              )}
              <p className="mt-4 flex items-start justify-center gap-2 text-xs text-[var(--dim)]">
                <Clock size={14} className="mt-0.5 shrink-0 text-sky-400" />
                Este QR Code fica aberto aqui até o pagamento ser confirmado ou os 5 minutos acabarem.
                Se o tempo acabar sem pagamento, o pedido é cancelado e o produto volta ao estoque.
                Pagou, a confirmação aparece nesta tela e vai para o e-mail cadastrado.
              </p>
              {cancelButton}
            </div>
          ) : (
            <>
              <Loader2 size={48} className="mx-auto animate-spin text-sky-400" />
              <h2 className="font-display mt-4 text-3xl italic text-white">
                {isPix ? "GERANDO QR CODE PIX…" : "CONFIRMANDO PAGAMENTO…"}
              </h2>
              <p className="mt-2 text-[var(--dim)]">
                Pedido <strong className="text-white">{code}</strong>
                {order ? <> · {formatPrice(order.totalCents)}</> : null}
                {isPix
                  ? " — só um instante, o QR Code abre aqui assim que o Mercado Pago gerar."
                  : " — só um instante, estamos confirmando com o Mercado Pago."}
              </p>
              {isPix ? (
                // Sem contagem enquanto o QR Code não aparece: os 5 minutos
                // só começam com o QR Code e o copia e cola na tela.
                <>
                  <p className="mx-auto mt-6 max-w-sm text-sm text-[var(--dim)]">
                    A contagem regressiva de <strong className="text-white">5 minutos</strong> só começa quando o
                    QR Code e o código copia e cola aparecerem aqui. Antes disso, nada conta e nada fecha.
                  </p>
                  {order && typeof order.freightCents === "number" && order.freightCents > 0 && (
                    <p className="mx-auto mt-2 max-w-sm text-sm text-[var(--dim)]">
                      Total {formatPrice(order.totalCents)} = Produtos {formatPrice(order.totalCents - order.freightCents)} + Frete {formatPrice(order.freightCents)}
                      {order.deliveryOption === "premium" ? " (Entrega Premium, até 9 dias)" : " (Entrega Padrão, até 15 dias)"} — o frete já está incluído no valor a pagar.
                    </p>
                  )}
                  {qrTimedOut && (
                    <div className="mx-auto mt-6 max-w-sm rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-left">
                      <p className="font-bold text-white">O QR Code não apareceu</p>
                      <p className="mt-1 text-sm text-[var(--dim)]">
                        O Mercado Pago não devolveu o QR Code deste pedido. Nenhum valor foi cobrado.
                        Tente verificar de novo ou cancele e refaça o pedido.
                      </p>
                      <div className="mt-3 grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => { setQrTimedOut(false); setQrRetry((r) => r + 1); void query.refetch(); }}
                          className="rounded-xl bg-[var(--accent)] py-3 text-sm font-black uppercase tracking-wide text-white"
                        >
                          Verificar de novo
                        </button>
                        <button
                          type="button" onClick={() => setConfirmingCancel(true)}
                          className="rounded-xl border border-white/25 py-3 text-sm font-black uppercase tracking-wide text-white"
                        >
                          Cancelar pedido
                        </button>
                      </div>
                    </div>
                  )}
                  <div className="mx-auto max-w-sm">{cancelButton}</div>
                </>
              ) : (
                <div className="mt-6">
                  <Countdown remainingMs={remainingMs} />
                  <p className="mx-auto mt-3 max-w-sm text-sm text-[var(--dim)]">
                    O pagamento tem 5 minutos para ser aprovado. Aprovado, a confirmação aparece aqui e vai para o seu e-mail; sem aprovação, o pedido é cancelado e o produto volta ao estoque.
                  </p>
                  <div className="mx-auto max-w-sm">{cancelButton}</div>
                </div>
              )}
            </>
          )}
        </>
      )}
      {order && order.items.length === 0 && (
        <p className="mt-8 rounded-3xl border border-white/10 bg-[#0d1220]/90 p-5 text-sm text-[var(--dim)]">
          As peças deste pedido não aparecem aqui — acompanhe pelo código {code} na seção "Acompanhar pedido" da loja.
        </p>
      )}
      {order && order.items.length > 0 && (
        <ul className="mt-8 space-y-1 rounded-3xl border border-white/10 bg-[#0d1220]/90 p-5 text-left text-sm">
          {order.items.map((i, idx) => (
            <li key={idx} className="flex justify-between text-white">
              <span>{i.qty}x {i.name} ({i.size})</span><span className="font-bold">{formatPrice(i.unitPriceCents * i.qty)}</span>
            </li>
          ))}
        </ul>
      )}
      <button type="button" onClick={onBack} className="mt-8 rounded-full border border-white/20 px-6 py-3 font-bold text-white">
        Voltar para a loja
      </button>
    </section>
  );
}

/** Configurações da loja no painel do dono (Instagram, aviso de frete, frete grátis). */
function StoreSettingsPanel() {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ["settings"],
    queryFn: () => api.getSettings(),
    retry: false,
  });
  const [instagram, setInstagram] = useState("");
  const [shippingNote, setShippingNote] = useState("");
  const [freeAbove, setFreeAbove] = useState("");
  const [freightRate, setFreightRate] = useState("1,30");
  const [standardRate, setStandardRate] = useState("1,30");
  const [premiumRate, setPremiumRate] = useState("1,70");
  const [loaded, setLoaded] = useState(false);
  const [savedMsg, setSavedMsg] = useState("");
  const [saveError, setSaveError] = useState("");
  // Modo manutenção: liga/desliga a tela de manutenção da vitrine.
  const [maintenance, setMaintenance] = useState(false);
  const [maintenanceMsg, setMaintenanceMsg] = useState("");
  const maintenanceMutation = useMutation({
    mutationFn: (on: boolean) => api.setMaintenance(on),
    onError: (e) => {
      console.error("setMaintenance falhou:", e);
      setMaintenanceMsg("Não foi possível mudar o modo manutenção. O servidor pode ainda não ter essa função.");
    },
    onSuccess: (data) => {
      setMaintenance(data.maintenanceMode);
      setMaintenanceMsg(data.maintenanceMode ? "Modo manutenção LIGADO — a vitrine agora mostra a página de manutenção." : "Modo manutenção DESLIGADO — a loja está aberta de novo.");
      void queryClient.invalidateQueries({ queryKey: ["settings"] });
    },
  });

  useEffect(() => {
    if (query.data && !loaded) {
      setInstagram(query.data.instagramHandle || DEFAULT_INSTAGRAM_HANDLE);
      setShippingNote(query.data.shippingNote || DEFAULT_SHIPPING_NOTE);
      setFreeAbove(
        query.data.freeShippingThresholdCents !== null
          ? (query.data.freeShippingThresholdCents / 100).toFixed(2).replace(".", ",")
          : "",
      );
      setFreightRate(
        typeof query.data.freightRateCentsPerKm === "number"
          ? (query.data.freightRateCentsPerKm / 100).toFixed(2).replace(".", ",")
          : "1,30",
      );
      setStandardRate(
        typeof query.data.standardRateCentsPerKm === "number"
          ? (query.data.standardRateCentsPerKm / 100).toFixed(2).replace(".", ",")
          : "1,30",
      );
      setPremiumRate(
        typeof query.data.premiumRateCentsPerKm === "number"
          ? (query.data.premiumRateCentsPerKm / 100).toFixed(2).replace(".", ",")
          : "1,70",
      );
      setMaintenance(query.data.maintenanceMode === true);
      setLoaded(true);
    }
  }, [query.data, loaded]);

  const save = useMutation({
    mutationFn: () =>
      api.updateSettings({
        instagramHandle: instagram.trim() || DEFAULT_INSTAGRAM_HANDLE,
        shippingNote: shippingNote.trim() || DEFAULT_SHIPPING_NOTE,
        freeShippingThresholdCents: freeAbove.trim()
          ? Math.round(Number(freeAbove.replace(/\./g, "").replace(",", ".")) * 100)
          : null,
        freightRateCentsPerKm: standardRate.trim()
          ? Math.max(0, Math.round(Number(standardRate.replace(/\./g, "").replace(",", ".")) * 100))
          : 130,
        standardRateCentsPerKm: standardRate.trim()
          ? Math.max(0, Math.round(Number(standardRate.replace(/\./g, "").replace(",", ".")) * 100))
          : 130,
        premiumRateCentsPerKm: premiumRate.trim()
          ? Math.max(0, Math.round(Number(premiumRate.replace(/\./g, "").replace(",", ".")) * 100))
          : 170,
        maintenanceMode: maintenance,
      }),
    onError: (e) => {
      console.error("updateSettings falhou:", e);
      setSaveError("Não foi possível salvar as configurações. O servidor pode ainda não ter essa função.");
      setSavedMsg("");
    },
    onSuccess: () => {
      setSaveError("");
      setSavedMsg("Configurações salvas! A vitrine já mostra o novo aviso de frete e Instagram.");
      // Limpa os rascunhos e recarrega dos dados salvos no servidor.
      setLoaded(false);
      void queryClient.invalidateQueries({ queryKey: ["settings"] });
    },
  });

  return (
    <section className="mt-6 rounded-3xl border border-white/10 bg-[#0d1220]/90 p-4" aria-label="Configurações da loja">
      <h3 className="font-display text-xl italic text-white">CONFIGURAÇÕES DA LOJA</h3>
      <p className="mt-1 text-xs text-[var(--dim)]">Frete enviado do RJ: no Rio de Janeiro, Entrega Padrão R$ por km (até 15 dias) e Entrega Premium R$ por km (até 9 dias), calculados no checkout pelo CEP do cliente; fora do RJ, frete fixo de R$ 30,00 nas duas opções. O frete grátis acima de um valor vale quando configurado.</p>
      {query.isError && (
        <p role="alert" className="mt-3 rounded-xl bg-amber-500/15 p-3 text-sm font-semibold text-amber-300">
          Configurações ainda não disponíveis no servidor – serão ativadas no próximo deploy.
          Preço e estoque abaixo continuam funcionando normalmente.
        </p>
      )}
      {query.isPending && <p className="mt-3 text-sm text-[var(--dim)]">Carregando configurações…</p>}
      {query.data && (
        <>
          {/* Modo manutenção: fecha a vitrine (página azul "Site em
              manutenção", checkout bloqueado). O painel continua aberto
              para desligar — é o único jeito de reabrir a loja. */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-sky-400/30 bg-sky-400/10 p-4">
            <div>
              <p className="text-sm font-black uppercase tracking-wide text-white">
                Modo manutenção: {maintenance ? "ON" : "OFF"}
              </p>
              <p className="mt-0.5 text-xs text-[var(--dim)]">
                {maintenance
                  ? "Ligado — a vitrine mostra a página de manutenção e ninguém consegue comprar. Desligue para reabrir a loja."
                  : "Desligado — a loja está aberta normalmente."}
              </p>
            </div>
            <button
              type="button" role="switch" aria-checked={maintenance}
              aria-label="Modo manutenção" disabled={maintenanceMutation.isPending}
              onClick={() => { setMaintenanceMsg(""); maintenanceMutation.mutate(!maintenance); }}
              className={`relative h-8 w-14 shrink-0 rounded-full transition ${maintenance ? "bg-sky-500" : "bg-white/20"} disabled:opacity-40`}
            >
              <span className={`absolute top-1 h-6 w-6 rounded-full bg-white shadow transition-all ${maintenance ? "left-7" : "left-1"}`} />
            </button>
          </div>
          {maintenanceMsg && <p role="status" className="mt-3 text-sm font-semibold text-sky-300">{maintenanceMsg}</p>}
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <label className="text-sm font-bold text-white">
              Instagram (@handle)
              <input
                aria-label="Instagram da loja" placeholder="@2kimports_reserva"
                className={`${inputCls} mt-1 w-full`} value={instagram}
                onChange={(e) => setInstagram(e.target.value)}
              />
            </label>
            <label className="text-sm font-bold text-white">
              Aviso de frete
              <input
                aria-label="Aviso de frete" placeholder="Frete calculado no checkout pelo seu CEP. Enviado do RJ: no Rio de Janeiro, Entrega Padrão R$ 1,30/km (até 15 dias) ou Entrega Premium R$ 1,70/km (até 9 dias). Fora do RJ, frete fixo de R$ 30,00 nas duas opções."
                className={`${inputCls} mt-1 w-full`} value={shippingNote}
                onChange={(e) => setShippingNote(e.target.value)}
              />
            </label>
            <label className="text-sm font-bold text-white">
              Frete grátis acima de (R$)
              <input
                aria-label="Frete grátis acima de, em reais" inputMode="decimal" placeholder="vazio = sem frete grátis"
                className={`${inputCls} mt-1 w-full`} value={freeAbove}
                onChange={(e) => setFreeAbove(e.target.value)}
              />
            </label>
            <label className="text-sm font-bold text-white">
              Entrega Padrão — R$ por km (até 15 dias)
              <input
                aria-label="Entrega Padrão, em reais por km" inputMode="decimal" placeholder="1,30"
                className={`${inputCls} mt-1 w-full`} value={standardRate}
                onChange={(e) => setStandardRate(e.target.value)}
              />
            </label>
            <label className="text-sm font-bold text-white">
              Entrega Premium — R$ por km (até 9 dias)
              <input
                aria-label="Entrega Premium, em reais por km" inputMode="decimal" placeholder="1,70"
                className={`${inputCls} mt-1 w-full`} value={premiumRate}
                onChange={(e) => setPremiumRate(e.target.value)}
              />
            </label>
            <label className="text-sm font-bold text-white">
              Frete (R$ por km) — legado, igual à Padrão
              <input
                aria-label="Frete em reais por km, legado" inputMode="decimal" placeholder="1,30"
                className={`${inputCls} mt-1 w-full`} value={freightRate}
                onChange={(e) => setFreightRate(e.target.value)}
              />
            </label>
          </div>
          <button
            type="button" disabled={save.isPending}
            onClick={() => save.mutate()}
            className="mt-4 w-full rounded-xl bg-[var(--accent)] px-5 py-3 text-sm font-black uppercase text-white disabled:opacity-40 sm:w-auto"
          >
            {save.isPending ? "Salvando…" : "Salvar configurações"}
          </button>
          {savedMsg && <p role="status" className="mt-3 text-sm font-semibold text-emerald-300">{savedMsg}</p>}
          {saveError && <p role="alert" className="mt-3 text-sm font-semibold text-red-300">{saveError}</p>}
        </>
      )}
    </section>
  );
}

/** Lista do "Avise-me quando voltar" no painel do dono: quem pediu aviso
    de volta ao estoque, de qual peça, e quando. */
function RestockAlertsPanel({ products }: { products: Product[] }) {
  const query = useQuery({
    queryKey: ["restock-alerts"],
    queryFn: () => api.listRestockAlerts(),
    retry: false,
  });
  const bySlug = new Map(products.map((p) => [p.slug, p]));
  return (
    <section className="mt-6 rounded-3xl border border-white/10 bg-[#0d1220]/90 p-4" aria-label="Avisos de volta ao estoque">
      <h3 className="font-display text-xl italic text-white">AVISE-ME QUANDO VOLTAR</h3>
      <p className="mt-1 text-sm text-[var(--dim)]">
        Clientes que pediram aviso quando uma peça esgotada voltar ao estoque. Quando liberar a peça no painel, avise-os por e-mail{/* WhatsApp é opcional, quando informado */}.
      </p>
      {query.isPending && <p className="mt-3 text-sm text-[var(--dim)]">Carregando avisos…</p>}
      {query.isError && (
        <p role="alert" className="mt-3 rounded-xl bg-amber-500/15 p-3 text-sm font-semibold text-amber-300">
          Avisos ainda não disponíveis no servidor – serão ativados no próximo deploy.
        </p>
      )}
      {query.data && query.data.alerts.length === 0 && (
        <p className="mt-3 text-sm text-[var(--dim)]">Ninguém pediu aviso ainda.</p>
      )}
      {query.data && query.data.alerts.length > 0 && (
        <ul className="mt-3 space-y-2">
          {query.data.alerts.map((a) => (
            <li key={a.id} className="rounded-2xl border border-white/10 bg-white/5 p-3 text-sm">
              <p className="font-bold text-white">{bySlug.get(a.productSlug)?.name ?? a.productSlug}</p>
              <p className="mt-0.5 text-[var(--dim)]">
                {a.email}{a.phone ? ` · WhatsApp ${a.phone}` : ""} · {new Date(a.createdAt).toLocaleString("pt-BR")}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function OwnerPanel({ products, onBack }: { products: Product[]; onBack: () => void }) {
  const queryClient = useQueryClient();
  const orders = useQuery({ queryKey: ["orders"], queryFn: () => api.listOrders() });
  const emailDiag = useQuery({ queryKey: ["email-diag"], queryFn: () => api.emailDiagnostics() });
  const [drafts, setDrafts] = useState<Record<number, { price: string; stock: string }>>({});
  const [notice, setNotice] = useState("");
  // Feedback por linha (salvando / salvo / erro de validação).
  const [rowMsg, setRowMsg] = useState<Record<number, { ok: boolean; text: string }>>({});
  const [savingId, setSavingId] = useState<number | null>(null);
  // Códigos cujo reenvio de e-mail já deu certo (botão desliga depois).
  const [resentCodes, setResentCodes] = useState<string[]>([]);
  // O token só vale se o servidor aceitar: listOrders/emailDiagnostics
  // com 403 ("Só o dono...") significa token inválido — o painel não
  // deixa o dono editar às cegas achando que está logado.
  const tokenInvalid =
    (orders.error instanceof Error && orders.error.message.includes("dono")) ||
    (emailDiag.error instanceof Error && emailDiag.error.message.includes("dono"));
  const logout = () => {
    try { localStorage.removeItem("imports-admin-token"); } catch { /* ok */ }
    void queryClient.invalidateQueries({ queryKey: ["store"] });
    onBack();
  };
  const saveProduct = async (p: Product) => {
    const draft = drafts[p.id] ?? { price: p.priceCents ? (p.priceCents / 100).toFixed(2).replace(".", ",") : "", stock: String(p.stock) };
    const priceNum = Number(draft.price.replace(/\./g, "").replace(",", "."));
    if (!Number.isFinite(priceNum) || priceNum <= 0) {
      setRowMsg((m) => ({ ...m, [p.id]: { ok: false, text: "Preço inválido: digite um valor maior que R$ 0,00." } }));
      return;
    }
    const stockNum = Number(draft.stock);
    if (!Number.isInteger(stockNum) || stockNum < 0) {
      setRowMsg((m) => ({ ...m, [p.id]: { ok: false, text: "Estoque inválido: digite um número inteiro maior ou igual a 0." } }));
      return;
    }
    setSavingId(p.id);
    try {
      await api.updateProduct({ productId: p.id, priceCents: Math.round(priceNum * 100), stock: stockNum });
      setRowMsg((m) => ({ ...m, [p.id]: { ok: true, text: "Salvo! A vitrine já atualizou." } }));
      // Limpa o rascunho da linha: o valor passa a ser o do servidor.
      setDrafts((d) => { const n = { ...d }; delete n[p.id]; return n; });
      void queryClient.invalidateQueries({ queryKey: ["store"] });
    } catch (e) {
      setRowMsg((m) => ({ ...m, [p.id]: { ok: false, text: e instanceof Error ? e.message : "Não foi possível salvar." } }));
    } finally {
      setSavingId(null);
    }
  };
  const resendEmail = useMutation({
    mutationFn: (code: string) => api.resendConfirmationEmail(code),
    onError: (e) => setNotice(e instanceof Error ? e.message : "Não foi possível reenviar o e-mail."),
    onSuccess: (r, code) => {
      setNotice(r.sent ? "E-mails reenviados ao cliente e a você." : `Reenvio falhou: ${r.detail ?? "veja o detalhe do pedido."}`);
      if (r.sent) setResentCodes((prev) => (prev.includes(code) ? prev : [...prev, code]));
      void queryClient.invalidateQueries({ queryKey: ["orders"] });
    },
  });
  return (
    <section className="py-8">
      <div className="flex items-center justify-between gap-2">
        <button type="button" onClick={onBack} className="flex items-center gap-2 text-sm font-bold text-[var(--dim)]">
          <ArrowLeft size={16} /> Voltar para a loja
        </button>
        <button type="button" onClick={logout} className="rounded-full border border-white/20 px-3 py-2 text-sm font-semibold text-white">
          Sair / trocar token
        </button>
      </div>
      {tokenInvalid && (
        <p role="alert" className="mt-4 rounded-xl bg-red-600/15 p-3 text-sm font-semibold text-red-300">
          Token inválido — o servidor recusou o token guardado neste navegador. Toque em "Sair / trocar token" e abra de novo o link escondido do painel (?admin=1) para digitar o ADMIN_TOKEN.
        </p>
      )}
      <h2 className="font-display mt-4 text-3xl italic text-white">PAINEL DA <span className="text-sky-400">LOJA</span></h2>
      <p className="mt-2 max-w-2xl text-sm text-[var(--dim)]">
        Defina preço e estoque de cada peça. Enquanto o preço estiver R$ 0,00 ou o estoque zerado,
        a peça fica com a etiqueta vermelha de <strong className="text-red-400">Esgotado</strong> e ninguém consegue comprar.
        O pagamento cai na sua conta do Mercado Pago pelo checkout próprio da 2K Imports.
        <strong className="text-sky-300"> Conjuntos têm preço único:</strong> ao salvar o preço de um conjunto,
        os outros conjuntos passam a custar o mesmo valor — exceto o conjunto azul/preto de teste (R$ 1,00), que fica fora do sync. O estoque continua separado por peça.
      </p>
      {notice && <p role="status" className="mt-4 rounded-xl bg-sky-400/10 p-3 text-sm font-semibold text-sky-300">{notice}</p>}
      <StoreSettingsPanel />
      <RestockAlertsPanel products={products} />
      <div className="mt-6 space-y-3">
        {products.map((p) => {
          const draft = drafts[p.id] ?? { price: p.priceCents ? (p.priceCents / 100).toFixed(2).replace(".", ",") : "", stock: String(p.stock) };
          return (
            <div key={p.id} className="flex flex-wrap items-center gap-3 rounded-3xl border border-white/10 bg-[#0d1220]/90 p-4">
              <img src={productImage(p)} alt={p.name} className="h-16 w-12 rounded-xl object-cover" />
              <div className="min-w-44 flex-1">
                <p className="font-bold text-white">{p.name}</p>
                <p className="text-sm text-[var(--dim)]">{formatPrice(p.priceCents)} · estoque {p.stock}{p.stock <= 0 ? " · esgotado" : ""}</p>
              </div>
              <label className="text-sm font-bold text-white">
                Preço (R$)
                <input aria-label={`Preço de ${p.name}`} inputMode="decimal" placeholder="0.000,00" className={`${inputCls} mt-1 w-32`}
                  value={draft.price} onChange={(e) => setDrafts((d) => ({ ...d, [p.id]: { ...draft, price: e.target.value } }))} />
              </label>
              <label className="text-sm font-bold text-white">
                Estoque
                <input aria-label={`Estoque de ${p.name}`} inputMode="numeric" className={`${inputCls} mt-1 w-24`}
                  value={draft.stock} onChange={(e) => setDrafts((d) => ({ ...d, [p.id]: { ...draft, stock: e.target.value } }))} />
              </label>
              <div className="flex flex-col items-start gap-1">
                <button
                  type="button" disabled={savingId === p.id}
                  onClick={() => void saveProduct(p)}
                  className="rounded-xl bg-[var(--accent)] px-5 py-3 text-sm font-black uppercase text-white disabled:opacity-40"
                >
                  {savingId === p.id ? "Salvando…" : "Salvar"}
                </button>
                {rowMsg[p.id] && (
                  <p role={rowMsg[p.id].ok ? "status" : "alert"} className={`text-xs font-bold ${rowMsg[p.id].ok ? "text-emerald-300" : "text-red-300"}`}>
                    {rowMsg[p.id].text}
                  </p>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <h3 className="font-display mt-12 text-2xl italic text-white">PEDIDOS {orders.data ? `(${orders.data.orders.length})` : ""}</h3>
      {orders.isPending && <p className="mt-3 text-[var(--dim)]">Carregando pedidos…</p>}
      {orders.error && <p role="alert" className="mt-3 rounded-xl bg-red-600/15 p-3 text-sm font-semibold text-red-300">Não foi possível carregar os pedidos: {orders.error instanceof Error ? orders.error.message : "erro desconhecido"}. Confira o token do dono (abra de novo o link escondido ?admin=1) e tente de novo.</p>}
      {orders.data?.orders.length === 0 && <p className="mt-3 text-[var(--dim)]">Nenhum pedido ainda.</p>}
      {emailDiag.data && (
        <p className="mt-3 rounded-xl bg-sky-400/10 p-3 text-sm text-sky-200">
          <strong>Diagnóstico do e-mail:</strong> chave do Resend {emailDiag.data.resendKeyConfigured ? "configurada" : "NÃO configurada no Render"} · e-mail do dono {emailDiag.data.ownerEmailConfigured ? "configurado" : "NÃO configurado no Render"} · remetente em uso: {emailDiag.data.from}.{" "}
          {emailDiag.data.from.includes("onboarding@resend.dev") && (
            <>Atenção: o remetente de teste onboarding@resend.dev só entrega para o próprio e-mail da conta Resend — para o cliente receber, é preciso verificar um domínio próprio no Resend e usar um endereço dele como remetente.</>
          )}
        </p>
      )}
      <div className="mt-4 space-y-3">
        {orders.data?.orders.map((o) => (
          <article key={o.code} className="rounded-3xl border border-white/10 bg-[#0d1220]/90 p-4 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-black text-white">{o.code} · {formatPrice(o.totalCents)}</p>
              <span className={`rounded-full px-3 py-1 text-xs font-black uppercase ${o.paymentStatus === "approved" ? "bg-emerald-500/20 text-emerald-300" : o.paymentStatus === "rejected" || o.paymentStatus === "cancelled" ? "bg-red-500/20 text-red-300" : "bg-sky-500/20 text-sky-300"}`}>
                {o.paymentMethod === "pix" ? "Pix" : o.paymentMethod === "credit" ? "Crédito" : "Débito"} · {
                  o.paymentStatus === "approved" ? "aprovado"
                  : o.status === "cancelado_cliente" ? "cancelado pelo cliente"
                  : o.status === "cancelado_expirado" ? "expirado em 5 min, cancelado"
                  : o.paymentStatus === "rejected" ? "recusado"
                  : o.paymentStatus === "cancelled" ? "cancelado"
                  : o.paymentMethod === "pix" && !o.pixQrBase64 ? "gerando QR Code Pix"
                  : "aguardando pagamento (5 min)"
                }
              </span>
            </div>
            <p className="mt-2 text-white">{o.items.map((i) => `${i.qty}x ${i.name} (${i.size})`).join(", ")}</p>
            <p className="mt-1 text-[var(--dim)]">{o.customerName} · {o.customerPhone} · {o.customerEmail}</p>
            {o.paymentDetail && (
              <p role="alert" className="mt-2 whitespace-pre-wrap break-words rounded-xl bg-red-600/15 p-3 font-semibold text-red-200">
                <span className="block text-xs font-black uppercase tracking-widest text-red-300">
                  {o.status === "cancelado_cliente" ? "Cancelamento pelo cliente"
                    : o.status === "cancelado_expirado" ? "Cancelamento por expiração"
                    : "Erro do Mercado Pago (message / cause) — só você vê, o cliente vê mensagem amigável"}
                </span>
                {o.paymentDetail}
              </p>
            )}
            {o.paymentStatus === "approved" && (
              <p className="mt-1 flex items-center gap-1.5 font-semibold text-blue-300">
                <Mail size={14} />
                {o.emailNotified
                  ? "E-mails de confirmação enviados ao cliente e a você."
                  : o.emailNoticeDetail ?? "E-mails de confirmação a caminho (cliente e você)."}
                {!o.emailNotified && !resentCodes.includes(o.code) && (
                  <button
                    type="button"
                    onClick={() => resendEmail.mutate(o.code)}
                    disabled={resendEmail.isPending}
                    className="ml-2 rounded-full border border-blue-400/50 px-3 py-1 text-xs font-black uppercase text-blue-200 disabled:opacity-40"
                  >
                    Reenviar e-mail
                  </button>
                )}
                {resentCodes.includes(o.code) && (
                  <span className="ml-2 rounded-full border border-emerald-400/50 px-3 py-1 text-xs font-black uppercase text-emerald-300">
                    E-mail reenviado
                  </span>
                )}
              </p>
            )}
            <p className="mt-1 flex items-center gap-1.5 text-[var(--dim)]"><Truck size={14} /> {o.addressLine}</p>
            <p className="mt-1 text-xs text-[var(--dim)]">{new Date(o.createdAt).toLocaleString("pt-BR")}</p>
          </article>
        ))}
      </div>
    </section>
  );
}
