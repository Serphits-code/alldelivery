/**
 * Utilitários para tratamento consistente de datas e fusos horários (Horário de Brasília - America/Sao_Paulo).
 * Garante que relatórios diários e dashboards filtrem exatamente o dia comercial local (00:00:00 às 23:59:59.999).
 */

export const BRAZIL_TIMEZONE = 'America/Sao_Paulo'

/**
 * Retorna a string da data local no formato YYYY-MM-DD no fuso de Brasília.
 * Evita o bug do toISOString() que vira o dia após as 21:00 (UTC-3).
 */
export function getLocalDateString(date: Date = new Date()): string {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: BRAZIL_TIMEZONE }).format(date)
  } catch {
    // Fallback seguro caso ocorra erro no Intl
    const year = date.getFullYear()
    const month = String(date.getMonth() + 1).padStart(2, '0')
    const day = String(date.getDate()).padStart(2, '0')
    return `${year}-${month}-${day}`
  }
}

/**
 * Retorna o início (00:00:00.000) e fim (23:59:59.999) do dia especificado no fuso de Brasília.
 * Retorna objetos Date em UTC prontos para consultas no Prisma/PostgreSQL.
 */
export function getLocalDateRange(dateStr?: string | null): { start: Date; end: Date; date: string } {
  const cleanDate = dateStr && /^\d{4}-\d{2}-\d{2}$/.test(dateStr.trim())
    ? dateStr.trim()
    : getLocalDateString()

  const start = new Date(`${cleanDate}T00:00:00.000-03:00`)
  const end = new Date(`${cleanDate}T23:59:59.999-03:00`)
  return { start, end, date: cleanDate }
}

/**
 * Retorna o início do primeiro dia (00:00:00.000) e fim do último dia (23:59:59.999) no fuso de Brasília.
 */
export function getLocalDatePeriod(
  fromStr?: string | null,
  toStr?: string | null
): { start: Date; end: Date; from: string; to: string } {
  const cleanFrom = fromStr && /^\d{4}-\d{2}-\d{2}$/.test(fromStr.trim())
    ? fromStr.trim()
    : getLocalDateString()
  const cleanTo = toStr && /^\d{4}-\d{2}-\d{2}$/.test(toStr.trim())
    ? toStr.trim()
    : cleanFrom

  const start = new Date(`${cleanFrom}T00:00:00.000-03:00`)
  const end = new Date(`${cleanTo}T23:59:59.999-03:00`)
  return { start, end, from: cleanFrom, to: cleanTo }
}
