'use client'

import { useState } from 'react'
import { WhatsAppPanel } from '@/components/admin/whatsapp/whatsapp-panel'
import { QuickOrderPanel } from '@/components/admin/whatsapp/quick-order-panel'
import { MessageCircle, ShoppingBag, ChevronLeft, ChevronRight } from 'lucide-react'

export default function WhatsAppPage() {
  const [orderPanelOpen, setOrderPanelOpen] = useState(true)
  const [selectedContact, setSelectedContact] = useState<{
    id: string
    name: string | null
    phone: string
  } | null>(null)

  return (
    <div className="flex h-[calc(100vh-8rem)] gap-4">
      {/* WhatsApp Panel - 60% */}
      <div className={`${orderPanelOpen ? 'w-[60%]' : 'w-full'} flex flex-col transition-all duration-300`}>
        <div className="flex items-center justify-between mb-3">
          <h1 className="text-xl font-bold text-gray-900 flex items-center gap-2">
            <MessageCircle className="w-6 h-6 text-green-600" />
            WhatsApp
          </h1>
          <button
            onClick={() => setOrderPanelOpen(!orderPanelOpen)}
            className="btn-secondary text-xs py-1.5"
          >
            {orderPanelOpen ? (
              <>Expandir <ChevronRight className="w-4 h-4 ml-1" /></>
            ) : (
              <><ChevronLeft className="w-4 h-4 mr-1" /> Painel de Pedidos</>
            )}
          </button>
        </div>
        <div className="flex-1 overflow-hidden rounded-xl border border-gray-200 bg-white">
          <WhatsAppPanel
            onSelectContact={(contact) => setSelectedContact(contact)}
            selectedContactId={selectedContact?.id || null}
          />
        </div>
      </div>

      {/* Quick Order Panel - 40% */}
      {orderPanelOpen && (
        <div className="w-[40%] flex flex-col transition-all duration-300">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-lg font-bold text-gray-900 flex items-center gap-2">
              <ShoppingBag className="w-5 h-5 text-primary-600" />
              Criar Pedido
            </h2>
          </div>
          <div className="flex-1 overflow-hidden rounded-xl border border-gray-200 bg-white">
            <QuickOrderPanel contact={selectedContact} />
          </div>
        </div>
      )}
    </div>
  )
}
