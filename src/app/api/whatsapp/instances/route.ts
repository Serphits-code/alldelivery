import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import * as evo from '@/lib/evolution-api'

export async function GET() {
  const instances = await prisma.whatsAppInstance.findMany({
    orderBy: { createdAt: 'desc' },
  })
  return NextResponse.json(instances)
}

export async function POST(req: NextRequest) {
  const { action, instanceName, instanceId } = await req.json()

  switch (action) {
    case 'create': {
      const result = await evo.createInstance(instanceName)
      if (!result.ok) return NextResponse.json({ error: result.error }, { status: 500 })

      const instance = await prisma.whatsAppInstance.create({
        data: {
          name: instanceName,
          status: 'disconnected',
        },
      })
      return NextResponse.json(instance, { status: 201 })
    }

    case 'connect': {
      const inst = await prisma.whatsAppInstance.findUnique({ where: { id: instanceId } })
      if (!inst) return NextResponse.json({ error: 'Not found' }, { status: 404 })

      // Ensure webhook is configured before connecting
      await evo.setWebhook(inst.name).catch(() => {})

      const result = await evo.getQRCode(inst.name)
      return NextResponse.json(result.data)
    }

    case 'status': {
      const inst = await prisma.whatsAppInstance.findUnique({ where: { id: instanceId } })
      if (!inst) return NextResponse.json({ error: 'Not found' }, { status: 404 })

      const result = await evo.getInstanceStatus(inst.name)
      if (result.ok) {
        const d = result.data as Record<string, unknown>
        // Evolution API returns { instance: { state: 'open' | 'close' | ... } }
        const nested = d?.instance as Record<string, unknown> | undefined
        const state = nested?.state || d?.state || 'disconnected'
        await prisma.whatsAppInstance.update({
          where: { id: instanceId },
          data: { status: String(state) === 'open' ? 'connected' : 'disconnected' },
        })
      }
      return NextResponse.json(result.data)
    }

    case 'disconnect': {
      const inst = await prisma.whatsAppInstance.findUnique({ where: { id: instanceId } })
      if (!inst) return NextResponse.json({ error: 'Not found' }, { status: 404 })

      // Logout first (graceful), then delete entirely so Evolution API can't auto-reconnect
      await evo.logoutInstance(inst.name).catch(() => {})
      await evo.deleteInstance(inst.name).catch(() => {})
      await prisma.whatsAppInstance.delete({ where: { id: instanceId } })
      return NextResponse.json({ ok: true })
    }

    case 'delete': {
      const inst = await prisma.whatsAppInstance.findUnique({ where: { id: instanceId } })
      if (!inst) return NextResponse.json({ error: 'Not found' }, { status: 404 })

      await evo.deleteInstance(inst.name)
      await prisma.whatsAppInstance.delete({ where: { id: instanceId } })
      return NextResponse.json({ ok: true })
    }

    default:
      return NextResponse.json({ error: 'Invalid action' }, { status: 400 })
  }
}
