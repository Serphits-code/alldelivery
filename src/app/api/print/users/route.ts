import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import bcrypt from 'bcryptjs'

async function verifyAuth(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const password = searchParams.get('password') || req.headers.get('x-api-password')
  if (!password) return false

  const passwordSetting = await prisma.setting.findUnique({ where: { key: 'print_api_password' } })
  return passwordSetting?.value === password
}

export async function GET(req: NextRequest) {
  const isAuthed = await verifyAuth(req)
  if (!isAuthed) {
    return NextResponse.json({ error: 'Senha inválida ou não informada' }, { status: 401 })
  }

  const users = await prisma.user.findMany({
    select: { id: true, name: true, email: true, role: true, active: true, createdAt: true },
    orderBy: { name: 'asc' },
  })

  return NextResponse.json(users)
}

export async function POST(req: NextRequest) {
  const isAuthed = await verifyAuth(req)
  if (!isAuthed) {
    return NextResponse.json({ error: 'Senha inválida ou não informada' }, { status: 401 })
  }

  try {
    const body = await req.json()
    if (body.action === 'login') {
      const { email, password } = body
      if (!email || !password) {
        return NextResponse.json({ error: 'Usuário e senha são obrigatórios' }, { status: 400 })
      }
      const user = await prisma.user.findFirst({
        where: {
          OR: [
            { email: { equals: email, mode: 'insensitive' } },
            { name: { equals: email, mode: 'insensitive' } },
          ],
          active: true,
        },
      })
      if (!user) {
        return NextResponse.json({ error: 'Usuário não encontrado ou inativo' }, { status: 401 })
      }
      const valid = await bcrypt.compare(password, user.password)
      if (!valid) {
        return NextResponse.json({ error: 'Senha incorreta' }, { status: 401 })
      }
      return NextResponse.json({
        ok: true,
        user: { id: user.id, name: user.name, email: user.email, role: user.role },
      })
    }

    const { name, email, password, role, active } = body
    if (!name || !email || !password) {
      return NextResponse.json({ error: 'Nome, login/email e senha são obrigatórios' }, { status: 400 })
    }

    const existing = await prisma.user.findUnique({ where: { email } })
    if (existing) {
      return NextResponse.json({ error: 'Login/Email já cadastrado' }, { status: 400 })
    }

    const hash = await bcrypt.hash(password, 10)
    const user = await prisma.user.create({
      data: {
        name,
        email,
        password: hash,
        role: role || 'garcom',
        active: active ?? true,
      },
      select: { id: true, name: true, email: true, role: true, active: true },
    })

    return NextResponse.json(user, { status: 201 })
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}

export async function DELETE(req: NextRequest) {
  const isAuthed = await verifyAuth(req)
  if (!isAuthed) {
    return NextResponse.json({ error: 'Senha inválida ou não informada' }, { status: 401 })
  }

  try {
    const { searchParams } = new URL(req.url)
    const id = searchParams.get('id')
    if (!id) {
      return NextResponse.json({ error: 'ID do usuário obrigatório' }, { status: 400 })
    }

    await prisma.user.delete({ where: { id } })
    return NextResponse.json({ ok: true })
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}
