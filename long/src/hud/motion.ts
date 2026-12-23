import { createContext } from 'react'

/** True when the page should hold still: no flights, no sliding text. */
export const Calm = createContext(false)

const KEY = 'long-motion'
/** What the device asks for. */
export const asksForLess = () => matchMedia('(prefers-reduced-motion: reduce)').matches
/** What this person picked last time, if they were asked. Storage can be blocked, so both ways are allowed to fail. */
export const savedCalm = (): boolean | null => {
  try { const v = localStorage.getItem(KEY); return v === null ? null : v === 'cut' } catch { return null }
}
export const saveCalm = (calm: boolean) => { try { localStorage.setItem(KEY, calm ? 'cut' : 'fly') } catch { /* next visit asks again */ } }
