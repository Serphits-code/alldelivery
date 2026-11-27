import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'
import { getToken } from 'next-auth/jwt'

export async function middleware(request: NextRequest) {
  const token = await getToken({ req: request })
  const { pathname } = request.nextUrl

  // Public routes
  if (
    pathname === '/' ||
    pathname.startsWith('/cardapio') ||
    pathname.startsWith('/carrinho') ||
    pathname.startsWith('/checkout') ||
    pathname.startsWith('/pedido') ||
    pathname.startsWith('/api/public') ||
    pathname.startsWith('/api/auth') ||
    pathname.startsWith('/api/whatsapp/webhook') ||
    pathname.startsWith('/api/print') ||
    pathname.startsWith('/login') ||
    pathname.startsWith('/_next') ||
    pathname.startsWith('/uploads') ||
    pathname.includes('.')
  ) {
    return NextResponse.next()
  }

  // Auth required
  if (!token) {
    const loginUrl = new URL('/login', request.url)
    loginUrl.searchParams.set('callbackUrl', pathname)
    return NextResponse.redirect(loginUrl)
  }

  // Role-based access
  const role = token.role as string

  if (
    (pathname.startsWith('/admin/relatorios') ||
      pathname.startsWith('/api/admin/reports') ||
      pathname.startsWith('/admin/banners')) &&
    role !== 'admin'
  ) {
    if (pathname.startsWith('/api/')) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }
    const targetUrl = new URL(role === 'operador' ? '/admin' : '/login', request.url)
    if (role !== 'operador') targetUrl.searchParams.set('callbackUrl', pathname)
    return NextResponse.redirect(targetUrl)
  }

  if (pathname.startsWith('/admin') && !pathname.startsWith('/api/admin') && role !== 'admin' && role !== 'operador') {
    const loginUrl = new URL('/login', request.url)
    loginUrl.searchParams.set('callbackUrl', pathname)
    return NextResponse.redirect(loginUrl)
  }

  // /api/admin/* requires admin role (except specific endpoints accessible by garcom / operador)
  if (pathname.startsWith('/api/admin') && role !== 'admin') {
    const isAllowedForGarcom = [
      '/api/admin/comandas',
      '/api/admin/categories',
      '/api/admin/products',
      '/api/admin/orders'
    ].some((path) => pathname === path || pathname.startsWith(path + '/'))

    const isAllowedForOperador = [
      '/api/admin/summary',
      '/api/admin/cashier',
      '/api/admin/comandas',
      '/api/admin/categories',
      '/api/admin/products',
      '/api/admin/orders',
      '/api/admin/pedido-rapido'
    ].some((path) => pathname === path || pathname.startsWith(path + '/'))

    if (!((role === 'garcom' && isAllowedForGarcom) || (role === 'operador' && isAllowedForOperador))) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }
  }

  if ((pathname.startsWith('/garcom') || pathname.startsWith('/api/garcom')) && role !== 'garcom' && role !== 'admin') {
    if (pathname.startsWith('/api/')) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }
    const loginUrl = new URL('/login', request.url)
    loginUrl.searchParams.set('callbackUrl', pathname)
    return NextResponse.redirect(loginUrl)
  }

  if ((pathname.startsWith('/entregador') || pathname.startsWith('/api/entregador')) && role !== 'entregador' && role !== 'admin') {
    if (pathname.startsWith('/api/')) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }
    const loginUrl = new URL('/login', request.url)
    loginUrl.searchParams.set('callbackUrl', pathname)
    return NextResponse.redirect(loginUrl)
  }

  return NextResponse.next()
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
}
