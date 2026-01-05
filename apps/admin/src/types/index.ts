export type UserRole = 'admin' | 'basic_user'

export interface User {
  id: string
  firstName: string
  lastName: string
  email: string
  role: UserRole
  organizationId?: string
  organizationName?: string
  createdAt: string
  updatedAt: string
}

export interface Organization {
  id: string
  name: string
  code: string
}

export interface PaginationState {
  page: number
  pageSize: number
  total: number
}

export interface CreateUserPayload {
  firstName: string
  lastName: string
  email: string
  role: UserRole
  organizationId?: string
}

export interface UpdateUserPayload extends Partial<CreateUserPayload> {
  id: string
}

export interface ApiResponse<T> {
  success: boolean
  data: T
  message?: string
}

export interface PaginatedResponse<T> {
  items: T[]
  page: number
  pageSize: number
  total: number
  totalPages: number
}
