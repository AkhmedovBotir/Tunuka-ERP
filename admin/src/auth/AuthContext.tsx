import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchMe, login as apiLogin } from '../api/auth'
import { clearTokens, storeTokens } from '../api/client'
import type { User } from '../types'

interface AuthContextValue {
  user: User | null
  isLoading: boolean
  isAuthenticated: boolean
  login: (username: string, password: string) => Promise<void>
  logout: () => void
}

const AuthContext = createContext<AuthContextValue | null>(null)

function readHasToken(): boolean {
  return typeof localStorage !== 'undefined' && !!localStorage.getItem('access_token')
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const [hasToken, setHasToken] = useState(readHasToken)

  const meQuery = useQuery({
    queryKey: ['auth', 'me'],
    queryFn: fetchMe,
    enabled: hasToken,
    retry: false,
  })

  useEffect(() => {
    const onLogout = () => {
      clearTokens()
      setHasToken(false)
      queryClient.setQueryData(['auth', 'me'], null)
      queryClient.removeQueries({ queryKey: ['auth', 'me'] })
    }
    window.addEventListener('auth:logout', onLogout)
    return () => window.removeEventListener('auth:logout', onLogout)
  }, [queryClient])

  const login = useCallback(
    async (username: string, password: string) => {
      const res = await apiLogin(username, password)
      storeTokens(res)
      setHasToken(true)
      if (res.user) {
        queryClient.setQueryData(['auth', 'me'], res.user)
      } else {
        await queryClient.fetchQuery({ queryKey: ['auth', 'me'], queryFn: fetchMe })
      }
    },
    [queryClient],
  )

  const logout = useCallback(() => {
    clearTokens()
    setHasToken(false)
    queryClient.clear()
    window.dispatchEvent(new Event('auth:logout'))
  }, [queryClient])

  const user = meQuery.data ?? null
  const isLoading = hasToken && meQuery.isLoading && !user
  const isAuthenticated = !!user

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isLoading,
      isAuthenticated,
      login,
      logout,
    }),
    [user, isLoading, isAuthenticated, login, logout],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
