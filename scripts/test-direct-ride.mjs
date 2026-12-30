// Pedir motorista com preço fechado: regras puras (npm run test:direct-ride)
import test from 'node:test'
import assert from 'node:assert/strict'
import { closedPrice, haversine, kindsOf, lerValor, limiteSugerido, pickupOf, proximaEtapa, settlePrice } from '../src/modules/direct-ride/domain.ts'
import { parseQuote } from '../src/modules/driver-profile/domain.ts'

const S = { minPerMinute: 40 / 60, minFare: 8, defaultHourly: 40 }
const SHAPE = { baseFee: 7, baseDistanceKm: 3, pricePerKmAfterBase: 2 }
const ZERO = { km: 0, minutes: 0 }

test('etapas: a ordem normal é chegada, partida, veículo, pagamento e resumo', () => {
    const r = {}
    let e = 'chegada'; const caminho = [e]
    while (e !== 'recado') { r[e] = true; e = proximaEtapa(e, r); caminho.push(e) }
    assert.deepEqual(caminho, ['chegada', 'partida', 'veiculo', 'pagamento', 'recado'])
})
test('etapas: corrigir a chegada antes de responder o resto NÃO pula para o final ("Falta responder algo acima")', () => {
    assert.equal(proximaEtapa('chegada', { chegada: true }), 'partida')
    assert.equal(proximaEtapa('chegada', { chegada: true, partida: true }), 'veiculo')
    assert.equal(proximaEtapa('partida', { chegada: true, veiculo: true }), 'pagamento')
})
test('etapas: com tudo respondido, trocar uma coisa volta direto ao resumo', () => {
    for (const e of ['chegada', 'partida', 'veiculo', 'pagamento']) assert.equal(proximaEtapa(e, { chegada: true, partida: true, veiculo: true, pagamento: true }), 'recado')
})
test('preço: sem rota não existe preço (antes caía no valor mínimo)', () => {
    assert.equal(closedPrice(parseQuote({ mode: 'platform' }), SHAPE, ZERO, { km: 2, minutes: 4 }, S), null)
})
test('preço: soma ir buscar e respeita o piso da plataforma', () => {
    const q = parseQuote({ mode: 'platform' })
    assert.equal(closedPrice(q, SHAPE, { km: 1, minutes: 3 }, ZERO, S), 8)
    assert.ok(closedPrice(q, SHAPE, { km: 10, minutes: 20 }, { km: 3, minutes: 6 }, S) > closedPrice(q, SHAPE, { km: 10, minutes: 20 }, ZERO, S))
})
test('preço: a tarifa por tempo que o motorista escolheu vale (o texto cru do banco era ignorado)', () => {
    assert.equal(closedPrice(parseQuote({ mode: 'time', price_per_minute: 2 }), SHAPE, { km: 5, minutes: 20 }, ZERO, S), 40)
})
test('valor confirmado: caiu = o menor; subiu pouco = o confirmado; subiu muito = pergunta de novo', () => {
    assert.deepEqual(settlePrice(30, 28), { ok: true, price: 28 })
    assert.deepEqual(settlePrice(30, 32), { ok: true, price: 30 })
    assert.deepEqual(settlePrice(30, 36), { ok: false, price: 36 })
    assert.deepEqual(settlePrice(null, 36), { ok: true, price: 36 })
})
test('tipos: "Tanto faz" = os três; desconhecido = nenhum', () => {
    assert.equal(kindsOf('qualquer').length, 3); assert.deepEqual(kindsOf('moto'), ['moto']); assert.deepEqual(kindsOf('van'), [])
})
test('valor digitado', () => {
    assert.equal(lerValor('35,5'), 35.5); assert.equal(lerValor('R$ 1.035,50'), 1035.5); assert.equal(lerValor('35.50'), 35.5); assert.equal(lerValor(''), null); assert.equal(lerValor('0'), null)
})
test('ir buscar: linha reta × 1,3 a 30 km/h', () => {
    const p = pickupOf({ lat: -8.76, lng: -63.9 }, { lat: -8.77, lng: -63.9 })
    assert.ok(Math.abs(p.km - haversine(-8.76, -63.9, -8.77, -63.9) * 1.3) < 1e-9); assert.ok(Math.abs(p.minutes - p.km * 2) < 1e-9)
})

test('aumento automático: limite sugerido fica acima do valor e nunca passa do triplo', () => {
    assert.equal(limiteSugerido(15.89), 25)
    assert.equal(limiteSugerido(48.47), 75)
    assert.equal(limiteSugerido(8), 15)
    for (const v of [1, 2.5, 8, 15.89, 40, 333.33]) { const l = limiteSugerido(v); assert.ok(l > v && l <= v * 3 + 0.005, String(v)) }
})
