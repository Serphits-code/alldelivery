/**
 * audit-contacts.js
 * Diagnostic script: lists orphans, LIDs, duplicates, and contact stats
 *
 * Usage:
 *   node prisma/audit-contacts.js
 */

const { PrismaClient } = require('@prisma/client')

const prisma = new PrismaClient()

function isLidNumber(phone) {
  const clean = phone.replace(/\D/g, '')
  return clean.length >= 14 || (clean.length === 13 && !clean.startsWith('55'))
}

function isValidPhoneNumber(phone) {
  const clean = phone.replace(/\D/g, '')
  if (clean.length >= 14 || clean.length < 8) return false
  if (clean.startsWith('55')) return clean.length >= 12 && clean.length <= 13
  return clean.length < 13
}

async function main() {
  console.log('\n📊 WhatsApp Contacts Audit\n')

  // Total stats
  const totalContacts = await prisma.whatsAppContact.count()
  const totalMessages = await prisma.whatsAppMessage.count()
  const totalPending = await prisma.whatsAppPendingMessage.count()
  const totalInstances = await prisma.whatsAppInstance.count()

  console.log(`Instances: ${totalInstances}`)
  console.log(`Contacts:  ${totalContacts}`)
  console.log(`Messages:  ${totalMessages}`)
  console.log(`Pending:   ${totalPending}\n`)

  // Contacts by type
  const allContacts = await prisma.whatsAppContact.findMany({
    include: { _count: { select: { messages: true } } },
  })

  const lidContacts = allContacts.filter(c => isLidNumber(c.phone))
  const validContacts = allContacts.filter(c => isValidPhoneNumber(c.phone))
  const invalidContacts = allContacts.filter(c => !isValidPhoneNumber(c.phone) && !isLidNumber(c.phone))
  const noInstance = allContacts.filter(c => !c.instanceId)
  const withLidPhone = allContacts.filter(c => c.lidPhone)
  const withName = allContacts.filter(c => c.name)
  const withProfilePic = allContacts.filter(c => c.profilePicUrl)
  const withMessages = allContacts.filter(c => c._count.messages > 0)
  const withLastMsg = allContacts.filter(c => c.lastMessageAt)

  console.log('=== Contact Breakdown ===')
  console.log(`Valid phone:    ${validContacts.length}`)
  console.log(`LID as phone:   ${lidContacts.length}`)
  console.log(`Invalid phone:  ${invalidContacts.length}`)
  console.log(`No instance:    ${noInstance.length}`)
  console.log(`Has lidPhone:   ${withLidPhone.length}`)
  console.log(`Has name:       ${withName.length}`)
  console.log(`Has profile pic:${withProfilePic.length}`)
  console.log(`Has messages:   ${withMessages.length}`)
  console.log(`Has lastMsgAt:  ${withLastMsg.length}\n`)

  // LID contacts detail
  if (lidContacts.length > 0) {
    console.log('=== LID Contacts ===')
    for (const c of lidContacts.slice(0, 20)) {
      console.log(`  ${c.id} | phone=${c.phone} | msgs=${c._count.messages} | name=${c.name || 'null'} | lidPhone=${c.lidPhone || 'null'}`)
    }
    if (lidContacts.length > 20) console.log(`  ... and ${lidContacts.length - 20} more`)
    console.log()
  }

  // Orphan contacts (no instance)
  if (noInstance.length > 0) {
    console.log('=== Orphan Contacts (no instance) ===')
    for (const c of noInstance.slice(0, 10)) {
      console.log(`  ${c.id} | phone=${c.phone} | msgs=${c._count.messages}`)
    }
    if (noInstance.length > 10) console.log(`  ... and ${noInstance.length - 10} more`)
    console.log()
  }

  // Duplicate phones
  const phoneCount = new Map()
  for (const c of allContacts) {
    phoneCount.set(c.phone, (phoneCount.get(c.phone) || 0) + 1)
  }
  const duplicates = [...phoneCount.entries()].filter(([, count]) => count > 1)
  if (duplicates.length > 0) {
    console.log('=== Duplicate Phones ===')
    for (const [phone, count] of duplicates.slice(0, 20)) {
      console.log(`  ${phone}: ${count} contacts`)
    }
    console.log()
  }

  // Pending messages by LID
  if (totalPending > 0) {
    const pending = await prisma.whatsAppPendingMessage.groupBy({
      by: ['lidNumber'],
      _count: { id: true },
      orderBy: { _count: { id: 'desc' } },
      take: 20,
    })
    console.log('=== Pending Messages by LID ===')
    for (const p of pending) {
      const mapped = await prisma.whatsAppContact.findFirst({
        where: { lidPhone: p.lidNumber },
        select: { phone: true },
      })
      console.log(`  ${p.lidNumber}: ${p._count.id} msgs ${mapped ? `(mapped → ${mapped.phone})` : '(unresolved)'}`)
    }
    console.log()
  }

  // Message stats
  const fromMe = await prisma.whatsAppMessage.count({ where: { fromMe: true } })
  const received = await prisma.whatsAppMessage.count({ where: { fromMe: false } })
  const withMedia = await prisma.whatsAppMessage.count({ where: { mediaUrl: { not: null } } })

  console.log('=== Message Stats ===')
  console.log(`Sent (fromMe):  ${fromMe}`)
  console.log(`Received:       ${received}`)
  console.log(`With media:     ${withMedia}`)

  console.log('\n✅ Audit complete\n')
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect())
