/**
 * Test de bout en bout : L'APPLICATION (navigateur réel, branchée sur un backend type Supabase) et le SERVEUR MCP lisent la même base.
 * On saisit une visite dans l'app puis on vérifie que l'app ET le MCP affichent les mêmes chiffres et que le centre n'est plus « à visiter ».
 * Usage : NODE_PATH=$(npm root -g) node scripts/e2e-app-mcp.mjs   (nécessite Playwright, installé séparément)
 */
import { createRequire } from 'node:module'
import { execFileSync, spawn } from 'node:child_process'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'
const require = createRequire(import.meta.url)
const { chromium } = require('playwright')
const { generateDemo, syntheticSource } = await import('../supabase/functions/_shared/demo.ts')
const { createSupabaseRepo } = await import('../supabase/functions/_shared/mcp/repo.ts')
const { createApp } = await import('../supabase/functions/_shared/mcp/server.ts')
const { fakeDb, serve } = await import('../tests/helpers.ts')
const { servePostgrest } = await import('../tests/fake-postgrest.ts')

const now = new Date()
const snap = generateDemo(now, syntheticSource(now))
const tables = { regions: snap.regions, people: snap.people, centers: snap.centers, questions: snap.questions, visits: snap.visits, actions: snap.actions, settings: snap.settings, indicators: snap.indicators }
const rest = await servePostgrest(tables, { writable: true })
const mcp = await serve(createApp(createSupabaseRepo(fakeDb(tables).client, { ttlMs: 0 })))
const out = mkdtempSync(join(tmpdir(), 'audika-dist-'))
execFileSync('npx', ['vite', 'build', '--outDir', out, '--emptyOutDir'], { env: { ...process.env, VITE_SUPABASE_URL: rest.url, VITE_SUPABASE_ANON_KEY: 'cle-anon-de-test' }, stdio: 'ignore' })
const preview = spawn('npx', ['vite', 'preview', '--outDir', out, '--port', '4181', '--strictPort', '--host', '127.0.0.1'], { stdio: 'ignore', detached: true })
await new Promise((r) => setTimeout(r, 3500))

