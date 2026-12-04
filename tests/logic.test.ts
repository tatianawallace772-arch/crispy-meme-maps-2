import { parseAskAnswer, extractCandidatePlaceNames, parseAskAnswer as p2 } from '../src/lib/ask'
import { extractAnswer } from '../server/askCore'
import { formatDistance, formatDuration, extractCoords, boundsOf, toDMS } from '../src/lib/geo'

let failures = 0
function check(name: string, cond: boolean, extra?: unknown) {
  if (!cond) { failures++; console.log('FAIL:', name, extra ?? '') } else console.log('ok:', name)
}

// 1. fenced JSON with say + places
const a = parseAskAnswer(`Here you go!\n\n\`\`\`json\n{"say":"Try **Mean Mug** for coffee.","places":[{"name":"Mean Mug","lat":35.0099,"lng":-85.3111},{"name":"Be Caffeinated","lat":35.04,"lng":-85.3}],"center":{"lat":35.02,"lng":-85.31},"zoom":14}\n\`\`\``)
check('json say extracted', a.text.includes('Mean Mug'), a.text)
check('json places parsed', a.places.length === 2, a.places)
check('json center parsed', !!a.action.center, a.action)

// 2. inline directive
const b = parseAskAnswer('Route time!\n[[map: {"places":[{"name":"Coolidge Park","lat":35.0606,"lng":-85.3085}],"route":{"from":"Coolidge Park","to":"Hunter Museum","mode":"walking"}}]]')
check('directive places', b.places.length === 1, b.places)
check('directive route', b.action.route?.mode === 'walking', b.action.route)
check('directive text kept', b.text.includes('Route time!'), b.text)

// 3. plain markdown
const c = parseAskAnswer(`**Top picks near you**\n- **Mean Mug Coffee** — great patio\n- Rembrandt's Coffee House: classic\n- "Clumpies Ice Cream" for dessert`)
const names = extractCandidatePlaceNames(c.text, 4)
check('plain text survives', c.text.includes('Top picks'))
check('candidates found', names.length >= 3, names)
check('candidate bold clean', names.some((n) => /Mean Mug/i.test(n)), names)

// 4. bare JSON answer
const d = parseAskAnswer('{"places":[{"name":"X","lat":1,"lng":2}],"say":"Found one."}')
check('bare json say', d.text === 'Found one.', d.text)
check('bare json places', d.places.length === 1, d.places)

// 5. extractAnswer shapes
check('openai shape', extractAnswer({ choices: [{ message: { content: 'Hello there' } }] }) === 'Hello there')
check('nested data', extractAnswer({ data: { answer: 'Nested answer here' } }) === 'Nested answer here')
check('plain string', extractAnswer('just text') === 'just text')
check('answer array', extractAnswer({ answer: ['one', 'two'] }).includes('two'))
check('sse-ish object', extractAnswer({ output: { text: 'deep output text' } }) === 'deep output text')

// 6. geo helpers
check('dist ft', formatDistance(30).includes('ft'), formatDistance(30))
check('dist mi', formatDistance(3200).includes('mi'), formatDistance(3200))
check('duration', formatDuration(3900) === '1 hr 5 min', formatDuration(3900))
const cc = extractCoords('meet at 35.0456, -85.3097 sharp')
check('coords parse', cc?.lat === 35.0456 && cc?.lng === -85.3097, cc)
const bb = boundsOf([{ lng: -85.4, lat: 35 }, { lng: -85.2, lat: 35.1 }])
check('bounds', bb?.[0] === -85.4 && bb?.[3] === 35.1, bb)
check('dms', toDMS(35.0456, 'lat').endsWith('N'), toDMS(35.0456, 'lat'))

// 7. idempotent-ish
check('empty answer', p2('').text === '')

console.log(failures === 0 ? '\nALL LOGIC TESTS PASSED' : `\n${failures} FAILURES`)
process.exit(failures ? 1 : 0)
