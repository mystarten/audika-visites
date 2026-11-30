import type { Person } from './types'

/**
 * AJOUTER UN RÔLE : ajouter une entrée ici (ex. DIR = directeur national).
 *  - level  : plus c'est haut, plus le rôle est élevé (sert au tri)
 *  - scope  : périmètre de données visible : 'all' (tout), 'region' (sa région), 'self' (ses centres)
 *  - home   : page d'accueil du rôle
 *  - nav    : entrées du menu
 */
export interface NavItem {
  to: string
  label: string
  icon: 'home' | 'pin' | 'clipboard' | 'bell' | 'settings' | 'globe' | 'users'
}

export interface RoleDef {
  key: string
  label: string
  short: string
  level: number
  scope: 'all' | 'region' | 'self'
  canCreateVisit: boolean
  canAlert: boolean
  canAdmin: boolean
  home: (p: Person) => string
  nav: (p: Person) => NavItem[]
}

const common = (extra: NavItem[] = []): NavItem[] => [
  { to: '/centres', label: 'Centres', icon: 'pin' },
  { to: '/visites', label: 'Base visites', icon: 'clipboard' },
  { to: '/actions', label: 'Actions', icon: 'bell' },
  ...extra,
]

export const ROLES: Record<string, RoleDef> = {
  ADMIN: {
    key: 'ADMIN',
    label: 'Administrateur',
    short: 'Admin',
    level: 100,
    scope: 'all',
    canCreateVisit: true,
    canAlert: true,
    canAdmin: true,
    home: () => '/national',
    nav: () => [
      { to: '/national', label: 'National', icon: 'globe' },
      ...common([
        { to: '/organisation', label: 'Organisation', icon: 'users' },
        { to: '/parametres', label: 'Réglages', icon: 'settings' },
      ]),
    ],
  },
  RR: {
    key: 'RR',
    label: 'Responsable région',
    short: 'RR',
    level: 50,
    scope: 'region',
    canCreateVisit: true,
    canAlert: true,
    canAdmin: false,
    home: (p) => `/region/${p.region_id}`,
    nav: (p) => [{ to: `/region/${p.region_id}`, label: 'Ma région', icon: 'home' }, ...common()],
  },
  RS: {
    key: 'RS',
    label: 'Responsable secteur',
    short: 'RS',
    level: 10,
    scope: 'self',
    canCreateVisit: true,
    canAlert: false,
    canAdmin: false,
    home: (p) => `/secteur/${p.id}`,
    nav: (p) => [{ to: `/secteur/${p.id}`, label: 'Mon secteur', icon: 'home' }, ...common()],
  },
}

const FALLBACK: RoleDef = { ...ROLES.RS, key: '?', label: 'Utilisateur', short: '?', level: 0 }

export const roleOf = (p: Pick<Person, 'role'> | null | undefined): RoleDef =>
  (p && ROLES[p.role]) || FALLBACK
