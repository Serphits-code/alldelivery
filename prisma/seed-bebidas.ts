import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()

async function main() {
  console.log('🥤 Iniciando cadastro das bebidas por categoria...\n')

  // 1. Categoria: Sucos & Vitaminas
  const catSucos = await prisma.category.upsert({
    where: { slug: 'sucos-e-vitaminas' },
    update: {
      name: 'Sucos & Vitaminas',
      active: true,
      order: 2,
    },
    create: {
      name: 'Sucos & Vitaminas',
      slug: 'sucos-e-vitaminas',
      order: 2,
      active: true,
    },
  })
  console.log(`✅ Categoria criada: ${catSucos.name}`)

  // 2. Categoria: Refrigerantes & Outras Bebidas
  const catRefrigerantes = await prisma.category.upsert({
    where: { slug: 'refrigerantes-e-outras-bebidas' },
    update: {
      name: 'Refrigerantes & Outras Bebidas',
      active: true,
      order: 3,
    },
    create: {
      name: 'Refrigerantes & Outras Bebidas',
      slug: 'refrigerantes-e-outras-bebidas',
      order: 3,
      active: true,
    },
  })
  console.log(`✅ Categoria criada: ${catRefrigerantes.name}`)

  // 3. Categoria: Outros
  const catOutros = await prisma.category.upsert({
    where: { slug: 'outros' },
    update: {
      name: 'Outros',
      active: true,
      order: 4,
    },
    create: {
      name: 'Outros',
      slug: 'outros',
      order: 4,
      active: true,
    },
  })
  console.log(`✅ Categoria criada: ${catOutros.name}\n`)

  // Sabores de sucos/vitaminas
  const sucosFlavors = [
    'Maracujá',
    'Cajá',
    'Morango',
    'Graviola',
    'Uva',
    'Goiaba',
    'Açaí',
  ]

  // Sabores de refrigerantes (Lata e Litro)
  const refrigerantesFlavors = [
    'Coca-Cola',
    'Guaraná',
    'Fanta',
    'Sprite',
  ]

  // Produtos: Sucos & Vitaminas
  const sucosProducts = [
    {
      name: 'Suco (com Água)',
      slug: 'suco-com-agua',
      price: 7.00,
      description: 'Suco natural feito com água. Escolha o sabor desejado.',
      type: 'variavel' as const,
      maxFlavors: 1,
      flavors: sucosFlavors,
      categoryId: catSucos.id,
    },
    {
      name: 'Vitamina (com Leite)',
      slug: 'vitamina-com-leite',
      price: 8.00,
      description: 'Vitamina cremosa batida com leite. Escolha o sabor desejado.',
      type: 'variavel' as const,
      maxFlavors: 1,
      flavors: sucosFlavors,
      categoryId: catSucos.id,
    },
  ]

  // Produtos: Refrigerantes & Outras Bebidas
  const refrigerantesProducts = [
    {
      name: 'Refrigerante Lata',
      slug: 'refrigerante-lata',
      price: 5.00,
      description: 'Refrigerante lata gelado. Escolha a sua opção preferida.',
      type: 'variavel' as const,
      maxFlavors: 1,
      flavors: refrigerantesFlavors,
      categoryId: catRefrigerantes.id,
    },
    {
      name: 'Refrigerante Litro',
      slug: 'refrigerante-litro',
      price: 10.00,
      description: 'Refrigerante 1 litro gelado. Escolha a sua opção preferida.',
      type: 'variavel' as const,
      maxFlavors: 1,
      flavors: refrigerantesFlavors,
      categoryId: catRefrigerantes.id,
    },
  ]

  // Produtos: Outros
  const outrosProducts = [
    {
      name: 'Coca-Cola 1.5L',
      slug: 'coca-cola-1-5l',
      price: 12.00,
      description: 'Refrigerante Coca-Cola garrafa 1.5L gelada.',
      type: 'simples' as const,
      maxFlavors: 1,
      flavors: [],
      categoryId: catOutros.id,
    },
    {
      name: 'Coca-Cola 600ML',
      slug: 'coca-cola-600ml',
      price: 6.00,
      description: 'Refrigerante Coca-Cola garrafa 600ML gelada.',
      type: 'simples' as const,
      maxFlavors: 1,
      flavors: [],
      categoryId: catOutros.id,
    },
    {
      name: 'Juininho',
      slug: 'juininho',
      price: 2.00,
      description: 'Refrigerante Juininho.',
      type: 'simples' as const,
      maxFlavors: 1,
      flavors: [],
      categoryId: catOutros.id,
    },
    {
      name: 'Água',
      slug: 'agua',
      price: 2.00,
      description: 'Água mineral.',
      type: 'simples' as const,
      maxFlavors: 1,
      flavors: [],
      categoryId: catOutros.id,
    },
  ]

  const allBeverageProducts = [
    ...sucosProducts,
    ...refrigerantesProducts,
    ...outrosProducts,
  ]

  console.log('📦 Cadastrando produtos de bebidas...')
  for (const item of allBeverageProducts) {
    const product = await prisma.product.upsert({
      where: { slug: item.slug },
      update: {
        name: item.name,
        price: item.price,
        description: item.description,
        categoryId: item.categoryId,
        type: item.type,
        maxFlavors: item.maxFlavors,
        active: true,
        hasExtras: false,
      },
      create: {
        name: item.name,
        slug: item.slug,
        price: item.price,
        description: item.description,
        categoryId: item.categoryId,
        type: item.type,
        maxFlavors: item.maxFlavors,
        active: true,
        hasExtras: false,
      },
    })

    // Cadastra/atualiza sabores se for tipo variavel
    if (item.flavors && item.flavors.length > 0) {
      await prisma.productFlavor.deleteMany({
        where: { productId: product.id },
      })

      for (const flavorName of item.flavors) {
        await prisma.productFlavor.create({
          data: {
            productId: product.id,
            name: flavorName,
            price: null,
            active: true,
          },
        })
      }
      console.log(`  🥤 [OK] ${product.name} - R$ ${product.price.toFixed(2)} (${item.flavors.length} opções de sabor)`)
    } else {
      console.log(`  🥤 [OK] ${product.name} - R$ ${product.price.toFixed(2)} (simples)`)
    }
  }

  console.log('\n🎉 Todas as bebidas foram cadastradas com sucesso!')
}

main()
  .catch((e) => {
    console.error('❌ Erro no cadastro de bebidas:', e)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
