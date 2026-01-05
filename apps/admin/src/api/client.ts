import axios from 'axios'
import type {
  User,
  Organization,
  CreateUserPayload,
  UpdateUserPayload,
  ApiResponse,
  PaginatedResponse
} from '@/types'

const API_BASE_URL = import.meta.env.VITE_API_URL || '/api'

const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 30000,
  headers: {
    'Content-Type': 'application/json',
  },
})

// Request interceptor for auth token
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('adminToken')
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

// Response interceptor for error handling
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      localStorage.removeItem('adminToken')
      window.location.href = '/login'
    }
    return Promise.reject(error)
  }
)

export const userApi = {
  getUsers: async (params: {
    page?: number
    pageSize?: number
    search?: string
    role?: string
  }): Promise<PaginatedResponse<User>> => {
    const { data } = await api.get<ApiResponse<PaginatedResponse<User>>>('/admin/users', { params })
    return data.data
  },

  getUser: async (id: string): Promise<User> => {
    const { data } = await api.get<ApiResponse<User>>(`/admin/users/${id}`)
    return data.data
  },

  createUser: async (payload: CreateUserPayload): Promise<User> => {
    const { data } = await api.post<ApiResponse<User>>('/admin/users', payload)
    return data.data
  },

  updateUser: async ({ id, ...payload }: UpdateUserPayload): Promise<User> => {
    const { data } = await api.patch<ApiResponse<User>>(`/admin/users/${id}`, payload)
    return data.data
  },

  deleteUser: async (id: string): Promise<void> => {
    await api.delete(`/admin/users/${id}`)
  },
}

export const organizationApi = {
  getOrganizations: async (): Promise<Organization[]> => {
    const { data } = await api.get<ApiResponse<Organization[]>>('/admin/organizations')
    return data.data
  },
}

export default api
