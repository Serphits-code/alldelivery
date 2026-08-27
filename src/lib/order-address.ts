export function formatOrderAddress(
  address: string | null | undefined,
  addressNumber?: string | null
) {
  const base = address?.trim() || ''
  const number = addressNumber?.trim() || ''

  if (!base) return number
  return number ? `${base}, ${number}` : base
}
