// Catálogo atual da 2K Imports (8 produtos Syna World), preservando
// slug, nome, categoria, descrição, image_key e sort do artefato.
// Só o conjunto azul/preto tem preço R$ 1,00 (100 centavos) e estoque 2;
// as demais peças estão com preço 0 e estoque 0 (esgotadas).
import { db } from "./db";
import { products } from "./schema";

const CATALOG = [
  { slug: "conjunto-azul-preto", name: "Conjunto Syna World Azul/Preto", category: "Conjuntos", description: "Conjunto streetwear com jaqueta de zíper e calça jogger, recortes azul, preto e branco.", priceCents: 100, stock: 2, imageKey: "conjunto", sort: 1 },
  { slug: "conjunto-cinza-preto", name: "Conjunto Syna World Cinza/Preto", category: "Conjuntos", description: "Conjunto streetwear em cinza e preto com faixas brancas laterais.", priceCents: 0, stock: 0, imageKey: "conjunto", sort: 2 },
  { slug: "blusa-cinza-azul", name: "Blusa Syna World Cinza/Azul", category: "Blusas", description: "Blusa oversized de moletom com painéis cinza, azul e preto.", priceCents: 0, stock: 0, imageKey: "blusa", sort: 3 },
  { slug: "blusa-preta-branca", name: "Blusa Syna World Preta/Branca", category: "Blusas", description: "Blusa streetwear preta com detalhes brancos e capuz reforçado.", priceCents: 0, stock: 0, imageKey: "blusa", sort: 4 },
  { slug: "calca-cargo-preta", name: "Calça Cargo Syna World Preta", category: "Calças", description: "Calça cargo baggy preta com bolsos laterais e faixa branca.", priceCents: 0, stock: 0, imageKey: "calca", sort: 5 },
  { slug: "calca-azul-cinza", name: "Calça Syna World Azul/Cinza", category: "Calças", description: "Calça streetwear azul e cinza com recortes e cordão na cintura.", priceCents: 0, stock: 0, imageKey: "calca", sort: 6 },
  { slug: "casaco-azul-preto", name: "Casaco Syna World Azul/Preto", category: "Casacos", description: "Casaco pesado azul e preto com capuz, zíperes e bolsos utilitários.", priceCents: 0, stock: 0, imageKey: "casaco", sort: 7 },
  { slug: "casaco-preto-cinza", name: "Casaco Syna World Preto/Cinza", category: "Casacos", description: "Casaco streetwear preto e cinza com detalhes brancos.", priceCents: 0, stock: 0, imageKey: "casaco", sort: 8 },
];

for (const p of CATALOG) {
  await db.insert(products).values(p).onConflictDoNothing();
}
console.log("seed ok: 8 produtos");
process.exit(0);
