import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()

async function main() {
  console.log('🥐 Iniciando cadastro das categorias Lanches e Doces (Fatias)...\n')

  // 1. Reordenar categorias de bebidas para acomodar Lanches e Doces
  await prisma.category.updateMany({
    where: { slug: 'sucos-e-vitaminas' },
    data: { order: 4 },
  })
  await prisma.category.updateMany({
    where: { slug: 'refrigerantes-e-outras-bebidas' },
    data: { order: 5 },
  })
  await prisma.category.updateMany({
    where: { slug: 'outros' },
    data: { order: 6 },
  })

  // 2. Categoria: Lanches (Ordem 2)
  const catLanches = await prisma.category.upsert({
    where: { slug: 'lanches' },
    update: {
      name: 'Lanches',
      order: 2,
      active: true,
    },
    create: {
      name: 'Lanches',
      slug: 'lanches',
      order: 2,
      active: true,
    },
  })
  console.log(`✅ Categoria criada/atualizada: ${catLanches.name} (Ordem 2)`)

  // 3. Categoria: Doces (Ordem 3)
  let catDoces = await prisma.category.findFirst({
    where: { slug: { in: ['doces', 'doces-fatias'] } },
  })
  if (catDoces) {
    catDoces = await prisma.category.update({
      where: { id: catDoces.id },
      data: { name: 'Doces', slug: 'doces', order: 3, active: true },
    })
  } else {
    catDoces = await prisma.category.create({
      data: { name: 'Doces', slug: 'doces', order: 3, active: true },
    })
  }
  console.log(`✅ Categoria criada/atualizada: ${catDoces.name} (Ordem 3)\n`)

  // 4. Produtos de Lanches
  const lanchesProducts = [
    {
      name: 'Esfiha de Carne',
      slug: 'esfiha-de-carne',
      price: 8.00,
      description: 'Esfiha artesanal assada com recheio temperado de carne moída.',
    },
    {
      name: 'Esfiha de Frango',
      slug: 'esfiha-de-frango',
      price: 8.00,
      description: 'Esfiha artesanal assada com frango desfiado temperado.',
    },
    {
      name: 'Esfiha de Pizza',
      slug: 'esfiha-de-pizza',
      price: 8.00,
      description: 'Esfiha artesanal com presunto, queijo derretido, tomate e orégano.',
    },
    {
      name: 'Esfiha de Calabresa com Queijo',
      slug: 'esfiha-de-calabresa-com-queijo',
      price: 8.00,
      description: 'Esfiha artesanal assada com calabresa fatiada e queijo derretido.',
    },
    {
      name: 'Quiche de Frango',
      slug: 'quiche-de-frango',
      price: 8.00,
      description: 'Massa crocante com recheio cremoso e suave de frango.',
    },
    {
      name: 'Quiche de Camarão',
      slug: 'quiche-de-camarao',
      price: 10.00,
      description: 'Massa crocante com recheio especial e cremoso de camarão selecionado.',
    },
    {
      name: 'Quiche Mista',
      slug: 'quiche-mista',
      price: 8.00,
      description: 'Massa crocante com recheio misto especial da casa.',
    },
    {
      name: 'Joelho de Salsicha com Queijo',
      slug: 'joelho-de-salsicha-com-queijo',
      price: 8.00,
      description: 'Massa fofinha e assada recheada com salsicha e queijo derretido.',
    },
    {
      name: 'Hambúrguer de Forno',
      slug: 'hamburguer-de-forno',
      price: 10.00,
      description: 'Pão fofinho assado no forno recheado com hambúrguer e queijo.',
    },
    {
      name: 'Bomba de Queijo',
      slug: 'bomba-de-queijo',
      price: 8.00,
      description: 'Salgado especial super recheado com muito queijo derretido.',
    },
    {
      name: 'Empada de Frango',
      slug: 'empada-de-frango',
      price: 4.00,
      description: 'Massa podre tradicional que desmancha na boca com recheio cremoso de frango.',
    },
    {
      name: 'Coxinha de Frango',
      slug: 'coxinha-de-frango',
      price: 8.00,
      description: 'Coxinha frita douradinha e crocante com frango bem desfiado e temperado.',
    },
    {
      name: 'Fatia de Torta Salgada',
      slug: 'fatia-de-torta-salgada',
      price: 8.00,
      description: 'Fatia generosa de torta salgada artesanal com recheio cremoso.',
    },
  ]

  console.log('🥐 Cadastrando produtos da categoria Lanches...')
  for (const item of lanchesProducts) {
    const product = await prisma.product.upsert({
      where: { slug: item.slug },
      update: {
        name: item.name,
        price: item.price,
        description: item.description,
        categoryId: catLanches.id,
        type: 'simples',
        maxFlavors: 1,
        active: true,
        hasExtras: false,
      },
      create: {
        name: item.name,
        slug: item.slug,
        price: item.price,
        description: item.description,
        categoryId: catLanches.id,
        type: 'simples',
        maxFlavors: 1,
        active: true,
        hasExtras: false,
      },
    })
    console.log(`  🥐 [OK] ${product.name} - R$ ${product.price.toFixed(2)}`)
  }

  // 5. Produtos de Doces (Fatias)
  const docesProducts = [
    {
      name: 'Bolo de Ninho',
      slug: 'bolo-de-ninho',
      price: 10.00,
      description: 'Fatia de bolo macio com cobertura e recheio cremoso de Leite Ninho.',
    },
    {
      name: 'Bolo de Chocolate',
      slug: 'bolo-de-chocolate',
      price: 10.00,
      description: 'Fatia de bolo fofinho com recheio e cobertura generosa de chocolate.',
    },
    {
      name: 'Bolo Velvet',
      slug: 'bolo-velvet',
      price: 10.00,
      description: 'Fatia de bolo estilo Red Velvet macio com recheio aveludado.',
    },
    {
      name: 'Bolo Pudim',
      slug: 'bolo-pudim',
      price: 12.00,
      description: 'Combinação perfeita de bolo fofinho com cobertura de pudim tradicional e calda.',
    },
    {
      name: 'Pudim',
      slug: 'pudim',
      price: 6.00,
      description: 'Pudim de leite condensado artesanal lisinho e com calda de caramelo.',
    },
    {
      name: 'Delícia de Abacaxi',
      slug: 'delicia-de-abacaxi',
      price: 7.00,
      description: 'Sobremesa gelada em camadas com creme suave e pedaços de abacaxi cozido.',
    },
    {
      name: 'Tortilete Kinder Bueno',
      slug: 'tortilete-kinder-bueno',
      price: 4.00,
      description: 'Tortilete doce crocante com recheio cremoso sabor Kinder Bueno.',
    },
    {
      name: 'Sonho de Valsa',
      slug: 'sonho-de-valsa',
      price: 7.00,
      description: 'Sobremesa cremosa especial com pedaços de bombom Sonho de Valsa.',
    },
    {
      name: 'Bolo de Pote',
      slug: 'bolo-de-pote',
      price: 8.00,
      description: 'Bolo de pote artesanal montado com camadas de massa fofinha e recheio cremoso.',
    },
    {
      name: 'Empada Romeu e Julieta',
      slug: 'empada-romeu-e-julieta',
      price: 4.00,
      description: 'Empadinha doce tradicional com recheio clássico de queijo e goiabada cascão.',
    },
  ]

  console.log('\n🍰 Cadastrando produtos da categoria Doces (Fatias)...')
  for (const item of docesProducts) {
    const product = await prisma.product.upsert({
      where: { slug: item.slug },
      update: {
        name: item.name,
        price: item.price,
        description: item.description,
        categoryId: catDoces.id,
        type: 'simples',
        maxFlavors: 1,
        active: true,
        hasExtras: false,
      },
      create: {
        name: item.name,
        slug: item.slug,
        price: item.price,
        description: item.description,
        categoryId: catDoces.id,
        type: 'simples',
        maxFlavors: 1,
        active: true,
        hasExtras: false,
      },
    })
    console.log(`  🍰 [OK] ${product.name} - R$ ${product.price.toFixed(2)}`)
  }

  console.log('\n🎉 Cadastro de Lanches e Doces (Fatias) concluído com sucesso!')
}

main()
  .catch((e) => {
    console.error('❌ Erro no cadastro:', e)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
