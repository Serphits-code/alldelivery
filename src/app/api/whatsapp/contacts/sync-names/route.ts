import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import * as evo from '@/lib/evolution-api'

/**
 * POST /api/whatsapp/contacts/sync-names
 * Sync contact names from the phone's address book (trusted names)
 */
export async function POST(req: NextRequest) {
  const instances = await prisma.whatsAppInstance.findMany({
    where: { status: 'connected' },
  })

  if (instances.length === 0) {
    return NextResponse.json({ error: 'Nenhuma instância conectada' }, { status: 400 })
  }

  let checked = 0
  let updated = 0

  for (const instance of instances) {
    const result = await evo.fetchContacts(instance.name)
    if (!result.ok || !Array.isArray(result.data)) continue

    const evoContacts = result.data as Array<{
      remoteJid?: string; id?: string
      pushName?: string; notify?: string; verifiedName?: string
    }>

    for (const ec of evoContacts) {
      const jid = ec.remoteJid || ec.id || ''
      if (!jid || evo.isGroupJid(jid) || evo.isLidJid(jid) || jid === 'status@broadcast') continue

      const phone = evo.jidToPhone(jid)
      if (!evo.isValidPhoneNumber(phone)) continue

      // Trusted name: from address book (notify, verifiedName)
      const trustedName = ec.notify || ec.verifiedName || ec.pushName
      if (!trustedName) continue

      checked++

      const dbContact = await prisma.whatsAppContact.findFirst({
        where: {
          phone: evo.normalizePhone(phone),
          instanceId: instance.id,
        },
      })

      if (dbContact && !dbContact.name) {
        // Use raw SQL to NOT update updatedAt (preserves ordering by activity)
        await prisma.$executeRaw`
          UPDATE "whatsapp_contacts"
          SET name = ${trustedName}
          WHERE id = ${dbContact.id}
        `
        updated++
      }
    }
  }

  return NextResponse.json({ checked, updated, instances: instances.length })
}
