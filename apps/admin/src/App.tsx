import { Routes, Route, Navigate } from 'react-router-dom'
import { Layout } from './components/Layout'
import { AdminModule, ManageUsers } from './pages'

function App() {
  return (
    <Layout>
      <Routes>
        {/* Admin Module Landing */}
        <Route path="/" element={<AdminModule />} />

        {/* Admin Routes */}
        <Route path="/admin/users" element={<ManageUsers />} />
        <Route
          path="/admin/reporting-windows"
          element={
            <div className="text-center py-8">
              <h1 className="text-2xl font-semibold text-gray-900 mb-4">
                Manage Reporting Windows
              </h1>
              <p className="text-gray-600">Coming soon...</p>
            </div>
          }
        />

        {/* Placeholder routes for nav items */}
        <Route
          path="/measures"
          element={
            <div className="text-center py-8">
              <h1 className="text-2xl font-semibold text-gray-900 mb-4">
                Measures
              </h1>
              <p className="text-gray-600">Measures page placeholder</p>
            </div>
          }
        />
        <Route
          path="/data-visualizations"
          element={
            <div className="text-center py-8">
              <h1 className="text-2xl font-semibold text-gray-900 mb-4">
                Data Visualizations
              </h1>
              <p className="text-gray-600">Data visualizations page placeholder</p>
            </div>
          }
        />
        <Route
          path="/login"
          element={
            <div className="text-center py-8">
              <h1 className="text-2xl font-semibold text-gray-900 mb-4">
                Sign In
              </h1>
              <p className="text-gray-600">Login page placeholder</p>
            </div>
          }
        />

        {/* Catch all - redirect to home */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Layout>
  )
}

export default App