const client = new Client({ name: 'e2e', version: '1' })
await client.connect(new StreamableHTTPClientTransport(new URL(mcp.url)))
const tool = async (name, args) => JSON.parse((await client.callTool({ name, arguments: args })).content[0].text)
const browser = await chromium.launch()
const errors = []
try {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, locale: 'fr-FR', reducedMotion: 'reduce' })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && !/WebSocket|realtime/i.test(m.text()) && errors.push(m.text()))
  await page.goto('http://127.0.0.1:4181/')
  await page.waitForSelector('.banner.warn')
  console.log('OK  bannière :', (await page.locator('.banner.warn').innerText()).replace(/\n/g, ' ').slice(0, 90))
  await page.waitForSelector('.kpis')
  const regions = snap.regions.map((r) => r.name)
  console.log('OK  l\'application lit la base distante :', await page.locator('.page-head h1').innerText(), '| régions en base :', regions.join(', '))

  // profil RS du secteur NE-1
  const rs = snap.people.find((p) => p.role === 'RS' && p.sector_name === 'NE-1')
  await page.locator('select.persona').selectOption(rs.id)
  await page.waitForSelector('.tour-item')
  const kpiDone = async () => Number((await page.locator('.kpi').nth(1).innerText()).match(/(\d+)\s*\n?\s*\/\s*(\d+)/)[1])
  const done0 = await kpiDone()
  const row = page.locator('.tour-item', { hasText: 'À visiter' }).first()
  const code = (await row.locator('b').innerText()).trim()
  const before = await tool('chercher_centres', { nom: code })
  assert.notEqual(before.resultats[0].statut, 'Fait')
  const synBefore = await tool('synthese_region', { region: 'NORD-EST' })
  console.log(`OK  avant : ${code} est « ${before.resultats[0].statut} » dans le MCP ; app : ${done0} centres visités ; MCP NORD-EST : ${synBefore.centres_visites_cette_periode}/${synBefore.centres_total}`)

  await row.locator('.btn-primary').click()
  await page.waitForSelector('.q-card')
  const cards = page.locator('.q-card')
  for (let i = 0; i < 5; i++) {
    const c = cards.nth(i)
    if (await c.locator('.scale-btn').count()) await c.locator('.scale-btn').nth(1).click()
    else await c.locator('.choice-btn').last().click()
  }
  await page.locator('textarea').fill('Visite saisie par le test de bout en bout')
  await page.getByRole('button', { name: 'Valider la visite' }).click()
  await page.waitForSelector('.done-box')
  await page.waitForTimeout(800)

  const saved = tables.visits.find((v) => v.comment === 'Visite saisie par le test de bout en bout')
  assert.ok(saved, 'la visite est arrivée dans la base distante (POST upsert)')
  assert.equal(saved.visited_by, rs.id)
  assert.equal(saved.snapshot.center_code, code)
  console.log('OK  la visite est enregistrée dans la base distante : visited_by correct, instantané du centre et des indicateurs présent')

  await page.goto('http://127.0.0.1:4181/#/secteur/' + rs.id)
  await page.waitForSelector('.tour-item')
  assert.equal(await kpiDone(), done0 + 1)
  const afterUI = await page.locator('.tour-item').locator('b').allInnerTexts()
  assert.ok(!afterUI.includes(code), 'le centre n\'est plus dans « À visiter » (app)')
  await page.getByRole('button', { name: /^Faits/ }).click()
  assert.equal(await page.locator('.tour-item', { hasText: code }).locator('.pill').innerText(), 'Fait')
  console.log(`OK  app : ${code} passe à « Fait », centres visités ${done0} -> ${done0 + 1}`)

  const after = await tool('chercher_centres', { nom: code })
  assert.equal(after.resultats[0].statut, 'Fait')
  const list = await tool('centres_a_visiter', { secteur: 'NE-1', limite: 100 })
  assert.ok(!list.resultats.some((r) => r.code === code), 'le centre n\'est plus dans « à visiter » (MCP)')
  const synAfter = await tool('synthese_region', { region: 'NORD-EST' })
  assert.equal(synAfter.centres_visites_cette_periode, synBefore.centres_visites_cette_periode + 1)
  assert.equal(synAfter.visites_cette_periode, synBefore.visites_cette_periode + 1)
  console.log(`OK  MCP : ${code} passe à « Fait », NORD-EST ${synBefore.centres_visites_cette_periode} -> ${synAfter.centres_visites_cette_periode} centres visités, visites ${synBefore.visites_cette_periode} -> ${synAfter.visites_cette_periode}`)

  // mêmes chiffres dans l'app (profil RR NORD-EST) et dans le MCP
  const rr = snap.people.find((p) => p.role === 'RR' && p.region_id === snap.regions.find((r) => r.name === 'NORD-EST').id)
  await page.locator('select.persona').selectOption(rr.id)
  await page.waitForSelector('.overview')
  await page.waitForTimeout(1500)
  const kpis = (await page.locator('.kpi').allInnerTexts()).map((t) => t.replace(/\n/g, ' '))
  const cov = kpis.find((k) => /COUVERTURE/i.test(k))
  const m = cov.match(/(\d+)\s*\/\s*(\d+)/)
  assert.equal(Number(m[1]), synAfter.centres_visites_cette_periode)
  assert.equal(Number(m[2]), synAfter.centres_total)
  const score = kpis.find((k) => /SCORE MOYEN/i.test(k)).match(/(\d+,\d)\s*\/5/)[1]
  assert.equal(score, String(synAfter.score_moyen_sur_5).replace('.', ','))
  const donut = await page.locator('.donut-c small').innerText()
  assert.ok(donut.includes(`${synAfter.centres_visites_cette_periode} / ${synAfter.centres_total}`))
  console.log(`OK  app = MCP pour NORD-EST : couverture ${m[1]}/${m[2]}, score moyen ${score}/5, anneau « ${donut} »`)
  assert.deepEqual(errors, [], 'aucune erreur navigateur')
  console.log('\nTOUT EST COHÉRENT entre l\'application et le serveur MCP. Erreurs navigateur :', errors.length)
} catch (e) {
  console.error('ÉCHEC :', e.message, '\nErreurs navigateur :', errors)
  process.exitCode = 1
} finally {
  await browser.close()
  await client.close()
  try { process.kill(-preview.pid) } catch { /* déjà arrêté */ }
  await mcp.close()
  await rest.close()
}
