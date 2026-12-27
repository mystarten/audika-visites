import type { Snapshot } from '../lib/types'
import { DEFAULT_QUESTIONS, DemoSource, generateDemo, syntheticSource } from '../../supabase/functions/_shared/demo.ts'
import { adapter } from './index'
import centersData from './real/centers.json'
import indData from './real/indicators.json'

export { DEFAULT_QUESTIONS }

/** Structure réelle (mode local uniquement, voir README) : codes C, secteurs et indicateurs de test. */
const realSource: DemoSource = {
  centers: centersData as DemoSource['centers'],
  indicators: indData as unknown as DemoSource['indicators'],
}

/**
 * Base de départ.
 * - mode local (navigateur) : structure réelle des fichiers fournis ;
 * - mode Supabase : UNIQUEMENT des données 100 % fictives, car cette base est publique (démo sans authentification).
 */
export function generateSeed(now = new Date()): Snapshot {
  return generateDemo(now, adapter.mode === 'supabase' ? syntheticSource(now) : realSource)
}
