import { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { cn } from '@/lib/utils'

interface CardProps {
  title: string
  description: string
  href: string
  className?: string
}

export function AdminCard({ title, description, href, className }: CardProps) {
  return (
    <div
      className={cn(
        'bg-white border border-gray-300 rounded-lg p-6 flex flex-col items-center text-center shadow-sm hover:shadow-md transition-shadow',
        className
      )}
    >
      <h3 className="text-lg font-semibold text-gray-900 mb-2">{title}</h3>
      <p className="text-sm text-gray-600 mb-4">{description}</p>
      <Link
        to={href}
        className="btn-primary inline-block"
      >
        Click Here
      </Link>
    </div>
  )
}

interface SimpleCardProps {
  children: ReactNode
  className?: string
}

export function Card({ children, className }: SimpleCardProps) {
  return (
    <div className={cn('bg-white border border-gray-200 rounded-lg shadow-sm', className)}>
      {children}
    </div>
  )
}
