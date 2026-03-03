'use client'

import { createContext, useContext, useEffect, useState } from 'react'

interface Appearance {
  storeName: string
  storeLogo: string
  primaryColor: string
  themeMode: 'light' | 'dark'
}

const defaultAppearance: Appearance = {
  storeName: '',
  storeLogo: '',
  primaryColor: '#3b82f6',
  themeMode: 'light',
}

const AppearanceContext = createContext<Appearance>(defaultAppearance)

export function useAppearance() {
  return useContext(AppearanceContext)
}

// Generate a palette of shades from a single hex color
function hexToHSL(hex: string) {
  let r = 0, g = 0, b = 0
  hex = hex.replace('#', '')
  if (hex.length === 3) hex = hex.split('').map((c) => c + c).join('')
  r = parseInt(hex.substring(0, 2), 16) / 255
  g = parseInt(hex.substring(2, 4), 16) / 255
  b = parseInt(hex.substring(4, 6), 16) / 255

  const max = Math.max(r, g, b), min = Math.min(r, g, b)
  let h = 0, s = 0
  const l = (max + min) / 2

  if (max !== min) {
    const d = max - min
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
    switch (max) {
      case r: h = ((g - b) / d + (g < b ? 6 : 0)) / 6; break
      case g: h = ((b - r) / d + 2) / 6; break
      case b: h = ((r - g) / d + 4) / 6; break
    }
  }
  return { h: Math.round(h * 360), s: Math.round(s * 100), l: Math.round(l * 100) }
}

function hslToHex(h: number, s: number, l: number) {
  s /= 100
  l /= 100
  const a = s * Math.min(l, 1 - l)
  const f = (n: number) => {
    const k = (n + h / 30) % 12
    const color = l - a * Math.max(Math.min(k - 3, 9 - k, 1), -1)
    return Math.round(255 * color).toString(16).padStart(2, '0')
  }
  return `#${f(0)}${f(8)}${f(4)}`
}

function generatePalette(hex: string) {
  const { h, s } = hexToHSL(hex)
  return {
    50:  hslToHex(h, Math.max(s - 20, 10), 96),
    100: hslToHex(h, Math.max(s - 15, 15), 90),
    200: hslToHex(h, Math.max(s - 10, 20), 80),
    300: hslToHex(h, Math.max(s - 5, 30), 70),
    400: hslToHex(h, s, 60),
    500: hslToHex(h, s, 50),
    600: hslToHex(h, s, 43),
    700: hslToHex(h, s, 35),
    800: hslToHex(h, s, 28),
    900: hslToHex(h, s, 22),
  }
}

export function AppearanceProvider({ children }: { children: React.ReactNode }) {
  const [appearance, setAppearance] = useState<Appearance>(defaultAppearance)

  useEffect(() => {
    fetch('/api/public/appearance')
      .then((r) => r.json())
      .then((data) => {
        setAppearance({
          storeName: data.storeName || '',
          storeLogo: data.storeLogo || '',
          primaryColor: data.primaryColor || '#3b82f6',
          themeMode: data.themeMode === 'dark' ? 'dark' : 'light',
        })
      })
      .catch(() => {})
  }, [])

  // Apply CSS variables and dark mode class to document
  useEffect(() => {
    const palette = generatePalette(appearance.primaryColor)
    const root = document.documentElement.style

    root.setProperty('--color-primary-50', palette[50])
    root.setProperty('--color-primary-100', palette[100])
    root.setProperty('--color-primary-200', palette[200])
    root.setProperty('--color-primary-300', palette[300])
    root.setProperty('--color-primary-400', palette[400])
    root.setProperty('--color-primary-500', palette[500])
    root.setProperty('--color-primary-600', palette[600])
    root.setProperty('--color-primary-700', palette[700])
    root.setProperty('--color-primary-800', palette[800])
    root.setProperty('--color-primary-900', palette[900])

    // Dark mode
    if (appearance.themeMode === 'dark') {
      document.documentElement.classList.add('dark')
    } else {
      document.documentElement.classList.remove('dark')
    }
  }, [appearance.primaryColor, appearance.themeMode])

  return (
    <AppearanceContext.Provider value={appearance}>
      {children}
    </AppearanceContext.Provider>
  )
}
