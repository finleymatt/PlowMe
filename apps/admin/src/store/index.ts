import { create } from 'zustand'
import type { User, Organization, PaginationState, CreateUserPayload, UpdateUserPayload } from '@/types'
import { userApi } from '@/api/client'
// Note: organizationApi will be used when connecting to real API

interface UserState {
  users: User[]
  pagination: PaginationState
  isLoading: boolean
  error: string | null
  searchQuery: string

  fetchUsers: (page?: number, pageSize?: number) => Promise<void>
  createUser: (payload: CreateUserPayload) => Promise<void>
  updateUser: (payload: UpdateUserPayload) => Promise<void>
  deleteUser: (id: string) => Promise<void>
  setSearchQuery: (query: string) => void
  setPage: (page: number) => void
  setPageSize: (size: number) => void
}

interface OrganizationState {
  organizations: Organization[]
  isLoading: boolean
  error: string | null

  fetchOrganizations: () => Promise<void>
}

interface NotificationState {
  message: string | null
  type: 'success' | 'error' | 'info' | null

  showNotification: (message: string, type: 'success' | 'error' | 'info') => void
  clearNotification: () => void
}

export const useUserStore = create<UserState>((set, get) => ({
  users: [],
  pagination: { page: 1, pageSize: 20, total: 0 },
  isLoading: false,
  error: null,
  searchQuery: '',

  fetchUsers: async (page?: number, pageSize?: number) => {
    const currentPage = page ?? get().pagination.page
    const currentPageSize = pageSize ?? get().pagination.pageSize

    set({ isLoading: true, error: null })
    try {
      const response = await userApi.getUsers({
        page: currentPage,
        pageSize: currentPageSize,
        search: get().searchQuery || undefined,
      })
      set({
        users: response.items,
        pagination: {
          page: response.page,
          pageSize: response.pageSize,
          total: response.total,
        },
        isLoading: false,
      })
    } catch (error) {
      set({ error: 'Failed to fetch users', isLoading: false })
    }
  },

  createUser: async (payload) => {
    set({ isLoading: true, error: null })
    try {
      await userApi.createUser(payload)
      await get().fetchUsers()
    } catch (error) {
      set({ error: 'Failed to create user', isLoading: false })
      throw error
    }
  },

  updateUser: async (payload) => {
    set({ isLoading: true, error: null })
    try {
      await userApi.updateUser(payload)
      await get().fetchUsers()
    } catch (error) {
      set({ error: 'Failed to update user', isLoading: false })
      throw error
    }
  },

  deleteUser: async (id) => {
    set({ isLoading: true, error: null })
    try {
      await userApi.deleteUser(id)
      await get().fetchUsers()
    } catch (error) {
      set({ error: 'Failed to delete user', isLoading: false })
      throw error
    }
  },

  setSearchQuery: (query) => {
    set({ searchQuery: query, pagination: { ...get().pagination, page: 1 } })
  },

  setPage: (page) => {
    set({ pagination: { ...get().pagination, page } })
    get().fetchUsers(page)
  },

  setPageSize: (size) => {
    set({ pagination: { ...get().pagination, pageSize: size, page: 1 } })
    get().fetchUsers(1, size)
  },
}))

// Mock organizations for development
const mockOrganizations: Organization[] = [
  { id: '1', name: 'Bureau of Engraving and Printing', code: 'BEP' },
  { id: '2', name: 'United States Mint', code: 'MINT' },
  { id: '3', name: 'Departmental Offices', code: 'DO' },
  { id: '4', name: 'Internal Revenue Service', code: 'IRS' },
  { id: '5', name: 'Financial Crimes Enforcement Network', code: 'FinCEN' },
  { id: '6', name: 'Office of the Comptroller of the Currency', code: 'OCC' },
  { id: '7', name: 'Bureau of the Fiscal Service', code: 'BFS' },
]

export const useOrganizationStore = create<OrganizationState>((set) => ({
  organizations: [],
  isLoading: false,
  error: null,

  fetchOrganizations: async () => {
    set({ isLoading: true, error: null })
    try {
      // Use mock data for development - comment out and use API in production
      // const organizations = await organizationApi.getOrganizations()
      const organizations = mockOrganizations
      set({ organizations, isLoading: false })
    } catch (error) {
      set({ error: 'Failed to fetch organizations', isLoading: false })
    }
  },
}))

export const useNotificationStore = create<NotificationState>((set) => ({
  message: null,
  type: null,

  showNotification: (message, type) => {
    set({ message, type })
    setTimeout(() => {
      set({ message: null, type: null })
    }, 5000)
  },

  clearNotification: () => {
    set({ message: null, type: null })
  },
}))
