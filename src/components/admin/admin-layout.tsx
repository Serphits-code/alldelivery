'use client'

import { useState, useEffect, useCallback } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useSession, signOut } from 'next-auth/react'
import {
  LayoutDashboard,
  ClipboardList,
  Package,
  FolderOpen,
  Egg,
  PlusCircle,
  ListChecks,
  Users,
  Phone,
  MapPin,
  MapPinned,
  Hash,
  CalendarCheck,
  Settings,
  MessageCircle,
  Menu,
  X,
  LogOut,
  ChevronDown,
  Zap,
  Wallet,
  BarChart3,
  Image as ImageIcon,
} from 'lucide-react'
import { cn } from '@/lib/utils'

const adminMenu: Array<{
  href: string
  icon: typeof LayoutDashboard
  label: string
  adminOnly?: boolean
}> = [
  { href: '/admin', icon: LayoutDashboard, label: 'Dashboard' },
  { href: '/admin/relatorios', icon: BarChart3, label: 'Relatórios', adminOnly: true },
  { href: '/admin/pedidos', icon: ClipboardList, label: 'Pedidos' },
  { href: '/admin/pedido-rapido', icon: Zap, label: 'Pedido Rápido' },
  { href: '/admin/whatsapp', icon: MessageCircle, label: 'WhatsApp' },
  { href: '/admin/produtos', icon: Package, label: 'Produtos' },
  { href: '/admin/banners', icon: ImageIcon, label: 'Banners', adminOnly: true },
  { href: '/admin/categorias', icon: FolderOpen, label: 'Categorias' },
  { href: '/admin/ingredientes', icon: Egg, label: 'Ingredientes' },
  { href: '/admin/adicionais', icon: PlusCircle, label: 'Adicionais' },
  { href: '/admin/complementos', icon: ListChecks, label: 'Complementos' },
  { href: '/admin/usuarios', icon: Users, label: 'Usuários' },
  { href: '/admin/contatos', icon: Phone, label: 'Contatos' },
  { href: '/admin/zonas', icon: MapPin, label: 'Zonas de Entrega' },
  { href: '/admin/mapa', icon: MapPinned, label: 'Mapa' },
  { href: '/admin/comandas', icon: Hash, label: 'Comandas' },
  { href: '/admin/resumo', icon: Wallet, label: 'Caixa Geral' },
  { href: '/admin/resumo/caixas', icon: CalendarCheck, label: 'Todos os Caixas' },
  { href: '/admin/configuracoes', icon: Settings, label: 'Configurações' },
]

export function AdminLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const { data: session } = useSession()
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [newOrderCount, setNewOrderCount] = useState(0)

  const fetchNewOrderCount = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/orders?status=novo')
      if (res.ok) {
        const orders = await res.json()
        setNewOrderCount(orders.length)
      }
    } catch {}
  }, [])

  useEffect(() => {
    fetchNewOrderCount()
    const interval = setInterval(fetchNewOrderCount, 8000)
    return () => clearInterval(interval)
  }, [fetchNewOrderCount])

  return (
    <div className="min-h-screen bg-gray-100 dark:bg-gray-950">
      {/* Mobile sidebar overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-black/50 z-40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={cn(
          'fixed top-0 left-0 z-50 h-screen h-[100dvh] w-64 bg-white dark:bg-gray-900 border-r border-gray-200 dark:border-gray-700 flex flex-col overflow-hidden transform transition-transform duration-200 lg:translate-x-0',
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        )}
      >
        <div className="flex items-center justify-between h-16 px-4 border-b dark:border-gray-700 shrink-0">
          <Link href="/admin" className="text-lg font-bold text-primary-600 truncate">
            {process.env.NEXT_PUBLIC_APP_NAME || 'AllDelivery'}
          </Link>
          <button
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden p-1 rounded hover:bg-gray-100 dark:hover:bg-gray-800"
          >
            <X className="w-5 h-5 dark:text-gray-400" />
          </button>
        </div>

        <nav className="flex-1 min-h-0 overflow-y-auto py-3 px-3 space-y-1 overscroll-contain">
          {adminMenu
            .filter((item) => !item.adminOnly || (session?.user as { role?: string } | undefined)?.role === 'admin')
            .map((item) => {
            const isActive =
              item.href === '/admin'
                ? pathname === '/admin'
                : pathname.startsWith(item.href)
            const Icon = item.icon

            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setSidebarOpen(false)}
                className={cn(
                  'flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors',
                  isActive
                    ? 'bg-primary-50 dark:bg-primary-900/20 text-primary-700 dark:text-primary-400'
                    : 'text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-800 hover:text-gray-900 dark:hover:text-white'
                )}
              >
                <Icon className="w-5 h-5 flex-shrink-0" />
                <span className="truncate">{item.label}</span>
                {item.href === '/admin/pedidos' && newOrderCount > 0 && (
                  <span className="ml-auto bg-red-500 text-white text-xs font-bold rounded-full min-w-[20px] h-5 flex items-center justify-center px-1.5">
                    {newOrderCount}
                  </span>
                )}
              </Link>
            )
          })}
        </nav>

        <div className="border-t dark:border-gray-700 p-3 shrink-0 bg-white dark:bg-gray-900">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 bg-primary-100 dark:bg-primary-900/30 text-primary-700 dark:text-primary-400 rounded-full flex items-center justify-center text-sm font-bold shrink-0">
              {session?.user?.name?.charAt(0).toUpperCase()}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-gray-900 dark:text-white truncate">
                {session?.user?.name}
              </p>
              <p className="text-xs text-gray-500 dark:text-gray-400 truncate">
                {session?.user?.role}
              </p>
            </div>
            <button
              onClick={() => signOut({ callbackUrl: '/login' })}
              className="p-1.5 text-gray-400 hover:text-red-600 transition-colors shrink-0"
              title="Sair"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main content */}
      <div className="lg:ml-64">
        {/* Top bar */}
        <header className="sticky top-0 z-30 bg-white dark:bg-gray-900 border-b border-gray-200 dark:border-gray-700 h-16 flex items-center px-4 lg:px-6">
          <button
            onClick={() => setSidebarOpen(true)}
            className="lg:hidden p-2 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 mr-3"
          >
            <Menu className="w-5 h-5 dark:text-gray-400" />
          </button>

          <div className="flex-1" />

          <Link
            href="/"
            target="_blank"
            className="text-sm text-gray-500 dark:text-gray-400 hover:text-primary-600 transition-colors"
          >
            Ver Cardápio →
          </Link>
        </header>

        {/* Page content */}
        <main className="p-4 lg:p-6">{children}</main>

        {/* Footer */}
        <footer className="border-t border-gray-200 dark:border-gray-700 py-3 px-6 mt-auto">
          <p className="text-center text-xs text-gray-400 dark:text-gray-500">
            Desenvolvido pela <span className="font-semibold text-gray-500 dark:text-gray-400">Almeida Estúdios</span>
          </p>
        </footer>
      </div>
    </div>
  )
}
