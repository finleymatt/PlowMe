import { useEffect } from 'react'
import { X, CheckCircle, AlertCircle, Info } from 'lucide-react'
import { useNotificationStore } from '@/store'
import { cn } from '@/lib/utils'

export function Notification() {
  const { message, type, clearNotification } = useNotificationStore()

  useEffect(() => {
    if (message) {
      const timer = setTimeout(clearNotification, 5000)
      return () => clearTimeout(timer)
    }
  }, [message, clearNotification])

  if (!message) return null

  const Icon = type === 'success' ? CheckCircle : type === 'error' ? AlertCircle : Info

  return (
    <div className="fixed top-20 right-4 z-50 animate-in slide-in-from-right">
      <div
        className={cn(
          'flex items-center gap-3 px-4 py-3 rounded-md shadow-lg max-w-md',
          type === 'success' && 'bg-success-light text-success-dark border border-success',
          type === 'error' && 'bg-danger-light text-danger-dark border border-danger',
          type === 'info' && 'bg-blue-50 text-blue-800 border border-blue-300'
        )}
      >
        <Icon className="w-5 h-5 flex-shrink-0" />
        <p className="text-sm flex-1">{message}</p>
        <button
          onClick={clearNotification}
          className="text-current opacity-70 hover:opacity-100 transition-opacity"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  )
}
