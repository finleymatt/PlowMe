import { useEffect, useState, useCallback } from 'react'
import { Pencil, Trash2 } from 'lucide-react'
import { useUserStore, useNotificationStore } from '@/store'
import { SearchInput } from '@/components/SearchInput'
import { Pagination } from '@/components/Pagination'
import { UserModal } from '@/components/UserModal'
import { ConfirmModal } from '@/components/Modal'
import { formatRoleName } from '@/lib/utils'
import type { User, CreateUserPayload, UpdateUserPayload } from '@/types'

// Mock data for development - remove when API is ready
const mockUsers: User[] = [
  { id: '1', firstName: 'John', lastName: 'Doe', email: 'name@xyz.gov', role: 'basic_user', organizationId: '1', organizationName: 'BEP', createdAt: '', updatedAt: '' },
  { id: '2', firstName: 'Rebecca', lastName: 'Black', email: 'name@xyz.gov', role: 'basic_user', organizationId: '2', organizationName: 'MINT', createdAt: '', updatedAt: '' },
  { id: '3', firstName: 'James', lastName: 'Smith', email: 'name@xyz.gov', role: 'basic_user', organizationId: '3', organizationName: 'DO', createdAt: '', updatedAt: '' },
  { id: '4', firstName: 'Kelly', lastName: 'Green', email: 'name@xyz.gov', role: 'admin', createdAt: '', updatedAt: '' },
  { id: '5', firstName: 'Natalie', lastName: 'Goldberg', email: 'name@xyz.gov', role: 'admin', createdAt: '', updatedAt: '' },
  { id: '6', firstName: 'Jeff', lastName: 'Davis', email: 'name@xyz.gov', role: 'basic_user', organizationId: '4', organizationName: 'IRS', createdAt: '', updatedAt: '' },
  { id: '7', firstName: 'Ryan', lastName: 'Hanson', email: 'name@xyz.gov', role: 'basic_user', organizationId: '4', organizationName: 'IRS', createdAt: '', updatedAt: '' },
  { id: '8', firstName: 'Kevin', lastName: 'Jennings', email: 'name@xyz.gov', role: 'basic_user', organizationId: '2', organizationName: 'MINT', createdAt: '', updatedAt: '' },
  { id: '9', firstName: 'Karen', lastName: 'Pitt', email: 'name@xyz.gov', role: 'admin', createdAt: '', updatedAt: '' },
  { id: '10', firstName: 'Susan', lastName: 'Wiley', email: 'name@xyz.gov', role: 'admin', createdAt: '', updatedAt: '' },
]

