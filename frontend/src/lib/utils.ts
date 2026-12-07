import { clsx } from 'clsx'
import type { ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

const integer = new Intl.NumberFormat('en-US')
const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 2 })
const percentage = new Intl.NumberFormat('en-US', { style: 'percent', maximumFractionDigits: 2, minimumFractionDigits: 2 })
const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })
const day = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
export const number = (value: number | null) => value === null ? '—' : integer.format(value)
export const shortNumber = (value: number) => compact.format(value)
export const percent = (value: number | null) => value === null ? '—' : percentage.format(value)
export const dollars = (value: number | null) => value === null ? '—' : currency.format(value)
export const latency = (value: number | null) => value === null ? '—' : `${value.toLocaleString('en-US')} ms`
export const shortDate = (value: string) => day.format(new Date(value))

