import { ChevronLeft, ChevronRight } from 'lucide-react'
import { cn } from '@/lib/utils'

interface PaginationProps {
  page: number
  pageSize: number
  total: number
  onPageChange: (page: number) => void
  onPageSizeChange: (size: number) => void
}

export function Pagination({
  page,
  pageSize,
  total,
  onPageChange,
  onPageSizeChange,
}: PaginationProps) {
  const totalPages = Math.ceil(total / pageSize)

  const getPageNumbers = () => {
    const pages: (number | string)[] = []

    if (totalPages <= 7) {
      for (let i = 1; i <= totalPages; i++) {
        pages.push(i)
      }
    } else {
      pages.push(1)

      if (page > 3) {
        pages.push('...')
      }

      const start = Math.max(2, page - 1)
      const end = Math.min(totalPages - 1, page + 1)

      for (let i = start; i <= end; i++) {
        if (!pages.includes(i)) {
          pages.push(i)
        }
      }

      if (page < totalPages - 2) {
        pages.push('...')
      }

      if (!pages.includes(totalPages)) {
        pages.push(totalPages)
      }
    }

    return pages
  }

  const pageNumbers = getPageNumbers()

  return (
    <div className="flex items-center justify-between py-4 border-t border-gray-200">
      <div className="flex items-center gap-2">
        <select
          value={pageSize}
          onChange={(e) => onPageSizeChange(Number(e.target.value))}
          className="border border-gray-300 rounded px-2 py-1 text-sm bg-white"
        >
          <option value={10}>10 Items</option>
          <option value={20}>20 Items</option>
          <option value={50}>50 Items</option>
          <option value={100}>100 Items</option>
        </select>
      </div>

      <div className="flex items-center gap-1">
        <button
          onClick={() => onPageChange(page - 1)}
          disabled={page === 1}
          className={cn(
            'flex items-center gap-1 px-3 py-1 text-sm text-treasury-lightBlue hover:text-treasury-blue',
            page === 1 && 'opacity-50 cursor-not-allowed'
          )}
        >
          <ChevronLeft className="w-4 h-4" />
          Previous
        </button>

        {pageNumbers.map((pageNum, index) =>
          typeof pageNum === 'string' ? (
            <span key={`ellipsis-${index}`} className="px-2 py-1 text-gray-400">
              ...
            </span>
          ) : (
            <button
              key={pageNum}
              onClick={() => onPageChange(pageNum)}
              className={cn(
                'min-w-[36px] h-9 rounded text-sm font-medium transition-colors',
                page === pageNum
                  ? 'bg-treasury-blue text-white'
                  : 'text-gray-700 hover:bg-gray-100'
              )}
            >
              {pageNum}
            </button>
          )
        )}

        <button
          onClick={() => onPageChange(page + 1)}
          disabled={page === totalPages}
          className={cn(
            'flex items-center gap-1 px-3 py-1 text-sm text-treasury-lightBlue hover:text-treasury-blue',
            page === totalPages && 'opacity-50 cursor-not-allowed'
          )}
        >
          Next
          <ChevronRight className="w-4 h-4" />
        </button>

        <select
          value={page}
          onChange={(e) => onPageChange(Number(e.target.value))}
          className="ml-2 border border-gray-300 rounded px-2 py-1 text-sm bg-white"
        >
          {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) => (
            <option key={p} value={p}>
              Go To: {p}
            </option>
          ))}
        </select>
      </div>

      <div className="text-sm text-treasury-lightBlue">
        Showing {Math.min((page - 1) * pageSize + 1, total)} -{' '}
        {Math.min(page * pageSize, total)} of {total} entries.
      </div>
    </div>
  )
}