export function ManageUsers() {
  const {
    // These will be used when API is connected - prefixed with underscore to avoid lint warnings
    users: _users,
    pagination: _pagination,
    isLoading,
    searchQuery,
    fetchUsers: _fetchUsers,
    createUser,
    updateUser,
    deleteUser,
    setSearchQuery,
    setPage: _setPage,
    setPageSize: _setPageSize,
  } = useUserStore()

  const { showNotification } = useNotificationStore()

  const [isUserModalOpen, setIsUserModalOpen] = useState(false)
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false)
  const [selectedUser, setSelectedUser] = useState<User | null>(null)
  const [isDeleting, setIsDeleting] = useState(false)

  // Use mock data for development
  const [displayUsers, setDisplayUsers] = useState<User[]>(mockUsers)
  const [localPagination, setLocalPagination] = useState({
    page: 1,
    pageSize: 20,
    total: 95,
  })

  useEffect(() => {
    // In production, uncomment this to fetch real data:
    // fetchUsers()
  }, [])

  const handleSearch = useCallback(
    (query: string) => {
      setSearchQuery(query)
      // In production: fetchUsers()

      // For mock data:
      if (query) {
        const filtered = mockUsers.filter(
          (u) =>
            u.firstName.toLowerCase().includes(query.toLowerCase()) ||
            u.lastName.toLowerCase().includes(query.toLowerCase()) ||
            u.email.toLowerCase().includes(query.toLowerCase())
        )
        setDisplayUsers(filtered)
        setLocalPagination((prev) => ({ ...prev, total: filtered.length }))
      } else {
        setDisplayUsers(mockUsers)
        setLocalPagination((prev) => ({ ...prev, total: 95 }))
      }
    },
    [setSearchQuery]
  )

  const handleAddUser = () => {
    setSelectedUser(null)
    setIsUserModalOpen(true)
  }

  const handleEditUser = (user: User) => {
    setSelectedUser(user)
    setIsUserModalOpen(true)
  }

  const handleDeleteClick = (user: User) => {
    setSelectedUser(user)
    setIsDeleteModalOpen(true)
  }

  const handleConfirmDelete = async () => {
    if (!selectedUser) return

    setIsDeleting(true)
    try {
      await deleteUser(selectedUser.id)
      showNotification('User deleted successfully', 'success')
      setIsDeleteModalOpen(false)
      setSelectedUser(null)

      // For mock data:
      setDisplayUsers((prev) => prev.filter((u) => u.id !== selectedUser.id))
    } catch (error) {
      showNotification('Failed to delete user', 'error')
    } finally {
      setIsDeleting(false)
    }
  }

  const handleSaveUser = async (data: CreateUserPayload) => {
    if (selectedUser) {
      await updateUser({ id: selectedUser.id, ...data } as UpdateUserPayload)

      // For mock data:
      setDisplayUsers((prev) =>
        prev.map((u) =>
          u.id === selectedUser.id
            ? { ...u, ...data, organizationName: data.organizationId ? 'Updated Org' : undefined }
            : u
        )
      )
    } else {
      await createUser(data)

      // For mock data:
      const newUser: User = {
        id: String(Date.now()),
        ...data,
        organizationName: data.organizationId ? 'New Org' : undefined,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      }
      setDisplayUsers((prev) => [newUser, ...prev])
      setLocalPagination((prev) => ({ ...prev, total: prev.total + 1 }))
    }
  }

  return (
    <div className="py-4">
      <h1 className="text-2xl font-semibold text-center text-gray-900 mb-8">
        Manage Users
      </h1>

      {/* Search and Add User */}
      <div className="flex items-center justify-between mb-6">
        <SearchInput
          value={searchQuery}
          onChange={handleSearch}
          placeholder="Search"
          className="w-64"
        />
        <button onClick={handleAddUser} className="btn-primary">
          + Add User
        </button>
      </div>

      {/* Users Table */}
      <div className="border border-gray-200 rounded-lg overflow-hidden">
        <table className="w-full">
          <thead>
            <tr className="bg-gray-100 border-b border-gray-200">
              <th className="table-header px-6 py-3">First Name</th>
              <th className="table-header px-6 py-3">Last Name</th>
              <th className="table-header px-6 py-3">Email</th>
              <th className="table-header px-6 py-3">User Role</th>
              <th className="table-header px-6 py-3">Organization</th>
              <th className="table-header px-6 py-3 w-24">Actions</th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr>
                <td colSpan={6} className="text-center py-8 text-gray-500">
                  Loading...
                </td>
              </tr>
            ) : displayUsers.length === 0 ? (
              <tr>
                <td colSpan={6} className="text-center py-8 text-gray-500">
                  No users found
                </td>
              </tr>
            ) : (
              displayUsers.map((user, index) => (
                <tr
                  key={user.id}
                  className={index % 2 === 0 ? 'bg-white' : 'bg-gray-50'}
                >
                  <td className="table-cell">{user.firstName}</td>
                  <td className="table-cell">{user.lastName}</td>
                  <td className="table-cell">{user.email}</td>
                  <td className="table-cell">{formatRoleName(user.role)}</td>
                  <td className="table-cell">{user.organizationName || '-'}</td>
                  <td className="table-cell">
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => handleEditUser(user)}
                        className="p-1 text-gray-500 hover:text-treasury-lightBlue transition-colors"
                        title="Edit user"
                      >
                        <Pencil className="w-5 h-5" />
                      </button>
                      <button
                        onClick={() => handleDeleteClick(user)}
                        className="p-1 text-danger hover:text-danger-dark transition-colors"
                        title="Delete user"
                      >
                        <Trash2 className="w-5 h-5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>

        {/* Pagination */}
        <Pagination
          page={localPagination.page}
          pageSize={localPagination.pageSize}
          total={localPagination.total}
          onPageChange={(page) => {
            setLocalPagination((prev) => ({ ...prev, page }))
            // In production: setPage(page)
          }}
          onPageSizeChange={(size) => {
            setLocalPagination((prev) => ({ ...prev, pageSize: size, page: 1 }))
            // In production: setPageSize(size)
          }}
        />
      </div>

      {/* User Modal */}
      <UserModal
        isOpen={isUserModalOpen}
        onClose={() => {
          setIsUserModalOpen(false)
          setSelectedUser(null)
        }}
        onSave={handleSaveUser}
        user={selectedUser}
      />

      {/* Delete Confirmation Modal */}
      <ConfirmModal
        isOpen={isDeleteModalOpen}
        onClose={() => {
          setIsDeleteModalOpen(false)
          setSelectedUser(null)
        }}
        onConfirm={handleConfirmDelete}
        title="Delete User"
        message={`Are you sure you want to delete ${selectedUser?.firstName} ${selectedUser?.lastName}? This action cannot be undone.`}
        confirmText="Delete"
        cancelText="Cancel"
        variant="danger"
        isLoading={isDeleting}
      />
    </div>
  )
}
