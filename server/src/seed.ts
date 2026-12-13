// Catálogo atual da 2K Imports (20 produtos Syna World), preservando
// slug, nome, categoria, descrição, image_key e sort do artefato.
// Só o conjunto azul/preto tem preço R$ 1,00 (100 centavos) e estoque 2
// (produto de teste); o conjunto cinza/preto já está a R$ 264,90 no
// banco ao vivo (definido pelo dono no painel) e os 3 novos conjuntos
// nascem com esse mesmo preço, R$ 264,90 (26490 centavos) — preço único
// da categoria, sincronizado pelo updateProduct. As demais peças ficam
// com preço 0 e estoque 0 neste seed (o preço real delas foi definido
// depois, no painel, no banco ao vivo), exceto as peças avulsas e os
// óculos, que nascem com preço PLACEHOLDER (short R$ 129,90 e óculos
// R$ 99,90 — o dono define o preço real no painel) e estoque 0.
import { db } from "./db";
import { products } from "./schema";

const CATALOG = [
  { slug: "conjunto-azul-preto", name: "Conjunto Syna World Azul/Preto", category: "Conjuntos", description: "Conjunto streetwear com jaqueta de zíper e calça jogger, recortes azul, preto e branco.", priceCents: 100, stock: 2, imageKey: "conjunto-azul", sort: 1 },
  { slug: "conjunto-cinza-preto", name: "Conjunto Syna World Cinza/Preto", category: "Conjuntos", description: "Conjunto streetwear em cinza e preto com faixas brancas laterais.", priceCents: 26490, stock: 0, imageKey: "conjunto-preto", sort: 2 },
  { slug: "conjunto-rosa", name: "Conjunto Syna World Rosa", category: "Conjuntos", description: "Conjunto Syna World rosa e branco, camiseta + bermuda com logo grafite.", priceCents: 26490, stock: 0, imageKey: "conjunto-rosa", sort: 9 },
  { slug: "conjunto-branco-azul", name: "Conjunto Syna World Branco/Azul", category: "Conjuntos", description: "Conjunto Syna World branco e azul, camiseta + bermuda com logo grafite.", priceCents: 26490, stock: 0, imageKey: "conjunto-branco-azul", sort: 10 },
  { slug: "conjunto-preto-branco", name: "Conjunto Syna World Preto/Branco", category: "Conjuntos", description: "Conjunto Syna World preto e branco, camiseta + bermuda com logo grafite.", priceCents: 26490, stock: 0, imageKey: "conjunto-preto-branco", sort: 11 },
  { slug: "blusa-cinza-azul", name: "Blusa Syna World Cinza/Azul", category: "Casacos", description: "Blusa oversized de moletom com painéis cinza, azul e preto.", priceCents: 0, stock: 0, imageKey: "blusa", sort: 3 },
  { slug: "blusa-preta-branca", name: "Blusa Syna World Preta/Branca", category: "Casacos", description: "Blusa streetwear preta com detalhes brancos e capuz reforçado.", priceCents: 0, stock: 0, imageKey: "blusa", sort: 4 },
  { slug: "calca-cargo-preta", name: "Calça Cargo Syna World Preta", category: "Calças", description: "Calça cargo baggy preta com bolsos laterais e faixa branca.", priceCents: 0, stock: 0, imageKey: "calca", sort: 5 },
  { slug: "calca-azul-cinza", name: "Calça Syna World Azul/Cinza", category: "Calças", description: "Calça streetwear azul e cinza com recortes e cordão na cintura.", priceCents: 0, stock: 0, imageKey: "calca", sort: 6 },
  { slug: "casaco-azul-preto", name: "Casaco Syna World Azul/Preto", category: "Casacos", description: "Casaco pesado azul e preto com capuz, zíperes e bolsos utilitários.", priceCents: 0, stock: 0, imageKey: "casaco", sort: 7 },
  { slug: "casaco-preto-cinza", name: "Casaco Syna World Preto/Cinza", category: "Casacos", description: "Casaco streetwear preto e cinza com detalhes brancos.", priceCents: 0, stock: 0, imageKey: "casaco", sort: 8 },
  // Peças avulsas + Óculos / Lupas (migração 0007): preços PLACEHOLDER,
  // o dono define o preço real no painel. Estoque 0.
  { slug: "blusa-avulsa", name: "Blusa Syna World Avulsa", category: "Casacos", description: "Blusa Syna World avulsa, vendida separada do conjunto.", priceCents: 12990, stock: 0, imageKey: "blusa", sort: 12 },
  { slug: "short-avulso", name: "Short Syna World Avulso", category: "Shorts", description: "Short Syna World avulso, vendido separado do conjunto.", priceCents: 12990, stock: 0, imageKey: "conjunto", sort: 13 },
  { slug: "oculos-prata", name: "Óculos Syna World Prata", category: "Óculos", description: "Óculos Syna World com lentes prateadas e armação dourada. Tamanho único.", priceCents: 9990, stock: 0, imageKey: "oculos-prata", sort: 14 },
  { slug: "oculos-dourado", name: "Óculos Syna World Dourado", category: "Óculos", description: "Óculos Syna World com lentes douradas e armação dourada. Tamanho único.", priceCents: 9990, stock: 0, imageKey: "oculos-dourado", sort: 15 },
  { slug: "oculos-preto", name: "Óculos Syna World Preto", category: "Óculos", description: "Óculos Syna World com lentes pretas e armação dourada. Tamanho único.", priceCents: 9990, stock: 0, imageKey: "oculos-preto", sort: 16 },
  // 4 novos casacos (migração 0010): R$ 274,90 (mesmo preço dos
  // casacos já à venda, placeholder — o dono define o preço real no
  // painel), estoque 0.
  { slug: "casaco-cinza-rosa", name: "Casaco Syna World Cinza/Rosa", category: "Casacos", description: "Moletom com capuz cinza, logo Syna World rosa no capuz e cordão rosa.", priceCents: 27490, stock: 0, imageKey: "casaco-cinza-rosa", sort: 17 },
  { slug: "casaco-branco", name: "Casaco Syna World Branco", category: "Casacos", description: "Moletom com capuz branco, logo Syna World preto no peito.", priceCents: 27490, stock: 0, imageKey: "casaco-branco", sort: 18 },
  { slug: "casaco-puffer-preto", name: "Casaco Puffer Syna World Preto/Menta", category: "Casacos", description: "Jaqueta puffer preta com mangas menta e logo Syna World menta no capuz.", priceCents: 27490, stock: 0, imageKey: "casaco-puffer-preto", sort: 19 },
  { slug: "casaco-azul", name: "Casaco Syna World Azul", category: "Casacos", description: "Moletom com capuz azul royal, logo Syna World branco no peito.", priceCents: 27490, stock: 0, imageKey: "casaco-azul", sort: 20 },
];

for (const p of CATALOG) {
  await db.insert(products).values(p).onConflictDoNothing();
}
console.log("seed ok: 20 produtos");
process.exit(0);
