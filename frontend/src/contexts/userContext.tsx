import { useContext, createContext, useCallback, type ReactNode, useState } from "react";
const API_URL = import.meta.env.VITE_BACKEND_ADDRESS

export interface UserData {
  id: string
  username: string
  email: string
  avatar: string | null
  role: string
  createdAt: string
  background: string | null
}

interface User {
  checkingUser: boolean
  user: UserData | null
  setUser: (user: UserData | null) => void
  getUser: () => Promise<UserData | null>
  logout: () => void
}

const UserContext = createContext<User | null>(null)

export function UserProvider({ children }: {children: ReactNode}) {
  const [checkingUser, setCheckingUser] = useState(true)
  const [ user, setUser ] = useState<UserData | null>(null)

  const logout = useCallback(() => {
    localStorage.removeItem("access-token")
    setUser(null)
  }, [])

  const getUser = useCallback(async () => {
    const token = localStorage.getItem("access-token")
    try {
      if (!token) {
        setUser(null)
        return null
      }
      const res = await fetch(`${API_URL}/api/me`, {
        headers: { Authorization: `Bearer ${token}` }
      })
      if (!res.ok) throw new Error("Nie można pobrać profilu użytkownika")
      const data: UserData = await res.json()
      if (token !== localStorage.getItem("access-token")) return null
      setUser(data)
      return data
    } finally {
      setCheckingUser(false)
    }
  }, [])

  return (
    <UserContext.Provider value={{ checkingUser, user, setUser, getUser, logout }}>
      { children }
    </UserContext.Provider>
  )
}

export default function useUser() {
  const context = useContext(UserContext)
  if (!context) {
    throw new Error("useUser musi być użyte wewnątrz UserProvider.")
  }
  return context
}