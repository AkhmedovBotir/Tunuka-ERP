import { apiRequest } from './client'
import type { LoginResponse, User } from '../types'

export async function login(
  username: string,
  password: string,
): Promise<LoginResponse> {
  return apiRequest<LoginResponse>('/auth/login', {
    method: 'POST',
    body: { username, password },
    skipAuth: true,
    retryOn401: false,
  })
}

export async function fetchMe(): Promise<User> {
  return apiRequest<User>('/auth/me')
}