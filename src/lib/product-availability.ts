export function getAvailableFlavors<T extends { active?: boolean | null }>(flavors: T[] | null | undefined): T[] {
  return (flavors || []).filter((flavor) => flavor.active !== false)
}

export function getAvailableComplements<T extends { complement: { active?: boolean | null } }>(
  complements: T[] | null | undefined
): T[] {
  return (complements || []).filter((entry) => entry.complement.active !== false)
}

export function isProductSoldOut(product: {
  active: boolean
  type: 'simples' | 'variavel'
  flavors?: Array<{ active?: boolean | null }> | null
}): boolean {
  if (!product.active) return true
  if (product.type !== 'variavel') return false
  if (!product.flavors?.length) return false

  return getAvailableFlavors(product.flavors).length === 0
}