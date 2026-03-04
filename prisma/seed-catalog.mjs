/**
 * Seed script: clear catalog (categories, products, ingredients, extras)
 * and insert the burger restaurant data.
 *
 * Run: node prisma/seed-catalog.mjs
 */

import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()

// ─── helpers ────────────────────────────────────────────────────────────────

function slug(name) {
  return name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

// ─── 1. CLEAR CATALOG (cascade through FK deps) ─────────────────────────────

async function clearCatalog() {
  // Use raw TRUNCATE CASCADE so FK deps (order_items etc.) are handled
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE
    product_ingredients,
    product_extras,
    order_item_extras,
    order_items,
    orders,
    products,
    categories,
    ingredients,
    extras
    CASCADE`)
  console.log('✓ Catalog cleared')
}

// ─── 2. CATEGORIES ──────────────────────────────────────────────────────────

const CATEGORIES = [
  'Cachorro-Quente',
  'Burgers',
  'Acompanhamentos',
  'Bebidas',
  'Milk-Shakes',
]

async function seedCategories() {
  const created = {}
  for (let i = 0; i < CATEGORIES.length; i++) {
    const name = CATEGORIES[i]
    const cat = await prisma.category.create({
      data: { name, slug: slug(name), order: i, active: true },
    })
    created[name] = cat.id
    console.log(`  cat: ${name}`)
  }
  return created
}

// ─── 3. INGREDIENTS ─────────────────────────────────────────────────────────

const INGREDIENT_NAMES = [
  'Carne artesanal',
  'Alface',
  'Tomate',
  'Barbecue',
  'Maionese especial',
  'Queijo mussarela',
  'Calabresa',
  'Bacon',
  'Queijo cheddar',
  'Cebola caramelizada',
  'Filé de frango',
  'Queijo coalho',
  'Filé de carne',
  'Doritos',
  'Cebolas empanadas',
  'Creme cheese',
  'Queijo cheddar cremoso',
  'Ovo',
  'Boi',
  'Frango',
  'Salsicha',
  'Cebola',
  'Milho',
  'Ervilha',
  'Catupiry',
  'Azeitona',
  'Batata',
  'Queijo ralado',
]

async function seedIngredients() {
  const created = {}
  for (const name of INGREDIENT_NAMES) {
    const ing = await prisma.ingredient.create({ data: { name } })
    created[name.toLowerCase()] = ing.id
    console.log(`  ingredient: ${name}`)
  }
  return created
}

// ─── 4. EXTRAS (adicionais) ──────────────────────────────────────────────────

const EXTRAS = [
  { name: 'Carne Artesanal 100g', price: 6.00 },
  { name: 'Queijo Mussarela',     price: 3.00 },
  { name: 'Queijo Cheddar',       price: 3.00 },
  { name: 'Queijo Coalho',        price: 3.00 },
  { name: 'Bacon',                price: 3.00 },
  { name: 'Calabresa',            price: 3.00 },
  { name: 'Cebola Caramelizada',  price: 3.00 },
]

async function seedExtras() {
  const created = {}
  for (const e of EXTRAS) {
    const extra = await prisma.extra.create({ data: { name: e.name, price: e.price, active: true } })
    created[e.name.toLowerCase()] = extra.id
    console.log(`  extra: ${e.name} — R$ ${e.price.toFixed(2)}`)
  }
  return created
}

// ─── 5. BURGERS ──────────────────────────────────────────────────────────────

// Each product: { name, price, description, ingredients: [key in INGREDIENT_NAMES (lowercase)] }
const BURGERS = [
  {
    name: 'Hambúrger',
    price: 13.00,
    description: 'Pão tasteful, carne artesanal 120g, alface, tomate, barbecue, maionese especial.',
    ingredients: ['carne artesanal', 'alface', 'tomate', 'barbecue', 'maionese especial'],
  },
  {
    name: 'X-Burger',
    price: 15.00,
    description: 'Pão tasteful, carne artesanal 120g, queijo mussarela, alface, tomate, barbecue, maionese especial.',
    ingredients: ['carne artesanal', 'queijo mussarela', 'alface', 'tomate', 'barbecue', 'maionese especial'],
  },
  {
    name: 'X-Calabresa',
    price: 17.00,
    description: 'Pão tasteful, carne artesanal 120g, queijo mussarela, calabresa, alface, tomate, barbecue, maionese especial.',
    ingredients: ['carne artesanal', 'queijo mussarela', 'calabresa', 'alface', 'tomate', 'barbecue', 'maionese especial'],
  },
  {
    name: 'X-Bacon',
    price: 17.00,
    description: 'Pão tasteful, carne artesanal 120g, queijo mussarela, bacon, alface, tomate, barbecue, maionese especial.',
    ingredients: ['carne artesanal', 'queijo mussarela', 'bacon', 'alface', 'tomate', 'barbecue', 'maionese especial'],
  },
  {
    name: 'Burger Cheddar',
    price: 18.00,
    description: 'Pão tasteful, carne artesanal 120g, queijo cheddar, cebola caramelizada, alface, tomate, maionese especial.',
    ingredients: ['carne artesanal', 'queijo cheddar', 'cebola caramelizada', 'alface', 'tomate', 'maionese especial'],
  },
  {
    name: 'X-Frango',
    price: 17.00,
    description: 'Pão tasteful, 120g de filé de frango, queijo mussarela, alface, tomate, barbecue, maionese especial.',
    ingredients: ['filé de frango', 'queijo mussarela', 'alface', 'tomate', 'barbecue', 'maionese especial'],
  },
  {
    name: 'X-Coalho',
    price: 18.00,
    description: 'Pão tasteful, carne artesanal 120g, queijo coalho, alface, tomate, barbecue, maionese especial.',
    ingredients: ['carne artesanal', 'queijo coalho', 'alface', 'tomate', 'barbecue', 'maionese especial'],
  },
  {
    name: 'X-3 Queijos',
    price: 18.00,
    description: 'Pão tasteful, carne artesanal 120g, queijo mussarela, queijo cheddar, queijo coalho, alface, tomate, barbecue, maionese especial.',
    ingredients: ['carne artesanal', 'queijo mussarela', 'queijo cheddar', 'queijo coalho', 'alface', 'tomate', 'barbecue', 'maionese especial'],
  },
  {
    name: 'X-Filé',
    price: 18.00,
    description: 'Pão tasteful, 120g de filé de carne, queijo mussarela, alface, tomate, barbecue, maionese especial.',
    ingredients: ['filé de carne', 'queijo mussarela', 'alface', 'tomate', 'barbecue', 'maionese especial'],
  },
  {
    name: 'Granada',
    price: 19.00,
    description: 'Pão tasteful, carne artesanal 120g, queijo cheddar, doritos, alface, tomate, barbecue, maionese especial.',
    ingredients: ['carne artesanal', 'queijo cheddar', 'doritos', 'alface', 'tomate', 'barbecue', 'maionese especial'],
  },
  {
    name: 'X-Onion',
    price: 19.00,
    description: 'Pão tasteful, carne artesanal 120g, queijo cheddar, cebolas empanadas, alface, tomate, barbecue, maionese especial.',
    ingredients: ['carne artesanal', 'queijo cheddar', 'cebolas empanadas', 'alface', 'tomate', 'barbecue', 'maionese especial'],
  },
  {
    name: 'Cheeseburger',
    price: 20.00,
    description: 'Pão tasteful, carne artesanal 120g, creme cheese, bacon, alface, tomate, barbecue, maionese especial.',
    ingredients: ['carne artesanal', 'creme cheese', 'bacon', 'alface', 'tomate', 'barbecue', 'maionese especial'],
  },
  {
    name: 'Cheddar Bacon',
    price: 20.00,
    description: 'Pão tasteful, carne artesanal 120g, queijo cheddar cremoso, bacon, alface, tomate, maionese especial.',
    ingredients: ['carne artesanal', 'queijo cheddar cremoso', 'bacon', 'alface', 'tomate', 'maionese especial'],
  },
  {
    name: 'X-Tudo',
    price: 20.00,
    description: 'Pão tasteful, carne artesanal 120g, queijo mussarela, bacon, calabresa, ovo, alface, tomate, barbecue, maionese especial.',
    ingredients: ['carne artesanal', 'queijo mussarela', 'bacon', 'calabresa', 'ovo', 'alface', 'tomate', 'barbecue', 'maionese especial'],
  },
  {
    name: 'Dinamite',
    price: 27.00,
    description: 'Pão tasteful, 3 carnes artesanais 120g, queijo cheddar, alface, tomate, barbecue, maionese especial.',
    ingredients: ['carne artesanal', 'queijo cheddar', 'alface', 'tomate', 'barbecue', 'maionese especial'],
  },
]

async function seedBurgers(categoryId, ingredientMap) {
  // All burgers will have all extras available
  const allExtraIds = await prisma.extra.findMany({ select: { id: true } })

  for (let i = 0; i < BURGERS.length; i++) {
    const b = BURGERS[i]

    // Map ingredient names to IDs (case-insensitive)
    const ingredientIds = b.ingredients
      .map((name) => ingredientMap[name.toLowerCase()])
      .filter(Boolean)

    const product = await prisma.product.create({
      data: {
        name: b.name,
        slug: slug(b.name),
        description: b.description,
        price: b.price,
        active: true,
        hasExtras: true,
        categoryId,
        ingredients: {
          create: ingredientIds.map((ingredientId) => ({ ingredientId })),
        },
        extras: {
          create: allExtraIds.map(({ id }) => ({ extraId: id })),
        },
      },
    })
    console.log(`  burger: ${b.name} — R$ ${b.price.toFixed(2)} (${ingredientIds.length} ingredients)`)
  }
}

// ─── MAIN ────────────────────────────────────────────────────────────────────

async function main() {
  console.log('\n🗑  Clearing catalog...')
  await clearCatalog()

  console.log('\n📂 Seeding categories...')
  const categoryMap = await seedCategories()

  console.log('\n🥬 Seeding ingredients...')
  const ingredientMap = await seedIngredients()

  console.log('\n➕ Seeding extras...')
  await seedExtras()

  console.log('\n🍔 Seeding burgers...')
  await seedBurgers(categoryMap['Burgers'], ingredientMap)

  console.log('\n✅ Done!')
}

main()
  .catch((e) => { console.error(e); process.exit(1) })
  .finally(() => prisma.$disconnect())
