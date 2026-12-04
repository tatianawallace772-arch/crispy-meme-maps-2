import { JSDOM } from 'jsdom'

const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
  url: 'http://localhost:5173/',
  pretendToBeVisual: true,
})

const g = globalThis as any
g.window = dom.window
g.document = dom.window.document
Object.defineProperty(g, 'navigator', { value: dom.window.navigator, configurable: true })
g.localStorage = dom.window.localStorage
g.sessionStorage = dom.window.sessionStorage
g.HTMLElement = dom.window.HTMLElement
g.Element = dom.window.Element
g.Node = dom.window.Node
g.MouseEvent = dom.window.MouseEvent
g.KeyboardEvent = dom.window.KeyboardEvent
g.getComputedStyle = dom.window.getComputedStyle
g.requestAnimationFrame = (cb: any) => setTimeout(() => cb(performance.now()), 0)
g.cancelAnimationFrame = (id: any) => clearTimeout(id)
g.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} })
g.ResizeObserver = class { observe() {} disconnect() {} }
Object.defineProperty(g, 'crypto', { value: g.crypto ?? {}, configurable: true })
if (!g.crypto.randomUUID) g.crypto.randomUUID = () => '11111111-1111-4111-8111-111111111111'
dom.window.matchMedia = g.matchMedia
;(dom.window.Element.prototype as any).scrollTo = function (opts: any) {
  if (opts && typeof opts === 'object') this.scrollTop = opts.top ?? 0
}
dom.window.ResizeObserver = g.ResizeObserver

const geo = {
  getCurrentPosition: (ok: any) => {
    g.__geoCalls = (g.__geoCalls ?? 0) + 1
    setTimeout(() => ok({ coords: { longitude: -85.3097, latitude: 35.0456, accuracy: 20 } }), 25)
  },
  watchPosition: () => 1,
  clearWatch: () => {},
}
for (const nav of [globalThis.navigator as any, dom.window.navigator as any]) {
  try {
    Object.defineProperty(nav, 'geolocation', { value: geo, configurable: true, writable: true })
  } catch (err) {
    console.log('geo define failed', (err as Error).message)
  }
}

g.fetch = async () => ({ ok: false, status: 503, json: async () => ({}), text: async () => '' })

const errors: string[] = []
const origError = console.error
console.error = (...args: any[]) => {
  const msg = args.map(String).join(' ')
  if (/React Router|Warning: ReactDOM.render|not wrapped in act/.test(msg)) return
  errors.push(msg)
  origError(...args)
}

