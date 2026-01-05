import { Link, useLocation } from 'react-router-dom'
import { cn } from '@/lib/utils'

const navItems = [
  { label: 'Home', href: '/' },
  { label: 'Measures', href: '/measures' },
  { label: 'Data Visualizations', href: '/data-visualizations' },
  { label: 'Sign In', href: '/login' },
]

export function Header() {
  const location = useLocation()

  return (
    <header className="bg-treasury-blue text-white">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16">
          <div className="flex items-center">
            <Link to="/" className="text-xl font-semibold hover:text-gray-200 transition-colors">
              Treasury Organization Performance System
            </Link>
          </div>
          <nav className="flex items-center space-x-1">
            {navItems.map((item, index) => (
              <span key={item.href} className="flex items-center">
                {index > 0 && <span className="text-gray-400 mx-1">|</span>}
                <Link
                  to={item.href}
                  className={cn(
                    'px-2 py-1 text-sm hover:underline transition-colors',
                    location.pathname === item.href && 'underline font-medium'
                  )}
                >
                  {item.label}
                </Link>
              </span>
            ))}
          </nav>
        </div>
      </div>
    </header>
  )
}
