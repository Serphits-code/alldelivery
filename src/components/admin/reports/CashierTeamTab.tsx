'use client'

import { formatDate } from '@/lib/utils'
import { formatBRL, formatPct } from '@/components/admin/reports/ChartSetup'
import type { ReportsResponse } from '@/lib/reports'

interface Props {
  data: ReportsResponse
}

export function CashierTeamTab({ data }: Props) {
  const { sessions, transactionsByReason, waiterRanking } = data.cashierAndTeam

  const totalSessions = sessions.length
  const totalInflows = sessions.reduce((s, x) => s + x.totalInflows, 0)
  const totalOutflows = sessions.reduce((s, x) => s + x.totalOutflows, 0)
  const totalDiff = sessions.reduce((s, x) => s + (x.difference || 0), 0)

  return (
    <div className="space-y-6">
      {/* Cashier summary */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="card">
          <p className="text-xs text-gray-500 dark:text-gray-400 uppercase font-medium">Sessões de Caixa</p>
          <p className="text-2xl font-bold text-gray-900 dark:text-white mt-1">{totalSessions}</p>
        </div>
        <div className="card">
          <p className="text-xs text-gray-500 dark:text-gray-400 uppercase font-medium">Suprimentos / Entradas</p>
          <p className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-1">{formatBRL(totalInflows)}</p>
        </div>
        <div className="card">
          <p className="text-xs text-gray-500 dark:text-gray-400 uppercase font-medium">Retiradas / Sangrias</p>
          <p className="text-2xl font-bold text-red-600 dark:text-red-400 mt-1">{formatBRL(totalOutflows)}</p>
        </div>
        <div className="card">
          <p className="text-xs text-gray-500 dark:text-gray-400 uppercase font-medium">Diferença Acumulada</p>
          <p
            className={`text-2xl font-bold mt-1 ${
              Math.abs(totalDiff) < 0.05
                ? 'text-gray-900 dark:text-white'
                : totalDiff > 0
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-red-600 dark:text-red-400'
            }`}
          >
            {formatBRL(totalDiff)}
          </p>
        </div>
      </div>

      {/* Movimentações por motivo + Equipe */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <div className="card overflow-x-auto">
          <h3 className="text-base font-bold text-gray-900 dark:text-white mb-1">Movimentações de Caixa por Motivo</h3>
          <p className="text-xs text-gray-500 dark:text-gray-400 mb-4">
            Entradas e retiradas registradas nas sessões de caixa do período
          </p>
          {transactionsByReason.length > 0 ? (
            <table className="w-full text-xs sm:text-sm">
              <thead>
                <tr className="border-b dark:border-gray-700 text-left text-gray-500 dark:text-gray-400">
                  <th className="pb-2 font-medium">Tipo</th>
                  <th className="pb-2 font-medium">Motivo</th>
                  <th className="pb-2 font-medium">Qtd.</th>
                  <th className="pb-2 font-medium text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y dark:divide-gray-700">
                {transactionsByReason.map((tx, idx) => (
                  <tr key={idx}>
                    <td className="py-2">
                      <span
                        className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                          tx.type === 'entrada'
                            ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300'
                            : 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300'
                        }`}
                      >
                        {tx.type === 'entrada' ? 'Entrada' : 'Retirada'}
                      </span>
                    </td>
                    <td className="py-2 font-medium text-gray-900 dark:text-white">{tx.reason}</td>
                    <td className="py-2 text-gray-600 dark:text-gray-400">{tx.count}</td>
                    <td className="py-2 text-right font-semibold text-gray-900 dark:text-white">
                      {formatBRL(tx.total)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="text-sm text-gray-500 dark:text-gray-400 py-6 text-center">
              Nenhuma entrada ou retirada avulsa registrada no período.
            </p>
          )}
        </div>

        {/* Ranking Equipe / Operadores */}
        <div className="card overflow-x-auto">
          <h3 className="text-base font-bold text-gray-900 dark:text-white mb-1">Desempenho por Operador / Origem</h3>
          <p className="text-xs text-gray-500 dark:text-gray-400 mb-4">
            Volume, ticket médio e taxa de upsell (adicionais, bebidas e sobremesas)
          </p>
          <table className="w-full text-xs sm:text-sm">
            <thead>
              <tr className="border-b dark:border-gray-700 text-left text-gray-500 dark:text-gray-400">
                <th className="pb-2 font-medium">Operador / Canal</th>
                <th className="pb-2 font-medium">Pedidos</th>
                <th className="pb-2 font-medium">Receita</th>
                <th className="pb-2 font-medium">Ticket</th>
                <th className="pb-2 font-medium">Extras</th>
                <th className="pb-2 font-medium">Bebida</th>
                <th className="pb-2 font-medium">Doce</th>
              </tr>
            </thead>
            <tbody className="divide-y dark:divide-gray-700">
              {waiterRanking.map((w) => (
                <tr key={w.name} className="hover:bg-gray-50 dark:hover:bg-gray-800/50">
                  <td className="py-2 font-medium text-gray-900 dark:text-white">{w.name}</td>
                  <td className="py-2 text-gray-700 dark:text-gray-300">{w.ordersCount}</td>
                  <td className="py-2 font-semibold text-gray-900 dark:text-white">{formatBRL(w.revenue)}</td>
                  <td className="py-2 text-gray-700 dark:text-gray-300">{formatBRL(w.avgTicket)}</td>
                  <td className="py-2 text-amber-600 dark:text-amber-400">{formatPct(w.extraRatePct)}</td>
                  <td className="py-2 text-blue-600 dark:text-blue-400">{formatPct(w.drinkRatePct)}</td>
                  <td className="py-2 text-pink-600 dark:text-pink-400">{formatPct(w.sweetRatePct)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Auditoria de Sessões de Caixa */}
      <div className="card overflow-x-auto">
        <h3 className="text-base font-bold text-gray-900 dark:text-white mb-4">Auditoria de Sessões de Caixa</h3>
        {sessions.length > 0 ? (
          <table className="w-full text-xs sm:text-sm">
            <thead>
              <tr className="border-b dark:border-gray-700 text-left text-gray-500 dark:text-gray-400">
                <th className="pb-2.5 font-medium">Caixa</th>
                <th className="pb-2.5 font-medium">Operador</th>
                <th className="pb-2.5 font-medium">Abertura</th>
                <th className="pb-2.5 font-medium">Status</th>
                <th className="pb-2.5 font-medium">Vendas</th>
                <th className="pb-2.5 font-medium">Dinheiro Esp.</th>
                <th className="pb-2.5 font-medium">Contado</th>
                <th className="pb-2.5 font-medium">Diferença</th>
              </tr>
            </thead>
            <tbody className="divide-y dark:divide-gray-700">
              {sessions.map((s) => (
                <tr key={s.id} className="hover:bg-gray-50 dark:hover:bg-gray-800/50">
                  <td className="py-2.5 font-bold text-gray-900 dark:text-white">#{s.sessionNumber}</td>
                  <td className="py-2.5 text-gray-700 dark:text-gray-300">{s.operatorName}</td>
                  <td className="py-2.5 text-gray-600 dark:text-gray-400">{formatDate(s.openedAt)}</td>
                  <td className="py-2.5">
                    <span
                      className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                        s.status === 'aberto'
                          ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300'
                          : 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300'
                      }`}
                    >
                      {s.status === 'aberto' ? 'Aberto' : 'Fechado'}
                    </span>
                  </td>
                  <td className="py-2.5 font-medium text-gray-900 dark:text-white">{formatBRL(s.totalSales)}</td>
                  <td className="py-2.5 text-gray-700 dark:text-gray-300">{formatBRL(s.expectedCash)}</td>
                  <td className="py-2.5 text-gray-700 dark:text-gray-300">
                    {s.finalAmount != null ? formatBRL(s.finalAmount) : '—'}
                  </td>
                  <td className="py-2.5 font-semibold">
                    {s.difference != null ? (
                      <span
                        className={
                          Math.abs(s.difference) < 0.05
                            ? 'text-gray-600 dark:text-gray-400'
                            : s.difference > 0
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-red-600 dark:text-red-400'
                        }
                      >
                        {formatBRL(s.difference)}
                      </span>
                    ) : (
                      '—'
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="text-sm text-gray-500 dark:text-gray-400 py-6 text-center">
            Nenhuma sessão de caixa aberta neste período.
          </p>
        )}
      </div>
    </div>
  )
}
