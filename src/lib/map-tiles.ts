import type L from 'leaflet'

/**
 * Adds satellite tiles to a Leaflet map.
 * Primary: Google Satellite Hybrid (lyrs=y — satellite + street labels)
 * Fallback: Esri World Imagery + CartoDB labels overlay
 */
export function addSatelliteTiles(map: L.Map, leaflet: typeof L) {
  // Try Google Satellite Hybrid first (includes road labels)
  const google = leaflet.tileLayer(
    'https://mt{s}.google.com/vt/lyrs=y&x={x}&y={y}&z={z}',
    { subdomains: '0123', maxZoom: 21, attribution: '© Google' }
  )

  // Esri fallback
  const esri = leaflet.tileLayer(
    'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    { maxZoom: 19, attribution: '© Esri' }
  )

  // Street labels overlay (for Esri which has no labels)
  const labels = leaflet.tileLayer(
    'https://{s}.basemaps.cartocdn.com/light_only_labels/{z}/{x}/{y}{r}.png',
    { subdomains: 'abcd', maxZoom: 19 }
  )

  // Add Google first; on error, swap to Esri + labels
  google.addTo(map)

  google.on('tileerror', () => {
    if (map.hasLayer(google)) {
      map.removeLayer(google)
      esri.addTo(map)
      labels.addTo(map)
    }
  })
}
