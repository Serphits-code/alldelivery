import { PrismaClient } from '@prisma/client'
import bcrypt from 'bcryptjs'

const prisma = new PrismaClient()

async function main() {
  console.log('🌱 Seeding database...')

  // Create admin user
  const adminPassword = await bcrypt.hash('admin123', 10)
  const admin = await prisma.user.upsert({
    where: { email: 'admin@alldelivery.com' },
    update: {},
    create: {
      name: 'Administrador',
      email: 'admin@alldelivery.com',
      password: adminPassword,
      role: 'admin',
      active: true,
    },
  })
  console.log(`✅ Admin: ${admin.email}`)

  // Create waiter
  const garcomPassword = await bcrypt.hash('garcom123', 10)
  await prisma.user.upsert({
    where: { email: 'garcom@alldelivery.com' },
    update: {},
    create: {
      name: 'Garçom',
      email: 'garcom@alldelivery.com',
      password: garcomPassword,
      role: 'garcom',
      active: true,
    },
  })
  console.log('✅ Garçom criado')

  // Create driver
  const driverPassword = await bcrypt.hash('entregador123', 10)
  await prisma.user.upsert({
    where: { email: 'entregador@alldelivery.com' },
    update: {},
    create: {
      name: 'Entregador',
      email: 'entregador@alldelivery.com',
      password: driverPassword,
      role: 'entregador',
      active: true,
    },
  })
  console.log('✅ Entregador criado')

  // Categories
  const categories = await Promise.all([
    prisma.category.upsert({
      where: { slug: 'lanches' },
      update: {},
      create: { name: 'Lanches', slug: 'lanches', order: 1, active: true },
    }),
    prisma.category.upsert({
      where: { slug: 'pizzas' },
      update: {},
      create: { name: 'Pizzas', slug: 'pizzas', order: 2, active: true },
    }),
    prisma.category.upsert({
      where: { slug: 'bebidas' },
      update: {},
      create: { name: 'Bebidas', slug: 'bebidas', order: 3, active: true },
    }),
    prisma.category.upsert({
      where: { slug: 'sobremesas' },
      update: {},
      create: { name: 'Sobremesas', slug: 'sobremesas', order: 4, active: true },
    }),
  ])
  console.log(`✅ ${categories.length} categorias`)

  // Ingredients
  const ingredientNames = [
    'Alface', 'Tomate', 'Queijo', 'Presunto', 'Bacon',
    'Cebola', 'Milho', 'Azeitona', 'Orégano', 'Calabresa',
    'Frango', 'Catupiry', 'Mussarela', 'Cheddar', 'Molho especial',
  ]
  const ingredients = await Promise.all(
    ingredientNames.map((name) =>
      prisma.ingredient.upsert({
        where: { name },
        update: {},
        create: { name },
      })
    )
  )
  console.log(`✅ ${ingredients.length} ingredientes`)

  // Extras
  const extrasData = [
    { name: 'Bacon extra', price: 4.00 },
    { name: 'Queijo extra', price: 3.00 },
    { name: 'Cheddar extra', price: 3.50 },
    { name: 'Ovo', price: 2.00 },
    { name: 'Catupiry extra', price: 4.00 },
    { name: 'Borda recheada', price: 6.00 },
  ]
  const extras = await Promise.all(
    extrasData.map((e) =>
      prisma.extra.upsert({
        where: { name: e.name },
        update: {},
        create: { name: e.name, price: e.price, active: true },
      })
    )
  )
  console.log(`✅ ${extras.length} adicionais`)

  // Products
  const productsData = [
    { name: 'X-Burger', slug: 'x-burger', price: 18.90, categorySlug: 'lanches', desc: 'Hambúrguer artesanal com queijo, alface e tomate', featured: true },
    { name: 'X-Bacon', slug: 'x-bacon', price: 22.90, categorySlug: 'lanches', desc: 'Hambúrguer com bacon crocante e cheddar', featured: true },
    { name: 'X-Tudo', slug: 'x-tudo', price: 28.90, categorySlug: 'lanches', desc: 'Hambúrguer completo com todos os ingredientes', featured: false },
    { name: 'Pizza Margherita', slug: 'pizza-margherita', price: 39.90, categorySlug: 'pizzas', desc: 'Molho de tomate, mussarela, manjericão fresco', featured: true },
    { name: 'Pizza Calabresa', slug: 'pizza-calabresa', price: 42.90, categorySlug: 'pizzas', desc: 'Calabresa fatiada, cebola e azeitona', featured: false },
    { name: 'Pizza Frango c/ Catupiry', slug: 'pizza-frango-catupiry', price: 44.90, categorySlug: 'pizzas', desc: 'Frango desfiado com catupiry cremoso', featured: true },
    { name: 'Coca-Cola 350ml', slug: 'coca-cola-350', price: 6.00, categorySlug: 'bebidas', desc: 'Coca-Cola lata gelada', featured: false },
    { name: 'Guaraná Antárctica 350ml', slug: 'guarana-antartica-350', price: 5.50, categorySlug: 'bebidas', desc: 'Guaraná Antárctica lata gelada', featured: false },
    { name: 'Suco Natural 500ml', slug: 'suco-natural-500', price: 9.90, categorySlug: 'bebidas', desc: 'Suco natural da fruta', featured: false },
    { name: 'Pudim', slug: 'pudim', price: 12.90, categorySlug: 'sobremesas', desc: 'Pudim de leite condensado caseiro', featured: false },
    { name: 'Brownie', slug: 'brownie', price: 14.90, categorySlug: 'sobremesas', desc: 'Brownie de chocolate com sorvete', featured: true },
  ]

  for (const p of productsData) {
    const cat = categories.find((c) => c.slug === p.categorySlug)
    if (!cat) continue

    await prisma.product.upsert({
      where: { slug: p.slug },
      update: {},
      create: {
        name: p.name,
        slug: p.slug,
        description: p.desc,
        price: p.price,
        categoryId: cat.id,
        active: true,
        featured: p.featured,
        hasExtras: ['lanches', 'pizzas'].includes(p.categorySlug),
      },
    })
  }
  console.log(`✅ ${productsData.length} produtos`)

  // Comandas
  for (let i = 1; i <= 20; i++) {
    await prisma.comanda.upsert({
      where: { number: i },
      update: {},
      create: { number: i, status: 'livre' },
    })
  }
  console.log('✅ 20 comandas')

  // Default settings
  const defaultSettings = [
    { key: 'store_name', value: 'AllDelivery' },
    { key: 'store_phone', value: '(11) 99999-9999' },
    { key: 'store_address', value: 'Rua Exemplo, 123' },
    { key: 'primary_color', value: '#E63946' },
    { key: 'city', value: 'São Paulo' },
    { key: 'delivery_enabled', value: 'true' },
    { key: 'store_lat', value: '-23.5505' },
    { key: 'store_lng', value: '-46.6333' },
  ]

  for (const s of defaultSettings) {
    await prisma.setting.upsert({
      where: { key: s.key },
      update: {},
      create: s,
    })
  }
  console.log('✅ Configurações padrão')

  console.log('\n🎉 Seed complete!')
  console.log('📧 Login: admin@alldelivery.com / admin123')
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(() => prisma.$disconnect())
