/**
 * fix-lid-contacts.js
 * 3-phase correction script for WhatsApp contacts:
 *   Phase 1: Resolve LIDs via Evolution API
 *   Phase 2: Fix wrong names (pushName from owner assigned to contacts)
 *   Phase 3: Process pending messages
 *
 * Usage:
 *   node prisma/fix-lid-contacts.js
 *   DRY_RUN=1 node prisma/fix-lid-contacts.js
 */

const { PrismaClient } = require('@prisma/client')

const EVOLUTION_URL = process.env.EVOLUTION_API_URL || 'http://localhost:8084'
const EVOLUTION_KEY = process.env.EVOLUTION_API_KEY || ''
const DRY_RUN = process.env.DRY_RUN === '1'

const prisma = new PrismaClient()

function isLidNumber(phone) {
  const clean = phone.replace(/\D/g, '')
  if (clean.length >= 14) return true
  if (clean.length === 13 && !clean.startsWith('55')) return true
  return false
}

function isValidPhoneNumber(phone) {
  const clean = phone.replace(/\D/g, '')
  if (clean.length >= 14 || clean.length < 8) return false
  if (clean.startsWith('55')) return clean.length >= 12 && clean.length <= 13
  if (clean.length >= 13) return false
  return true
}

async function findContactByLidApi(instanceName, lidNumber) {
  try {
    const res = await fetch(`${EVOLUTION_URL}/chat/findContacts/${instanceName}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: EVOLUTION_KEY },
      body: JSON.stringify({ where: {} }),
    })
    if (!res.ok) return null
    const contacts = await res.json()
    if (!Array.isArray(contacts)) return null

    const lidJid = `${lidNumber}@lid`
    for (const c of contacts) {
      if (c.lid === lidJid || c.lid === lidNumber || c.id === lidJid) {
        const rjid = c.remoteJid || c.id || ''
        if (rjid.includes('@s.whatsapp.net')) {
          return rjid.split('@')[0]
        }
      }
    }
  } catch (err) {
    console.error('API error:', err.message)
  }
  return null
}

async function phase1ResolveIDs() {
  console.log('\n=== PHASE 1: Resolve LID contacts ===\n')

  const instances = await prisma.whatsAppInstance.findMany()
  const instanceName = instances[0]?.name
  if (!instanceName) {
    console.log('No instance found, skipping')
    return
  }

  // Find contacts where phone is a LID (not in lidPhone)
  const allContacts = await prisma.whatsAppContact.findMany({
    include: { _count: { select: { messages: true } } },
  })

  const lidContacts = allContacts.filter(c => isLidNumber(c.phone))
  console.log(`Found ${lidContacts.length} contacts with LID as phone`)

  let resolved = 0, merged = 0, deleted = 0, kept = 0

  for (const contact of lidContacts) {
    const lidNumber = contact.phone
    console.log(`\nProcessing LID contact: ${contact.id} (phone=${lidNumber}, msgs=${contact._count.messages})`)

    // Try to resolve via API
    const realPhone = await findContactByLidApi(instanceName, lidNumber)

    if (realPhone && isValidPhoneNumber(realPhone)) {
      // Check if real contact already exists
      const existingReal = await prisma.whatsAppContact.findFirst({
        where: { phone: realPhone, id: { not: contact.id } },
      })

      if (existingReal) {
        // MERGE: transfer messages to real contact, delete LID contact
        console.log(`  → MERGE into existing contact ${existingReal.id} (phone=${realPhone})`)
        if (!DRY_RUN) {
          await prisma.whatsAppMessage.updateMany({
            where: { contactId: contact.id },
            data: { contactId: existingReal.id },
          })
          await prisma.whatsAppContact.delete({ where: { id: contact.id } }).catch(() => {})
        }
        merged++
      } else {
        // UPDATE: change phone to real, save LID in lidPhone
        console.log(`  → UPDATE phone to ${realPhone}`)
        if (!DRY_RUN) {
          await prisma.whatsAppContact.update({
            where: { id: contact.id },
            data: {
              phone: realPhone,
              jid: `${realPhone}@s.whatsapp.net`,
              lidPhone: lidNumber,
            },
          })
        }
        resolved++
      }
    } else {
      // Check if DB has a lidPhone mapping
      const mappedContact = await prisma.whatsAppContact.findFirst({
        where: { lidPhone: lidNumber, id: { not: contact.id } },
      })

      if (mappedContact) {
        // MERGE via DB mapping
        console.log(`  → MERGE via DB mapping into ${mappedContact.id} (phone=${mappedContact.phone})`)
        if (!DRY_RUN) {
          await prisma.whatsAppMessage.updateMany({
            where: { contactId: contact.id },
            data: { contactId: mappedContact.id },
          })
          await prisma.whatsAppContact.delete({ where: { id: contact.id } }).catch(() => {})
        }
        merged++
      } else if (contact._count.messages === 0) {
        // DELETE orphan without messages
        console.log(`  → DELETE (orphan, 0 messages)`)
        if (!DRY_RUN) {
          await prisma.whatsAppContact.delete({ where: { id: contact.id } }).catch(() => {})
        }
        deleted++
      } else {
        console.log(`  → KEEP (unresolvable, ${contact._count.messages} messages)`)
        kept++
      }
    }
  }

  console.log(`\nPhase 1 results: resolved=${resolved}, merged=${merged}, deleted=${deleted}, kept=${kept}`)
}

async function phase2FixWrongNames() {
  console.log('\n=== PHASE 2: Fix wrong names ===\n')

  // Find contacts with names but ONLY outgoing messages (never received from them)
  const contacts = await prisma.whatsAppContact.findMany({
    where: {
      name: { not: null },
    },
    include: {
      _count: {
        select: {
          messages: { where: { fromMe: false } },
        },
      },
    },
  })

  let cleared = 0
  for (const contact of contacts) {
    if (contact._count.messages === 0 && contact.name) {
      console.log(`  Clearing name "${contact.name}" from contact ${contact.phone} (0 incoming messages)`)
      if (!DRY_RUN) {
        await prisma.$executeRaw`
          UPDATE "whatsapp_contacts" SET name = NULL WHERE id = ${contact.id}
        `
      }
      cleared++
    }
  }

  console.log(`\nPhase 2 results: cleared=${cleared} names`)
}

async function phase3ProcessPending() {
  console.log('\n=== PHASE 3: Process pending messages ===\n')

  const pending = await prisma.whatsAppPendingMessage.findMany({
    orderBy: { createdAt: 'asc' },
  })

  console.log(`Found ${pending.length} pending messages`)

  let processed = 0, stale = 0

  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)

  for (const p of pending) {
    // Check if mapping was discovered
    const mapped = await prisma.whatsAppContact.findFirst({
      where: { lidPhone: p.lidNumber },
    })

    if (mapped) {
      console.log(`  Pending ${p.id}: LID ${p.lidNumber} → resolved to ${mapped.phone}`)
      if (!DRY_RUN) {
        // The webhook will reprocess when triggered — just delete the pending
        await prisma.whatsAppPendingMessage.delete({ where: { id: p.id } })
      }
      processed++
    } else if (p.createdAt < sevenDaysAgo) {
      console.log(`  Pending ${p.id}: stale (${p.createdAt.toISOString()}), deleting`)
      if (!DRY_RUN) {
        await prisma.whatsAppPendingMessage.delete({ where: { id: p.id } })
      }
      stale++
    } else {
      // Try API resolution
      const instances = await prisma.whatsAppInstance.findMany()
      const instanceName = instances[0]?.name
      if (instanceName) {
        const realPhone = await findContactByLidApi(instanceName, p.lidNumber)
        if (realPhone && isValidPhoneNumber(realPhone)) {
          console.log(`  Pending ${p.id}: resolved ${p.lidNumber} → ${realPhone} via API`)
          if (!DRY_RUN) {
            // Save mapping
            const contact = await prisma.whatsAppContact.findFirst({
              where: { phone: realPhone },
            })
            if (contact) {
              await prisma.whatsAppContact.update({
                where: { id: contact.id },
                data: { lidPhone: p.lidNumber },
              })
            }
            await prisma.whatsAppPendingMessage.delete({ where: { id: p.id } })
          }
          processed++
        }
      }
    }
  }

  console.log(`\nPhase 3 results: processed=${processed}, stale=${stale}`)
}

async function main() {
  console.log(`\n🔧 WhatsApp Contact Fix Script ${DRY_RUN ? '(DRY RUN)' : '(LIVE)'}\n`)

  await phase1ResolveIDs()
  await phase2FixWrongNames()
  await phase3ProcessPending()

  console.log('\n✅ Done!\n')
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect())
