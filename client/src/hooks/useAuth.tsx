import { createContext, useContext, useState, type ReactNode } from 'react';
import { session } from '../services/api';
import type { Role, User } from '../types';
const Context = createContext<{ user: User | null; login: (token: string, user: User) => void; logout: () => void; can: (role: Role) => boolean }>(null!);
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState(session.token() ? session.user() : null);
  return <Context.Provider value={{ user, login: (token, u) => { session.save(token, u); setUser(u); }, logout: () => { session.clear(); setUser(null); }, can: role => user?.role === 'Admin' || user?.role === role || (['Operations', 'Warehouse'].includes(user?.role ?? '') && ['Operations', 'Warehouse'].includes(role)) }}>{children}</Context.Provider>;
}
export const useAuth = () => useContext(Context);
