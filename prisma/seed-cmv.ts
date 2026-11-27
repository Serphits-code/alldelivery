import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()

const PRODUCT_CMV_SEED: Array<{ name: string; costPrice: number }> = [
  // Lanches / Salgados
  { name: 'Hambúrguer de Forno', costPrice: 7.36 },
  { name: 'Esfiha de Calabresa com Queijo', costPrice: 4.24 },
  { name: 'Esfiha de Frango', costPrice: 2.90 },
  { name: 'Esfiha de Carne', costPrice: 3.25 },
  { name: 'Esfiha de Pizza', costPrice: 3.46 },
  { name: 'Bomba de Queijo', costPrice: 3.46 },
  { name: 'Joelho de Salsicha com Queijo', costPrice: 2.68 },
  // Hambúrgueres
  { name: 'Hambúrguer Charque', costPrice: 12.36 },
  { name: 'X-Calabresa', costPrice: 11.48 },
  { name: 'X-Bacon', costPrice: 11.60 },
  { name: 'X-Tudo', costPrice: 13.18 },
  { name: 'X-Tudo Duplo', costPrice: 17.88 },
  { name: 'Duplo Cheddar', costPrice: 14.76 },
  { name: 'Romeu e Julieta', costPrice: 9.86 },
  { name: 'Nutella', costPrice: 10.86 },
  { name: 'Hambúrguer Simples', costPrice: 9.36 },
  { name: 'Tropical', costPrice: 11.86 },
]

async function main() {
  let updated = 0
  const missing: string[] = []

  for (const entry of PRODUCT_CMV_SEED) {
    const product = await prisma.product.findFirst({
      where: { name: entry.name },
      select: { id: true, name: true, price: true },
    })

    if (!product) {
      missing.push(entry.name)
      continue
    }

    await prisma.product.update({
      where: { id: product.id },
      data: { costPrice: entry.costPrice },
    })

    const profit = product.price - entry.costPrice
    const margin = product.price > 0 ? (profit / product.price) * 100 : 0
    console.log(
      `✓ ${product.name.padEnd(32)} | Venda: R$ ${product.price.toFixed(2)} | CMV: R$ ${entry.costPrice.toFixed(2)} | Lucro: R$ ${profit.toFixed(2)} (${margin.toFixed(1)}%)`
    )
    updated++
  }

  if (missing.length > 0) {
    console.warn('Produtos não encontrados:', missing)
    process.exitCode = 1
  }

  console.log(`\nConcluído: ${updated}/${PRODUCT_CMV_SEED.length} produtos atualizados com CMV.`)
}

main()
  .catch((err) => {
    console.error('Erro ao cadastrar CMV:', err)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
