import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function formatDate(dateString: string): string {
  return new Date(dateString).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })
}

export function formatRoleName(role: string): string {
  switch (role) {
    case 'admin':
      return 'Admin'
    case 'basic_user':
      return 'Basic User'
    default:
      return role
  }
}
