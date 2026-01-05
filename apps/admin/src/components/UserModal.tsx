import { useState, useEffect } from 'react'
import { Modal } from './Modal'
import { useOrganizationStore, useNotificationStore } from '@/store'
import type { User, UserRole, CreateUserPayload } from '@/types'
import { cn } from '@/lib/utils'

interface UserModalProps {
  isOpen: boolean
  onClose: () => void
  onSave: (data: CreateUserPayload) => Promise<void>
  user?: User | null
}

interface FormData {
  firstName: string
  lastName: string
  email: string
  role: UserRole | ''
  organizationId: string
}

interface FormErrors {
  firstName?: string
  lastName?: string
  email?: string
  role?: string
  organizationId?: string
}

const initialFormData: FormData = {
  firstName: '',
  lastName: '',
  email: '',
  role: '',
  organizationId: '',
}

export function UserModal({ isOpen, onClose, onSave, user }: UserModalProps) {
  const [formData, setFormData] = useState<FormData>(initialFormData)
  const [errors, setErrors] = useState<FormErrors>({})
  const [isSubmitting, setIsSubmitting] = useState(false)

  const { organizations, fetchOrganizations } = useOrganizationStore()
  const { showNotification } = useNotificationStore()

  const isEditing = !!user

  useEffect(() => {
    if (isOpen) {
      fetchOrganizations()
      if (user) {
        setFormData({
          firstName: user.firstName,
          lastName: user.lastName,
          email: user.email,
          role: user.role,
          organizationId: user.organizationId || '',
        })
      } else {
        setFormData(initialFormData)
      }
      setErrors({})
    }
  }, [isOpen, user, fetchOrganizations])

  const isOrganizationRequired = formData.role === 'basic_user'
  const isOrganizationDisabled = formData.role !== 'basic_user'

  const validateForm = (): boolean => {
    const newErrors: FormErrors = {}

    if (!formData.firstName.trim()) {
      newErrors.firstName = 'First name is required'
    }
    if (!formData.lastName.trim()) {
      newErrors.lastName = 'Last name is required'
    }
    if (!formData.email.trim()) {
      newErrors.email = 'Email is required'
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email)) {
      newErrors.email = 'Invalid email format'
    }
    if (!formData.role) {
      newErrors.role = 'User role is required'
    }
    if (isOrganizationRequired && !formData.organizationId) {
      newErrors.organizationId = 'Organization is required for Basic Users'
    }

    setErrors(newErrors)
    return Object.keys(newErrors).length === 0
  }

  const handleSubmit = async () => {
    if (!validateForm()) return

    setIsSubmitting(true)
    try {
      await onSave({
        firstName: formData.firstName.trim(),
        lastName: formData.lastName.trim(),
        email: formData.email.trim(),
        role: formData.role as UserRole,
        organizationId: isOrganizationRequired ? formData.organizationId : undefined,
      })
      showNotification(
        isEditing ? 'User updated successfully' : 'User successfully created',
        'success'
      )
      onClose()
    } catch (error) {
      showNotification('Failed to save user', 'error')
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleChange = (field: keyof FormData, value: string) => {
    setFormData((prev) => ({ ...prev, [field]: value }))
    if (errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: undefined }))
    }

    // Clear organization when switching to admin
    if (field === 'role' && value === 'admin') {
      setFormData((prev) => ({ ...prev, [field]: value, organizationId: '' }))
    }
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEditing ? 'Edit User' : 'Add User'}
    >
      <div className="space-y-4">
        {/* First Name */}
        <div>
          <label className="input-label">
            First Name <span className="text-danger">*</span>
          </label>
          <input
            type="text"
            value={formData.firstName}
            onChange={(e) => handleChange('firstName', e.target.value)}
            placeholder="Enter First Name"
            className={cn('input-field', errors.firstName && 'border-danger')}
          />
          {errors.firstName && (
            <p className="text-sm text-danger mt-1">{errors.firstName}</p>
          )}
        </div>

        {/* Last Name */}
        <div>
          <label className="input-label">
            Last Name <span className="text-danger">*</span>
          </label>
          <input
            type="text"
            value={formData.lastName}
            onChange={(e) => handleChange('lastName', e.target.value)}
            placeholder="Enter Last Name"
            className={cn('input-field', errors.lastName && 'border-danger')}
          />
          {errors.lastName && (
            <p className="text-sm text-danger mt-1">{errors.lastName}</p>
          )}
        </div>

        {/* Email */}
        <div>
          <label className="input-label">
            Email <span className="text-danger">*</span>
          </label>
          <input
            type="email"
            value={formData.email}
            onChange={(e) => handleChange('email', e.target.value)}
            placeholder="Enter Email"
            className={cn('input-field', errors.email && 'border-danger')}
          />
          {errors.email && (
            <p className="text-sm text-danger mt-1">{errors.email}</p>
          )}
        </div>

        {/* User Role */}
        <div>
          <label className="input-label">
            User Role <span className="text-danger">*</span>
          </label>
          <select
            value={formData.role}
            onChange={(e) => handleChange('role', e.target.value)}
            className={cn('input-field', errors.role && 'border-danger')}
          >
            <option value="">Select User Role</option>
            <option value="admin">Admin</option>
            <option value="basic_user">Basic User</option>
          </select>
          {errors.role && (
            <p className="text-sm text-danger mt-1">{errors.role}</p>
          )}
        </div>

        {/* Organization */}
        <div>
          <label className="input-label">
            Organization <span className="text-danger">*</span>
          </label>
          <select
            value={formData.organizationId}
            onChange={(e) => handleChange('organizationId', e.target.value)}
            disabled={isOrganizationDisabled}
            className={cn(
              'input-field',
              isOrganizationDisabled && 'bg-gray-100 cursor-not-allowed text-gray-500',
              errors.organizationId && 'border-danger'
            )}
          >
            <option value="">Select Organization</option>
            {organizations.map((org) => (
              <option key={org.id} value={org.id}>
                {org.name}
              </option>
            ))}
          </select>
          {isOrganizationDisabled && formData.role && (
            <p className="text-sm text-treasury-lightBlue mt-1">
              ↑ This is disabled until Basic User is selected
            </p>
          )}
          {isOrganizationRequired && !formData.organizationId && (
            <p className="text-sm text-success mt-1">
              ↑ NOW this is enabled and required once Basic User is selected
            </p>
          )}
          {errors.organizationId && (
            <p className="text-sm text-danger mt-1">{errors.organizationId}</p>
          )}
        </div>
      </div>

      {/* Actions */}
      <div className="flex justify-end gap-3 mt-6 pt-4 border-t border-gray-200">
        <button
          onClick={onClose}
          disabled={isSubmitting}
          className="btn-secondary"
        >
          Cancel
        </button>
        <button
          onClick={handleSubmit}
          disabled={isSubmitting}
          className="btn-primary"
        >
          {isSubmitting ? 'Saving...' : 'Save'}
        </button>
      </div>
    </Modal>
  )
}
