export const PIX_MODE_VALUES = ['manual', 'maquineta', 'gateway'] as const

export type PixMode = (typeof PIX_MODE_VALUES)[number]

export function normalizePixMode(value: unknown): PixMode {
  return value === 'maquineta' || value === 'gateway' || value === 'manual'
    ? value
    : 'manual'
}

export function pixUsesWhatsappConfirmation(value: unknown): boolean {
  return normalizePixMode(value) !== 'maquineta'
}

export function shouldAutoConfirmPixOrder(paymentMethod: string | null | undefined, pixMode: unknown): boolean {
  return paymentMethod === 'pix' && !pixUsesWhatsappConfirmation(pixMode)
}