async function main() {
  const React = await import('react')
  const { createRoot } = await import('react-dom/client')
  const App = (await import('../src/App')).default
  const container = dom.window.document.getElementById('root')!
  const root = createRoot(container)
  root.render(React.createElement(App))
  await new Promise((r) => setTimeout(r, 900))

  const html = container.innerHTML
  const text = container.textContent ?? ''
  const expect = [
    ['brand', 'Arena Maps'],
    ['search placeholder', 'Search places'],
    ['explore tab', 'Explore'],
    ['saved tab', 'Saved'],
    ['categories', 'Restaurants'],
    ['ask promo', 'Ask Maps anything'],
    ['ask fab', 'Ask Maps'],
    ['quick routes', 'Half-day plan'],
  ]
  let fails = 0
  for (const [name, needle] of expect) {
    const ok = name === 'search placeholder' ? html.includes(needle) : text.includes(needle)
    if (!ok) { fails++; console.log('MISSING:', name, needle) }
    else console.log('ok:', name)
  }

  // style control exists via aria-label
  if (container.querySelector('[aria-label="Map styles"]')) console.log('ok: style controls')
  else { fails++; console.log('MISSING: style controls') }

  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
  const doc = dom.window.document
  const byText = (needle: string, sel = 'button') =>
    Array.from(doc.querySelectorAll(sel)).find((el) => (el.textContent ?? '').includes(needle)) as HTMLElement | undefined
  const click = (el?: HTMLElement) => el?.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, cancelable: true }))

  // 0. Style menu renders local swatches (Static Images returns 500 for raster styles)
  click(doc.querySelector('[aria-label="Map styles"]') as HTMLElement)
  await wait(120)
  const swatches = doc.querySelectorAll('.style-option__swatch')
  if (swatches.length >= 6) console.log('ok: style swatches', swatches.length)
  else { fails++; console.log('FAIL: style swatches', swatches.length) }
  if (doc.querySelectorAll('.style-option__thumb img').length === 0) console.log('ok: no network thumbnails')
  else { fails++; console.log('FAIL: style thumbnails still fetch images') }
  click(doc.querySelector('[aria-label="Map styles"]') as HTMLElement)
  await wait(120)

  // 1. Ask panel embeds the Dappier widget
  click(doc.querySelector('.ask-fab') as HTMLElement)
  await wait(140)
  const askEl = doc.querySelector('.ask')
  if (askEl?.classList.contains('is-open')) console.log('ok: ask panel opens')
  else { fails++; console.log('FAIL: ask panel did not open') }
  const askFrame = doc.querySelector('.ask__frame') as HTMLIFrameElement | null
  const askSrc = askFrame?.getAttribute('src') ?? ''
  if (askSrc.includes('web.dappier.com')) console.log('ok: ask widget embedded', askSrc)
  else { fails++; console.log('FAIL: ask widget iframe missing', (askEl?.innerHTML ?? '').slice(0, 200)) }
  if ((askEl?.textContent ?? '').includes('Powered by Dappier')) console.log('ok: ask header labels the widget')
  else { fails++; console.log('FAIL: ask header label') }

  // 2. Widget can be opened standalone, and the panel closes
  const askExternal = doc.querySelector('[aria-label="Open Ask Maps in a new tab"]') as HTMLAnchorElement | null
  if ((askExternal?.getAttribute('href') ?? '').includes('web.dappier.com')) console.log('ok: open-in-new-tab link')
  else { fails++; console.log('FAIL: external widget link') }
  click(doc.querySelector('[aria-label="Close Ask Maps"]') as HTMLElement)
  await wait(140)
  if (!(doc.querySelector('.ask')?.classList.contains('is-open'))) console.log('ok: ask panel closes')
  else { fails++; console.log('FAIL: ask panel did not close') }

  // 3. Category search (network fails => toast)
  click(byText('Restaurants'))
  await wait(600)
  if (doc.querySelector('.toast')) console.log('ok: toast on failed category search')
  else { fails++; console.log('FAIL: no toast after failed search') }

  // 4. Saved tab
  click(byText('Saved'))
  await wait(150)
  if ((doc.body.textContent ?? '').includes('Nothing saved yet')) console.log('ok: saved empty state')
  else { fails++; console.log('FAIL: saved empty state') }

  // 5. Theme toggle
  const themeBtn = doc.querySelector('[aria-label="Toggle dark mode"]') as HTMLElement
  click(themeBtn)
  await wait(150)
  if (doc.documentElement.dataset.theme === 'dark') console.log('ok: dark theme applied')
  else { fails++; console.log('FAIL: theme not applied') }

  // 6. Settings modal
  click(doc.querySelector('[aria-label="Settings"]') as HTMLElement)
  await wait(150)
  if (doc.querySelector('.modal')) console.log('ok: settings modal opens')
  else { fails++; console.log('FAIL: settings modal') }
  click(doc.querySelector('[aria-label="Close settings"]') as HTMLElement)
  await wait(120)
  if (!doc.querySelector('.modal')) console.log('ok: settings modal closes')
  else { fails++; console.log('FAIL: settings modal close') }

  // 7. Mocked network, then search a place and open its details
  const json = (body: any, status = 200) => ({ ok: status < 400, status, headers: { get: () => 'application/json' }, json: async () => body, text: async () => JSON.stringify(body) })
  g.fetch = async (url: any) => {
    const u = String(url)
    if (u.includes('directions/v5')) return json({
      routes: [{
        distance: 1250, duration: 360,
        geometry: { type: 'LineString', coordinates: [[-85.31, 35.045], [-85.30, 35.05], [-85.29, 35.055]] },
        legs: [{ steps: [
          { maneuver: { instruction: 'Head north on Market St', type: 'depart', modifier: 'straight' }, distance: 400, duration: 90 },
          { maneuver: { instruction: 'Turn right onto E 4th St', type: 'turn', modifier: 'right' }, distance: 850, duration: 270 },
        ] }],
      }],
    })
    if (u.includes('/suggest')) return json({ suggestions: [{ mapbox_id: 'poi.123', name: 'Mean Mug Coffee', place_formatted: 'Chattanooga, TN', feature_type: 'poi' }] })
    if (u.includes('geocode') || u.includes('searchbox')) return json({ features: [{ properties: { name: 'Mean Mug Coffee', full_address: '407 E Main St, Chattanooga, TN', place_formatted: 'Chattanooga, TN', coordinates: { longitude: -85.3111, latitude: 35.0099 }, mapbox_id: 'poi.123', feature_type: 'poi', poi_category: ['cafe'] }, geometry: { coordinates: [-85.3111, 35.0099] } }] })
    return json({}, 503)
  }

  const searchBox = doc.querySelector('.searchbox input') as HTMLInputElement | null
  if (!searchBox) { fails++; console.log('FAIL: search input missing for place flow') }
  else {
    const setSearch = (input: HTMLInputElement, value: string) => {
      const setter = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value')!.set!
      setter.call(input, value)
      input.dispatchEvent(new dom.window.Event('input', { bubbles: true }))
    }
    searchBox.focus()
    searchBox.dispatchEvent(new dom.window.FocusEvent('focusin', { bubbles: true }))
    await wait(80)
    setSearch(searchBox, 'Mean Mug')
    await wait(500)
    const picks = doc.querySelectorAll('.suggestion')
    if (picks.length > 0) console.log('ok: suggestions appear', picks.length)
    else { fails++; console.log('FAIL: no suggestions') }
    click(picks[0] as HTMLElement)
    await wait(450)
  }

  // 8. Place details from the picked suggestion
  const detailText = doc.querySelector('.panel')?.textContent ?? ''
  if (detailText.includes('Mean Mug Coffee') && detailText.includes('Directions')) console.log('ok: place details open')
  else { fails++; console.log('FAIL: place details', detailText.slice(0, 200)) }

  // 9. Directions from place details
  click(doc.querySelector('.action--primary') as HTMLElement)
  await wait(800)
  const dirText = doc.querySelector('.panel')?.textContent ?? ''
  if (doc.querySelector('.route-summary')) console.log('ok: route summary rendered')
  else { fails++; console.log('FAIL: route summary', dirText.slice(0, 300)) }
  if (dirText.includes('Head north on Market St')) console.log('ok: turn-by-turn steps rendered')
  else { fails++; console.log('FAIL: steps missing', dirText.slice(0, 400)) }
  if (doc.querySelector('.route-endpoint--a') || doc.querySelector('.route-endpoint--b')) console.log('ok: route endpoint markers')
  else console.log('note: route endpoint markers not observable')

  // 10. Share copies link (clipboard stubbed)
  Object.defineProperty(dom.window.navigator, 'clipboard', { value: { writeText: async () => {} }, configurable: true })
  click(doc.querySelector('[aria-label="Share this map"]') as HTMLElement)
  await wait(200)
  if ((doc.body.textContent ?? '').includes('Link copied')) console.log('ok: share copies link')
  else { fails++; console.log('FAIL: share toast', (doc.body.textContent ?? '').slice(-160)) }

  // 11. Search flows
  const pressEscape = () => doc.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  pressEscape()
  await wait(150)
  pressEscape()
  await wait(250)
  if (doc.querySelector('[aria-label="Back to results"]')) {
    click(doc.querySelector('[aria-label="Back to results"]') as HTMLElement)
    await wait(250)
  }

  const searchInput = doc.querySelector('.searchbox input') as HTMLInputElement | null
  if (!searchInput) { fails++; console.log('MISSING: search input after closing directions') }
  else {
    const setValue = (input: HTMLInputElement, value: string) => {
      const setter = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value')!.set!
      setter.call(input, value)
      input.dispatchEvent(new dom.window.Event('input', { bubbles: true }))
    }
    searchInput.focus()
    searchInput.dispatchEvent(new dom.window.FocusEvent('focusin', { bubbles: true }))
    await wait(80)
    setValue(searchInput, 'Mean Mug')
    await wait(450)
    const suggestions = doc.querySelectorAll('.suggestion')
    if (suggestions.length > 0) console.log('ok: suggestions appear', suggestions.length)
    else { fails++; console.log('FAIL: no suggestions') }
    click(suggestions[0] as HTMLElement)
    await wait(400)
    const picked = doc.querySelector('.panel')?.textContent ?? ''
    if (picked.includes('Mean Mug Coffee') && picked.includes('Directions')) console.log('ok: suggestion opens place details')
    else { fails++; console.log('FAIL: suggestion pick', picked.slice(0, 200)) }

    // Save it
    const savePlace = doc.querySelector('[aria-label="Save place"]') as HTMLElement | null
    click(savePlace ?? undefined)
    await wait(200)
    if (doc.querySelector('.icon-btn.is-saved')) console.log('ok: save toggles state')
    else { fails++; console.log('FAIL: save state') }
    const savedToast = Array.from(doc.querySelectorAll('.toast')).some((t) => (t.textContent ?? '').includes('Saved Mean Mug'))
    if (savedToast) console.log('ok: save toast')
    else console.log('note: save toast not found')

    // Back, then raw search via Enter
    click(doc.querySelector('[aria-label="Back to results"]') as HTMLElement)
    await wait(200)
    const input2 = doc.querySelector('.searchbox input') as HTMLInputElement
    setValue(input2, 'coffee')
    input2.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    await wait(600)
    if (doc.querySelectorAll('.result').length > 0) console.log('ok: enter search shows results')
    else { fails++; console.log('FAIL: results missing', (doc.querySelector('.panel')?.textContent ?? '').slice(0, 200)) }

    // Saved tab shows the saved place
    if (doc.querySelector('[aria-label="Back to results"]')) {
      click(doc.querySelector('[aria-label="Back to results"]') as HTMLElement)
      await wait(200)
    }
    const clearLink = byText('Clear')
    if (clearLink) {
      click(clearLink)
      await wait(200)
    }
    click(byText('Saved'))
    await wait(300)
    const savedRow = doc.querySelector('.result__badge--saved')
    if (savedRow && (savedRow.closest('.result')?.textContent ?? '').includes('Mean Mug Coffee')) console.log('ok: saved tab lists place')
    else { fails++; console.log('FAIL: saved tab', (doc.querySelector('.panel')?.textContent ?? '').slice(0, 220)) }
  }

  console.log('rendered nodes:', doc.querySelectorAll('*').length, '| console errors:', errors.length)
  if (errors.length) {
    console.log('--- console errors ---')
    errors.slice(0, 8).forEach((e) => console.log(e.slice(0, 500)))
  }
  root.unmount()

  console.log(fails === 0 && errors.length === 0 ? '\nSMOKE PASSED' : '\nSMOKE FAILED')
  process.exit(fails === 0 && errors.length === 0 ? 0 : 1)
}

main().catch((err) => {
  console.error('SMOKE CRASH', err)
  process.exit(1)
})
