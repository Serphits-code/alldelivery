import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import * as evo from '@/lib/evolution-api'

/**
 * POST /api/whatsapp/contacts/profile-pics
 * Batch fetch profile pictures for contacts
 */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}))
  const contactIds = body.contactIds as string[] | undefined
  const limit = Math.min(body.limit || 50, 100)

  const instances = await prisma.whatsAppInstance.findMany({
    where: { status: 'connected' },
  })

  if (instances.length === 0) {
    return NextResponse.json({ error: 'Nenhuma instância conectada' }, { status: 400 })
  }

  let contacts
  if (contactIds && contactIds.length > 0) {
    contacts = await prisma.whatsAppContact.findMany({
      where: { id: { in: contactIds } },
      include: { instance: true },
    })
  } else {
    // Fetch contacts without profile pictures, prioritizing recent conversations
    contacts = await prisma.whatsAppContact.findMany({
      where: {
        profilePicUrl: null,
        instance: { status: 'connected' },
        NOT: [
          { jid: { contains: '@lid' } },
          { jid: { contains: '@g.us' } },
        ],
      },
      include: { instance: true },
      orderBy: { lastMessageAt: 'desc' },
      take: limit,
    })
  }

  let total = 0
  let updated = 0
  let failed = 0

  for (const contact of contacts) {
    if (!contact.instance) continue
    total++

    try {
      const picUrl = await evo.fetchProfilePicUrl(contact.instance.name, contact.phone)
      if (picUrl) {
        await prisma.whatsAppContact.update({
          where: { id: contact.id },
          data: { profilePicUrl: picUrl },
        })
        updated++
      }
    } catch {
      failed++
    }

    // Delay 200ms between requests to avoid rate-limiting
    await new Promise((r) => setTimeout(r, 200))
  }

  return NextResponse.json({ total, updated, failed })
}
