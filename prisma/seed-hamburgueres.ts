import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()

async function main() {
  console.log('🍔 Iniciando cadastro automático dos hambúrgueres...\n')

  // 1. Categoria: Hambúrgueres
  const category = await prisma.category.upsert({
    where: { slug: 'hamburgueres' },
    update: {
      name: 'Hambúrgueres',
      active: true,
      order: 1,
    },
    create: {
      name: 'Hambúrgueres',
      slug: 'hamburgueres',
      active: true,
      order: 1,
    },
  })
  console.log(`✅ Categoria criada/atualizada: ${category.name} (${category.id})`)

  // 2. Adicionais: "Turbine seu Hambúrguer"
  const extrasData = [
    { name: 'Charque', price: 4.00 },
    { name: 'Carne 130g', price: 6.00 },
    { name: 'Bacon', price: 3.00 },
    { name: 'Cheddar', price: 2.00 },
    { name: 'Calabresa', price: 2.00 },
    { name: 'Ovo', price: 2.00 },
    { name: 'Cream cheese', price: 2.00 },
    { name: 'Queijo coalho', price: 3.00 },
  ]

  const extrasMap: Record<string, string> = {}
  for (const extra of extrasData) {
    const saved = await prisma.extra.upsert({
      where: { name: extra.name },
      update: {
        price: extra.price,
        active: true,
      },
      create: {
        name: extra.name,
        price: extra.price,
        active: true,
      },
    })
    extrasMap[saved.name] = saved.id
    console.log(`  ➕ Adicional: ${saved.name} -> R$ ${saved.price.toFixed(2)}`)
  }
  const allExtraIds = Object.values(extrasMap)

  // 3. Ingredientes únicos
  const ingredientsList = [
    'Carne artesanal 130g',
    'Queijo cheddar',
    'Creme cheddar',
    'Cebola caramelizada',
    'Creme x',
    'Charque desfiada',
    'Bacon',
    'Calabresa',
    'Creme cheese',
    'Ovo',
    'Goiabada',
    'Nutella',
    'Alface',
    'Tomate',
    'Queijo coalho',
    'Abacaxi',
    'Mel',
  ]

  const ingredientsMap: Record<string, string> = {}
  for (const name of ingredientsList) {
    const ing = await prisma.ingredient.upsert({
      where: { name },
      update: {},
      create: { name },
    })
    ingredientsMap[name] = ing.id
  }
  console.log(`\n✅ ${ingredientsList.length} ingredientes garantidos no banco.`)

  // 4. Produtos (Hambúrgueres)
  const burgers = [
    {
      name: 'Hambúrguer Simples',
      slug: 'hamburguer-simples',
      price: 14.99,
      description: 'Pão artesanal, carne artesanal 130g, queijo cheddar, alface e tomate.',
      ingredients: [
        'Carne artesanal 130g',
        'Queijo cheddar',
        'Alface',
        'Tomate',
      ],
    },
    {
      name: 'Hambúrguer Charque',
      slug: 'hamburguer-charque',
      price: 19.99,
      description: 'Pão artesanal, carne artesanal 130g, cebola caramelizada, creme x, charque desfiada, queijo cheddar, tomate e alface.',
      ingredients: [
        'Carne artesanal 130g',
        'Cebola caramelizada',
        'Creme x',
        'Charque desfiada',
        'Queijo cheddar',
        'Tomate',
        'Alface',
      ],
    },
    {
      name: 'X-Bacon',
      slug: 'x-bacon',
      price: 16.99,
      description: 'Pão artesanal, carne artesanal 130g, cebola caramelizada, creme x, bacon, queijo cheddar, tomate e alface.',
      ingredients: [
        'Carne artesanal 130g',
        'Cebola caramelizada',
        'Creme x',
        'Bacon',
        'Queijo cheddar',
        'Tomate',
        'Alface',
      ],
    },
    {
      name: 'X-Calabresa',
      slug: 'x-calabresa',
      price: 16.99,
      description: 'Pão artesanal, carne artesanal 130g, cebola caramelizada, creme x, calabresa, queijo cheddar, tomate e alface.',
      ingredients: [
        'Carne artesanal 130g',
        'Cebola caramelizada',
        'Creme x',
        'Calabresa',
        'Queijo cheddar',
        'Tomate',
        'Alface',
      ],
    },
    {
      name: 'Duplo Cheddar',
      slug: 'duplo-cheddar',
      price: 19.99,
      description: 'Pão artesanal, 2x carne artesanal 130g, queijo cheddar, creme cheddar.',
      ingredients: [
        'Carne artesanal 130g',
        'Queijo cheddar',
        'Creme cheddar',
      ],
    },
    {
      name: 'X-Tudo',
      slug: 'x-tudo',
      price: 20.99,
      description: 'Pão artesanal, carne artesanal 130g, cebola caramelizada, queijo cheddar, creme cheese, bacon, calabresa, ovo, alface e tomate.',
      ingredients: [
        'Carne artesanal 130g',
        'Cebola caramelizada',
        'Queijo cheddar',
        'Creme cheese',
        'Bacon',
        'Calabresa',
        'Ovo',
        'Alface',
        'Tomate',
      ],
    },
    {
      name: 'X-Tudo Duplo',
      slug: 'x-tudo-duplo',
      price: 25.99,
      description: 'Pão artesanal, 2x carne artesanal 130g, cebola caramelizada, queijo cheddar, creme cheese, bacon, calabresa, 2x ovo, alface e tomate.',
      ingredients: [
        'Carne artesanal 130g',
        'Cebola caramelizada',
        'Queijo cheddar',
        'Creme cheese',
        'Bacon',
        'Calabresa',
        'Ovo',
        'Alface',
        'Tomate',
      ],
    },
    {
      name: 'Romeu e Julieta',
      slug: 'romeu-e-julieta',
      price: 15.99,
      description: 'Pão artesanal, carne artesanal 130g, creme x, goiabada, queijo cheddar, tomate e alface.',
      ingredients: [
        'Carne artesanal 130g',
        'Creme x',
        'Goiabada',
        'Queijo cheddar',
        'Tomate',
        'Alface',
      ],
    },
    {
      name: 'Nutella',
      slug: 'nutella',
      price: 16.99,
      description: 'Pão artesanal, carne artesanal 130g, queijo cheddar, nutella, tomate e alface.',
      ingredients: [
        'Carne artesanal 130g',
        'Queijo cheddar',
        'Nutella',
        'Tomate',
        'Alface',
      ],
    },
    {
      name: 'Tropical',
      slug: 'tropical',
      price: 22.00,
      description: 'Pão artesanal, carne artesanal 130g, queijo cheddar, queijo coalho, abacaxi, mel, alface e tomate.',
      ingredients: [
        'Carne artesanal 130g',
        'Queijo cheddar',
        'Queijo coalho',
        'Abacaxi',
        'Mel',
        'Alface',
        'Tomate',
      ],
    },
  ]

  console.log('\n📦 Cadastrando os hambúrgueres...')
  for (const b of burgers) {
    const product = await prisma.product.upsert({
      where: { slug: b.slug },
      update: {
        name: b.name,
        price: b.price,
        description: b.description,
        categoryId: category.id,
        active: true,
        hasExtras: true,
      },
      create: {
        name: b.name,
        slug: b.slug,
        price: b.price,
        description: b.description,
        categoryId: category.id,
        active: true,
        hasExtras: true,
      },
    })

    // Vincula ingredientes do produto (limpa anteriores para evitar duplicidades)
    await prisma.productIngredient.deleteMany({
      where: { productId: product.id },
    })

    for (const ingName of b.ingredients) {
      const ingId = ingredientsMap[ingName]
      if (ingId) {
        await prisma.productIngredient.create({
          data: {
            productId: product.id,
            ingredientId: ingId,
          },
        })
      }
    }

    // Vincula todos os adicionais ("Turbine seu Hambúrguer")
    await prisma.productExtra.deleteMany({
      where: { productId: product.id },
    })

    for (const extraId of allExtraIds) {
      await prisma.productExtra.create({
        data: {
          productId: product.id,
          extraId: extraId,
        },
      })
    }

    console.log(`  🍔 [OK] ${b.name} - R$ ${b.price.toFixed(2)} (${b.ingredients.length} ingredientes vinculados)`)
  }

  // Remove ingredientes antigos com "2x" que não estão mais vinculados
  await prisma.ingredient.deleteMany({
    where: {
      name: { in: ['2x carne artesanal 130g', '2x ovo'] },
    },
  })

  console.log('\n🎉 Cadastro de hambúrgueres e adicionais concluído com sucesso!')
}

main()
  .catch((e) => {
    console.error('❌ Erro no seed:', e)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
