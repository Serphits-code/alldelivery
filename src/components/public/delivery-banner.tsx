'use client'

import { useEffect, useState } from 'react'

interface Props {
  /** Valor inicial vindo do servidor para evitar flash na primeira carga */
  initialOpen: boolean
}

export function DeliveryBanner({ initialOpen }: Props) {
  const [isOpen, setIsOpen] = useState(initialOpen)

  useEffect(() => {
    // Atualiza imediatamente ao montar (caso o server value seja stale)
    const check = async () => {
      try {
        const res = await fetch('/api/public/delivery-status', { cache: 'no-store' })
        if (res.ok) {
          const data = await res.json()
          setIsOpen(Boolean(data.open))
        }
      } catch {
        // ignora falhas de rede — mantém o último estado conhecido
      }
    }

    check()
    // Faz polling a cada 5 segundos
    const interval = setInterval(check, 5000)
    return () => clearInterval(interval)
  }, [])

  return (
    <div
      className={`py-2 px-4 text-center text-sm font-medium transition-colors duration-500 ${
        isOpen
          ? 'bg-green-50 dark:bg-green-900/30 text-green-800 dark:text-green-300 border-b border-green-200 dark:border-green-800'
          : 'bg-red-50 dark:bg-red-900/30 text-red-800 dark:text-red-300 border-b border-red-200 dark:border-red-800'
      }`}
    >
      <span
        className={`inline-block w-2 h-2 rounded-full mr-2 transition-colors duration-500 ${
          isOpen ? 'bg-green-500 animate-pulse' : 'bg-red-500'
        }`}
      />
      {isOpen ? 'Delivery aberto — faça seu pedido!' : 'Delivery fechado no momento'}
    </div>
  )
}
