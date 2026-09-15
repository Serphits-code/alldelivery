'use client'

import { useEffect, useState } from 'react'
import dynamic from 'next/dynamic'
import toast from 'react-hot-toast'
import type { ZoneForMap } from '@/components/admin/zones/DeliveryZoneMap'

const DeliveryZoneMap = dynamic(() => import('@/components/admin/zones/DeliveryZoneMap'), { ssr: false })

interface Zone {
  id: string
  name: string
  fee: number
  color: string
  active: boolean
  priority: number
  geometry: string
}

const EMPTY_FORM = { name: '', fee: '', color: '#3B82F6', priority: 0, active: true }

export default function DeliveryZonesPage() {
  const [zones, setZones] = useState<Zone[]>([])
  const [mapKey, setMapKey] = useState(0)          // incrementar força remount do mapa após salvar

  // Estado do painel lateral (null = fechado)
  const [panel, setPanel] = useState<'new' | 'edit' | null>(null)
  const [editing, setEditing] = useState<Zone | null>(null)

  // Campos do formulário
  const [name,     setName]     = useState('')
  const [fee,      setFee]      = useState('')
  const [color,    setColor]    = useState('#3B82F6')
  const [priority, setPriority] = useState(0)
  const [active,   setActive]   = useState(true)

  // Polígono desenhado no mapa
  const [geometry,     setGeometry]     = useState<[number, number][]>([])
  const [drawingMode,  setDrawingMode]  = useState(false)
  const [cityCenter,   setCityCenter]   = useState<[number, number] | null>(null)

  useEffect(() => {
    fetchZones()
    fetch('/api/public/city')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.lat && data?.lng) {
          setCityCenter([data.lat, data.lng])
        }
      })
      .catch(() => {})
  }, [])

  const fetchZones = async () => {
    const res = await fetch('/api/admin/delivery-zones')
    if (res.ok) setZones(await res.json())
  }

  const openNew = () => {
    setEditing(null)
    setName(EMPTY_FORM.name); setFee(EMPTY_FORM.fee); setColor(EMPTY_FORM.color)
    setPriority(EMPTY_FORM.priority); setActive(EMPTY_FORM.active); setGeometry([])
    setPanel('new')
    setDrawingMode(true)   // começa a desenhar imediatamente
  }

  const openEdit = (zone: Zone) => {
    setEditing(zone)
    setName(zone.name); setFee(zone.fee.toString()); setColor(zone.color)
    setPriority(zone.priority); setActive(zone.active)
    try { setGeometry(JSON.parse(zone.geometry) ?? []) } catch { setGeometry([]) }
    setPanel('edit')
    setDrawingMode(false)  // no edit, o polígono já existe; usuário pode redesenhar
  }

  const closePanel = () => {
    setPanel(null); setEditing(null); setDrawingMode(false); setGeometry([])
  }

  const handlePolygonComplete = (coords: [number, number][]) => {
    setGeometry(coords)
    setDrawingMode(false)
    toast.success(`Polígono com ${coords.length} vértices definido`)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (geometry.length < 3) { toast.error('Desenhe o polígono da zona no mapa antes de salvar'); return }

    const body = {
      name, fee: parseFloat(fee.replace(',', '.')), color, priority, active,
      geometry: JSON.stringify(geometry),
    }
    const url    = editing ? `/api/admin/delivery-zones/${editing.id}` : '/api/admin/delivery-zones'
    const method = editing ? 'PATCH' : 'POST'
    const res    = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })

    if (res.ok) {
      toast.success(editing ? 'Zona atualizada' : 'Zona criada')
      closePanel()
      await fetchZones()
      setMapKey(k => k + 1)  // remonta o mapa para exibir o novo polígono
    } else {
      toast.error('Erro ao salvar')
    }
  }

  const handleDelete = async (id: string) => {
    if (!confirm('Excluir esta zona?')) return
    await fetch(`/api/admin/delivery-zones/${id}`, { method: 'DELETE' })
    toast.success('Zona excluída')
    await fetchZones()
    setMapKey(k => k + 1)
  }

  // While editing:
  //   - drawingMode=true  → hide the old polygon so the user draws a fresh replacement
  //   - drawingMode=false + new geometry drawn → show the new geometry in place of the saved one
  const zonesForMap: ZoneForMap[] = [
    ...zones.map(z => {
      if (editing && z.id === editing.id) {
        if (drawingMode) return null  // hide while redrawing
        if (geometry.length >= 3) return { id: z.id, name: z.name, color: z.color, geometry: JSON.stringify(geometry) }
      }
      return { id: z.id, name: z.name, color: z.color, geometry: z.geometry }
    }).filter(Boolean) as ZoneForMap[],
    // Preview: new zone polygon drawn but not yet saved
    ...(!editing && !drawingMode && geometry.length >= 3
      ? [{ id: '_preview', name: 'Nova zona', color, geometry: JSON.stringify(geometry) }]
      : []),
  ]

  const panelOpen = panel !== null

  return (
    <div>
      {/* Header */}
      <div className="flex items-center justify-between mb-5">
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Zonas de Entrega</h1>
        {!panelOpen && (
          <button onClick={openNew} className="btn-primary">+ Nova Zona</button>
        )}
      </div>

      {/* Layout: mapa (esquerda) + painel (direita quando aberto) */}
      <div className={`flex gap-5 items-start mb-6 ${panelOpen ? '' : ''}`}>

        {/* Mapa */}
        <div className={`card flex-1 p-3 overflow-hidden transition-all`} style={{ height: 520 }}>
          <div className="flex items-center justify-between mb-2">
            <span className="text-sm font-semibold text-gray-700 dark:text-gray-300">Mapa de Zonas</span>
            {panelOpen && !drawingMode && (
              <button
                onClick={() => setDrawingMode(true)}
                className="text-xs px-3 py-1.5 rounded-lg font-medium bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-400 hover:bg-blue-100 dark:hover:bg-blue-900/50 transition-colors"
              >
                ✏️ Redesenhar polígono
              </button>
            )}
            {panelOpen && drawingMode && (
              <span className="text-xs font-medium text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-900/30 px-3 py-1.5 rounded-lg">
                ✏️ Desenhando…
              </span>
            )}
          </div>
          <div style={{ height: 'calc(100% - 32px)' }}>
            <DeliveryZoneMap
              key={mapKey}
              zones={zonesForMap}
              cityCenter={cityCenter}
              drawingMode={drawingMode}
              drawingColor={color}
              onPolygonComplete={handlePolygonComplete}
              onDrawingCancel={() => setDrawingMode(false)}
            />
          </div>
        </div>

        {/* Painel lateral */}
        {panelOpen && (
          <div className="card w-80 shrink-0" style={{ minHeight: 520 }}>
            <h2 className="text-base font-bold text-gray-800 dark:text-gray-100 mb-4">
              {editing ? 'Editar Zona' : 'Nova Zona'}
            </h2>

            <form onSubmit={handleSubmit} className="flex flex-col gap-4">
              {/* Polígono status */}
              <div className={`rounded-lg px-4 py-3 text-sm flex items-center gap-2 ${
                geometry.length >= 3
                  ? 'bg-green-50 dark:bg-green-900/20 text-green-700 dark:text-green-400 border border-green-200 dark:border-green-800'
                  : 'bg-amber-50 dark:bg-amber-900/20 text-amber-700 dark:text-amber-400 border border-amber-200 dark:border-amber-800'
              }`}>
                {geometry.length >= 3 ? (
                  <><span>✓</span><span>Polígono com <b>{geometry.length}</b> vértices</span></>
                ) : (
                  <><span>⚠</span><span>Desenhe o polígono no mapa</span></>
                )}
              </div>

              <div>
                <label className="label">Nome da Zona</label>
                <input type="text" value={name} onChange={e => setName(e.target.value)} className="input" placeholder="Ex: Centro" required />
              </div>

              <div>
                <label className="label">Taxa de entrega (R$)</label>
                <input type="text" value={fee} onChange={e => setFee(e.target.value)} className="input" placeholder="5,00" required />
              </div>

              <div>
                <label className="label">Cor no mapa</label>
                <div className="flex items-center gap-3">
                  <input
                    type="color" value={color}
                    onChange={e => setColor(e.target.value)}
                    className="w-10 h-10 rounded cursor-pointer border border-gray-200"
                  />
                  <span className="text-sm text-gray-500 dark:text-gray-400">{color}</span>
                </div>
              </div>

              <div>
                <label className="label">Prioridade</label>
                <input type="number" value={priority} onChange={e => setPriority(Number(e.target.value))} className="input" min={0} />
                <p className="text-xs text-gray-400 dark:text-gray-500 mt-1">Menor número = maior prioridade</p>
              </div>

              <label className="flex items-center gap-2 text-sm cursor-pointer select-none">
                <input type="checkbox" checked={active} onChange={e => setActive(e.target.checked)} className="rounded accent-primary-600" />
                Zona ativa
              </label>

              <div className="flex flex-col gap-2 pt-2 border-t border-gray-100 dark:border-gray-700 mt-auto">
                <button
                  type="submit"
                  disabled={geometry.length < 3}
                  className="btn-primary w-full disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {editing ? 'Salvar alterações' : 'Criar zona'}
                </button>
                <button type="button" onClick={closePanel} className="btn-secondary w-full">
                  Cancelar
                </button>
              </div>
            </form>
          </div>
        )}
      </div>

      {/* Lista de zonas */}
      {!panelOpen && (
        <div className="space-y-3">
          {zones.length === 0 && (
            <p className="text-sm text-gray-400 dark:text-gray-500 text-center py-8">
              Nenhuma zona cadastrada. Clique em &quot;Nova Zona&quot; para começar.
            </p>
          )}
          {zones.map(zone => (
            <div key={zone.id} className="card flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-6 h-6 rounded-full border-2 shrink-0" style={{ background: zone.color, borderColor: zone.color }} />
                <div>
                  <p className="font-medium text-gray-900 dark:text-white">{zone.name}</p>
                  <p className="text-sm text-gray-500 dark:text-gray-400">Taxa: R$ {zone.fee.toFixed(2)} — Prioridade: {zone.priority}</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className={`badge ${zone.active ? 'bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400' : 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400'}`}>
                  {zone.active ? 'Ativa' : 'Inativa'}
                </span>
                <button onClick={() => openEdit(zone)} className="btn-secondary text-xs py-1 px-2">Editar</button>
                <button onClick={() => handleDelete(zone.id)} className="btn-danger text-xs py-1 px-2">Excluir</button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

