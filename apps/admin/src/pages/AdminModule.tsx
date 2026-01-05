import { AdminCard } from '@/components/Card'

export function AdminModule() {
  return (
    <div className="py-8">
      <h1 className="text-3xl font-semibold text-center text-gray-900 mb-12">
        Admin Module
      </h1>
      <div className="flex justify-center gap-8 flex-wrap">
        <AdminCard
          title="Manage Users"
          description="Manage TOPS system user access."
          href="/admin/users"
          className="w-64"
        />
        <AdminCard
          title="Manage Reporting Windows"
          description="Manage opened and closed reporting windows for Measure Actuals."
          href="/admin/reporting-windows"
          className="w-64"
        />
      </div>
    </div>
  )
}
