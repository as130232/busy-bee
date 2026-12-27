import { Navigate } from 'react-router-dom'
import { Fragment, type ReactNode } from 'react'

import { Loader } from './Loader'
import { useAuth } from '../hooks/useAuth'

export function RequireAuth({ children }: { children: ReactNode }) {
  const { user, initializing } = useAuth()

  if (initializing)
    return (
      <main className="flex min-h-dvh items-center justify-center">
        <Loader />
      </main>
    )
  if (!user) return <Navigate to="/login" replace />
  // 直接切換登入帳號時卸載前一人的頁面與暫存草稿。
  return <Fragment key={user.id}>{children}</Fragment>
}
