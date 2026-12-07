// Testes das regras puras da negociação de corridas (src/modules/negotiation/domain.ts). Rodar: npm run test:negotiation
import test from 'node:test'
import assert from 'node:assert/strict'
import { validateAmount, parseMoney, totalMinutes, perHour, hourlyFloor, suggestedFare, belowMinimum, belowMinimumText, parseHourlyCheck, quickValues, midpoint, offerFromRow, secondsLeft, isExpired, clock, currentOffer, whoMustRespond, roundsLeft, negotiationError, platformFloor, belowPlatformFloor, platformFloorText, DEFAULT_MIN_PER_MINUTE, DEFAULT_MIN_PER_MINUTE_CAP, minPerMinuteProblem, capProblem, fareDriver, fareDriverText, rideValuation, valuationRank, fareParts, timeFare, DEFAULT_MIN_RIDE_FARE, setMinRideFare, rideGrade, timeRateFloor, effectiveTimeRate, hourlyToRate, rateToHourly, hourlyOptions } from '../src/modules/negotiation/domain.ts'

test('valor válido: positivo e até R$ 100.000', () => {
    assert.equal(validateAmount(12.5), null)
    for (const bad of [0, -1, NaN, null, undefined, 100001]) assert.ok(validateAmount(bad), String(bad))
})
test('valor digitado em reais', () => {
    assert.equal(parseMoney('12,50'), 12.5)
    assert.equal(parseMoney('R$ 1.250,50'), 1250.5)
    assert.equal(parseMoney('12.5'), 12.5)
    assert.equal(parseMoney('abc'), null)
})
test('tempo total = buscar + corrida; ganho por hora contínuo', () => {
    assert.equal(totalMinutes(20, 18), 38)
    assert.equal(totalMinutes(null, 18), 18)
    assert.equal(totalMinutes(10, null), null)
    assert.equal(perHour(27.72, 38), 43.77)        // o caso da corrida longa: ~R$ 44/h, não "R$ 28/h"
    assert.equal(perHour(12, 20), 36)
    assert.equal(perHour(0, 20), null)
    assert.equal(perHour(10, 0), null)
})
test('piso por tempo e tarifa sugerida: o MAIOR, nunca a soma', () => {
    assert.equal(hourlyFloor(38, 50), 31.67)
    assert.equal(hourlyFloor(38, null), null)
    assert.equal(suggestedFare(27.72, hourlyFloor(38, 50)), 31.67)   // piso maior que a tarifa por km
    assert.equal(suggestedFare(40, hourlyFloor(38, 50)), 40)         // tarifa por km já cobre
    assert.equal(suggestedFare(27.72, null), 27.72)                  // sem mínimo: comportamento atual
})
test('abaixo do mínimo e o texto do aviso', () => {
    assert.equal(belowMinimum(32, 50), true)
    assert.equal(belowMinimum(50, 50), false)
    assert.equal(belowMinimum(32, null), false)
    assert.equal(belowMinimum(null, 50), false)
    assert.equal(belowMinimumText(32, 50), 'Esta oferta representa aproximadamente R$ 32/h, abaixo do seu mínimo de R$ 50/h.')
})
test('resposta do banco → verificação do mínimo', () => {
    const c = parseHourlyCheck({ minutes: '30.0', per_hour: 40, min_hourly: 50, protection: 'block', below: true, blocked: true })
    assert.deepEqual(c, { minutes: 30, perHour: 40, minHourly: 50, protection: 'block', below: true, blocked: true, platformMin: null, belowPlatform: false })
    const p = parseHourlyCheck({ minutes: 30, per_hour: 28, platform_min: 15, below_platform: true, blocked: true })
    assert.equal(p.platformMin, 15); assert.equal(p.belowPlatform, true)
    assert.equal(parseHourlyCheck(null), null)
    assert.equal(parseHourlyCheck({ min_hourly: null }).minHourly, null)
    assert.equal(parseHourlyCheck({}).protection, 'warn')
})
test('valores rápidos: dinâmicos, sem repetir, em R$ 1', () => {
    assert.deepEqual(quickValues(16), [14, 16, 18, 20])
    assert.deepEqual(quickValues(100), [88, 100, 112, 125])
    const small = quickValues(2)
    assert.ok(small.length >= 3 && new Set(small).size === small.length && small.every((v) => v >= 1))
    assert.deepEqual(quickValues(0), [])
    assert.deepEqual(quickValues(null), [])
    assert.ok(quickValues(16, { max: 17 }).every((v) => v <= 17))
})
test('sugestão do iUser: o meio, só quando há distância', () => {
    assert.equal(midpoint(12, 16), 14)
    assert.equal(midpoint(16, 12), 14)
    assert.equal(midpoint(12, 13), null)
    assert.equal(midpoint(12, 12), null)
    assert.equal(midpoint(null, 12), null)
    assert.equal(midpoint(0, 12), null)
})
test('linha do histórico de propostas', () => {
    const row = { id: 'o', ride_request_id: 'r', application_id: 'a', author_role: 'driver', amount: '16.00', status: 'pending', expires_at: null, created_at: '2026-01-01T00:00:00Z' }
    assert.equal(offerFromRow(row).amount, 16)
    assert.equal(offerFromRow({ ...row, status: 'estranho' }), null)
    assert.equal(offerFromRow({ ...row, author_role: 'admin' }), null)
    assert.equal(offerFromRow({ ...row, amount: 0 }), null)
    assert.equal(offerFromRow(null), null)
})
test('expiração e relógio', () => {
    const now = Date.parse('2026-01-01T00:00:00Z')
    assert.equal(secondsLeft('2026-01-01T00:02:45Z', now), 165)
    assert.equal(isExpired('2025-12-31T23:59:00Z', now), true)
    assert.equal(isExpired(null, now), false)
    assert.equal(clock(165), '2:45')
    assert.equal(clock(5), '0:05')
})
test('proposta aberta mais recente e de quem é a vez', () => {
    const now = Date.parse('2026-01-01T00:10:00Z')
    const mk = (id, role, status, created, exp = null) => ({ id, rideId: 'r', applicationId: 'a', authorRole: role, amount: 10, status, expiresAt: exp, createdAt: created })
    const list = [mk('1', 'driver', 'superseded', '2026-01-01T00:01:00Z'), mk('2', 'passenger', 'pending', '2026-01-01T00:05:00Z', '2026-01-01T00:08:00Z'), mk('3', 'driver', 'pending', '2026-01-01T00:09:00Z', '2026-01-01T00:12:00Z')]
    assert.equal(currentOffer(list, now).id, '3')                                     // a de 00:05 já expirou; vale a mais nova aberta
    assert.equal(whoMustRespond(currentOffer(list, now)), 'passenger')
    assert.equal(whoMustRespond(mk('x', 'passenger', 'pending', '')), 'driver')
    assert.equal(currentOffer([mk('2', 'passenger', 'pending', '2026-01-01T00:05:00Z', '2026-01-01T00:08:00Z')], now), null)
    assert.equal(whoMustRespond(null), null)
    assert.equal(roundsLeft(list, 'driver'), 1)
    assert.equal(roundsLeft(list, 'passenger'), 2)
})
test('mensagens de erro em português', () => {
    assert.match(negotiationError({ hint: 'below_min_hourly' }), /ganho mínimo/)
    assert.match(negotiationError({ hint: 'offer_expired' }), /expirou/)
    assert.equal(negotiationError({ message: 'x' }), 'x')
    assert.ok(negotiationError(null))
})

test('valor mínimo da plataforma: minutos × mínimo por minuto, arredondado para cima', () => {
    assert.equal(platformFloor(38, 0.5, 0), 19)
    assert.equal(platformFloor(38.05, 0.5, 0), 19.03)
    assert.equal(platformFloor(12, 0.5, 0), 6)
    assert.equal(platformFloor(null, 0.5, 0), 0)
    assert.equal(platformFloor(30, 0), 0)
    assert.equal(platformFloor(30, null), 0)
    assert.equal(belowPlatformFloor(18.99, 19), true)
    assert.equal(belowPlatformFloor(19, 19), false)
    assert.equal(belowPlatformFloor(5, 0), false)
    assert.equal(platformFloorText(19, 0.5), 'O valor mínimo da plataforma para esta corrida é R$ 19,00 (R$ 30 por hora de trabalho).')
    assert.match(negotiationError({ hint: 'below_platform_min', message: 'O valor mínimo é R$ 19,00' }), /R\$ 19,00/)
})

test('valor mínimo de UMA corrida: R$ 8,00, vale o maior entre ele e os minutos × mínimo por minuto', () => {
    assert.equal(DEFAULT_MIN_RIDE_FARE, 8)
    assert.equal(platformFloor(5, 0.8), 8)                 // 5 min × 0,80 = 4,00 → sobe para R$ 8,00
    assert.equal(platformFloor(null, 0.8), 8)              // sem como medir o tempo, o mínimo da corrida continua valendo
    assert.equal(platformFloor(12, 0.8), 9.6)              // 12 min × 0,80 = 9,60: o tempo manda
    assert.equal(platformFloor(12, 0.8, 12), 12)           // piso configurado mais alto
    assert.equal(platformFloor(30, 0, 8), 0)               // entrega de loja (mínimo por minuto 0) fica de fora
    assert.equal(platformFloorText(8, 0.8), 'O valor mínimo de uma corrida é R$ 8,00.')
    assert.match(platformFloorText(30.4, 0.8), /R\$ 30,40 \(R\$ 48 por hora de trabalho/)
    setMinRideFare(10); assert.equal(platformFloor(5, 0.8), 10); setMinRideFare(DEFAULT_MIN_RIDE_FARE)
})

test('mínimo padrão R$ 40 por hora (0,6667 por minuto), teto R$ 1,00 por minuto; só o admin eleva o teto', () => {
    assert.equal(DEFAULT_MIN_PER_MINUTE, 0.6667)
    assert.equal(Math.round(DEFAULT_MIN_PER_MINUTE * 60), 40)
    assert.equal(DEFAULT_MIN_PER_MINUTE_CAP, 1)
    assert.equal(platformFloor(38, DEFAULT_MIN_PER_MINUTE, 0), 25.34)             // 38 min a R$ 40/h não saem por menos de R$ 25,34
    assert.equal(minPerMinuteProblem(0.8), null)
    assert.equal(minPerMinuteProblem(1), null)                                  // no teto: vale
    assert.equal(minPerMinuteProblem(0), null)                                  // 0 desliga
    assert.match(minPerMinuteProblem(1.01), /não pode passar de R\$ 1,00/)
    assert.equal(minPerMinuteProblem(1.5, 2), null)                             // com o teto elevado pelo admin
    assert.ok(minPerMinuteProblem(-1))
    assert.ok(minPerMinuteProblem(NaN))
    assert.equal(capProblem(1.5, 0.8), null)
    assert.match(capProblem(0.7, 0.8), /abaixo do mínimo/)
    assert.ok(capProblem(25, 0.8))
    assert.ok(capProblem(0, 0))
})

test('o que decidiu a Minha tarifa: km, ganho mínimo por hora ou mínimo da plataforma', () => {
    assert.equal(fareDriver(30, null, 0), 'km')
    assert.equal(fareDriver(30, 25, 20), 'km')
    assert.equal(fareDriver(7, 5, 9), 'platform')
    assert.equal(fareDriver(7, 12, 6.37), 'hourly')
    // a Minha tarifa nunca fica abaixo da Tarifa iUser da mesma corrida
    assert.equal(fareDriver(9, null, 0, 12), 'iuser')
    assert.equal(fareDriver(15, null, 0, 12), 'km')
    assert.match(fareDriverText('iuser', 9, null, 0.67), /Tarifa iUser/)
    assert.equal(fareDriver(7, 5, 6.37), 'km')            // o piso não subiu nada
    assert.equal(fareDriver(7, 12, 12), 'platform')      // empate com o da plataforma: é regra da plataforma
    assert.equal(fareDriver(7, 7, 7), 'km')                // nada subiu a tarifa
    assert.equal(fareDriverText('km', 7, null, 0.8), '')
    assert.match(fareDriverText('platform', 7, null, 0.8), /mínimo da plataforma \(R\$ 48 por hora de trabalho/)
    assert.match(fareDriverText('hourly', 7, 60, 0.8), /ganho mínimo de R\$ 60,00 por hora/)
})

test('corrida valorizada: quanto o valor passa da Tarifa iUser da mesma corrida', () => {
    assert.deepEqual(rideValuation(14.5, 10.25), { tier: 'great', pct: 41, extra: 4.25 })
    assert.equal(rideValuation(12, 10).tier, 'great')          // exatamente +20%
    assert.equal(rideValuation(11.9, 10).tier, 'good')         // +19%
    assert.equal(rideValuation(10.5, 10).tier, 'good')         // exatamente +5%
    assert.equal(rideValuation(10.4, 10).tier, 'none')         // +4%
    assert.deepEqual(rideValuation(8, 10), { tier: 'none', pct: 0, extra: 0 })   // abaixo: nunca negativo
    assert.equal(rideValuation(null, 10).tier, 'none')
    assert.equal(rideValuation(10, 0).tier, 'none')            // sem referência: não inventa
    assert.ok(valuationRank('great') > valuationRank('good') && valuationRank('good') > valuationRank('none'))
})

test('valor de cada trecho: ir buscar + a corrida = o total, sempre', () => {
    assert.deepEqual(fareParts(39.07, 19.52), { pickup: 19.52, trip: 19.55, total: 39.07 })
    assert.deepEqual(fareParts(30.23, 19.52), { pickup: 19.52, trip: 10.71, total: 30.23 })   // o mínimo entra na corrida: a soma bate
    assert.deepEqual(fareParts(19.55, null), { pickup: null, trip: 19.55, total: 19.55 })      // sem posição: só a corrida
    assert.deepEqual(fareParts(19.55, 0), { pickup: null, trip: 19.55, total: 19.55 })
    assert.deepEqual(fareParts(5, 8), { pickup: 5, trip: 0, total: 5 })                         // nunca negativo
    assert.deepEqual(fareParts(null, 3), { pickup: null, trip: null, total: null })
})

test('Minha tarifa por tempo: minutos de trabalho × valor por minuto do motorista + extras; sem valor definido ou sem minutos não há', () => {
    assert.equal(timeFare(37, 1), 37)                       // 37 min × R$ 1,00
    assert.equal(timeFare(37, 1.2, 3), 47.4)                // + R$ 3,00 de extras (animal, condomínio...)
    assert.equal(timeFare(38, 0.8), 30.4)                   // = o mínimo da plataforma por minuto
    assert.equal(timeFare(10.5, 0.9), 9.45)
    assert.equal(timeFare(37, 0), null); assert.equal(timeFare(37, null), null); assert.equal(timeFare(37, undefined), null)
    assert.equal(timeFare(null, 1), null); assert.equal(timeFare(0, 1), null); assert.equal(timeFare(-5, 1), null)
    assert.equal(timeFare(10, 1, -4), 10)                   // extra negativo nunca desconta
})

test('como a corrida paga: valorizada, paga muito bem, boa, normal, abaixo do seu mínimo', () => {
    const base = { minutes: 30, platformPrice: 24, fromPassenger: false, ownMinHourly: null, floorPerHour: 48 }
    assert.equal(rideGrade({ ...base, price: 24 }).grade, 'normal')                     // R$ 48/h = o piso
    assert.equal(rideGrade({ ...base, price: 29 }).grade, 'good')                       // R$ 58/h (1,2×)
    assert.equal(rideGrade({ ...base, price: 40 }).grade, 'great')                      // R$ 80/h (1,67×)
    assert.equal(rideGrade({ ...base, price: 24, ownMinHourly: 60 }).grade, 'low')      // abaixo do mínimo que ELE definiu
    assert.equal(rideGrade({ ...base, price: 24, ownMinHourly: null }).grade, 'normal') // o padrão do iUser não conta como "abaixo do seu"
    assert.equal(rideGrade({ ...base, price: 30, platformPrice: 24, fromPassenger: true }).grade, 'valued')   // +25% sobre a Tarifa iUser
    const above = rideGrade({ ...base, price: 25.5, platformPrice: 24, fromPassenger: true })              // +6%: "acima do normal"
    assert.equal(above.grade, 'good'); assert.equal(above.label, 'Paga acima do normal')
    assert.equal(rideGrade({ ...base, price: 30, fromPassenger: false }).grade, 'good')                    // sem oferta do passageiro nunca é "valorizada"
    assert.equal(rideGrade({ ...base, price: 20, minutes: null }).grade, 'normal')                         // sem minutos não dá para dizer quanto rende
    assert.equal(rideGrade({ ...base, price: 29 }).perHour, 58)
})

test('tarifa por tempo em R$ por hora: o mínimo é o ganho por hora do iUser (R$ 40); só muda para cima', () => {
    assert.equal(timeRateFloor(40), 0.6667)                  // R$ 40/h = R$ 0,6667 por minuto
    assert.equal(timeRateFloor(60), 1)
    assert.equal(timeRateFloor(48), 0.8)
    assert.equal(timeRateFloor(0), 0)
    assert.equal(hourlyToRate(40), 0.6667); assert.equal(hourlyToRate(60), 1); assert.equal(hourlyToRate(45), 0.75)
    assert.equal(rateToHourly(0.6667), 40); assert.equal(rateToHourly(1), 60); assert.equal(rateToHourly(0.75), 45)
    assert.equal(Math.round(20 * hourlyToRate(40) * 100) / 100, 13.33)   // 20 min a R$ 40/h = R$ 13,33
    assert.equal(effectiveTimeRate(null, 40), 0.6667)        // sem valor próprio: vale o piso (padrão do iUser)
    assert.equal(effectiveTimeRate(0, 40), 0.6667)
    assert.equal(effectiveTimeRate(0.5, 40), 0.6667)         // R$ 0,50 (= R$ 30/h) nunca vale: sobe ao piso
    assert.equal(effectiveTimeRate(1.2, 40), 1.2)            // o do motorista, maior, vale
    assert.equal(effectiveTimeRate(0.67, 60), 1)             // se o admin sobe o padrão, o valor antigo já não fica abaixo
    assert.equal(effectiveTimeRate(null, 0), null)
    assert.deepEqual(hourlyOptions(40).slice(0, 4), [40, 45, 50, 55])
    assert.equal(hourlyOptions(40)[0], 40)                   // a lista começa no mínimo: nada abaixo
    assert.ok(hourlyOptions(40).every((v) => v >= 40))
    assert.equal(hourlyOptions(65)[0], 65); assert.ok(hourlyOptions(65).every((v) => v >= 65))
})

import { otherValueRange, otherValueProblem, centsDigits, centsToValue, centsLabel, OTHER_VALUE_MAX_FACTOR } from '../src/modules/negotiation/domain.ts'
test('outro valor: só sobe, do menor valor das opções até o triplo dele', () => {
    const r = otherValueRange([25.96, 18.7, 25.96])
    assert.deepEqual(r, { min: 18.7, max: 56.1 }); assert.equal(OTHER_VALUE_MAX_FACTOR, 3)
    assert.equal(otherValueProblem(18.7, r), null); assert.equal(otherValueProblem(56.1, r), null)
    assert.match(otherValueProblem(18.69, r), /só pode aumentar/)
    assert.match(otherValueProblem(56.11, r), /triplo/)
    assert.ok(otherValueProblem(null, r))
    assert.equal(otherValueRange([]), null)
})
test('campo de dinheiro: dígitos entram pela direita', () => {
    assert.equal(centsDigits('R$ 0032,5a0'), '3250'); assert.equal(centsToValue('3250'), 32.5)
    assert.equal(centsLabel('3250'), '32,50'); assert.equal(centsLabel(''), '0,00'); assert.equal(centsLabel('123456'), '1.234,56')
    assert.equal(centsToValue(''), null)
})

import { packOffer, MAX_OFFER_VALUES } from '../src/modules/negotiation/domain.ts'
test('até 3 valores: o menor é o principal, os outros vão a mais, sem repetir e até o triplo', () => {
    assert.equal(MAX_OFFER_VALUES, 3)
    assert.deepEqual(packOffer([25.96, 18.7, 25.96]), { price: 18.7, alts: [25.96], problem: null })
    assert.deepEqual(packOffer([30, 20, 40]), { price: 20, alts: [30, 40], problem: null })
    assert.match(packOffer([20, 61]).problem, /triplo/)
    assert.match(packOffer([10, 11, 12, 13]).problem, /no máximo 3/)
    assert.equal(packOffer([]), null)
})

// Piso por quilômetro (R$ 2/km): nenhuma tarifa do motorista derruba a corrida abaixo disso
test('piso por km: R$ 2 por quilômetro da corrida', () => {
    setMinRideFare(0)
    // base R$ 7 com franquia de 70 km: 10 km sairiam por R$ 7, o piso leva a R$ 20
    assert.equal(platformFloor(null, DEFAULT_MIN_PER_MINUTE, 0, 10), 20)
    assert.equal(platformFloor(null, DEFAULT_MIN_PER_MINUTE, 0, 70), 140)
    assert.equal(platformFloor(null, DEFAULT_MIN_PER_MINUTE, 0, 0), 0)
    assert.equal(platformFloor(null, DEFAULT_MIN_PER_MINUTE, 0, null), 0)
    // o maior entre tempo, mínimo da corrida e km: 2 km = R$ 4, o mínimo de R$ 8 manda
    setMinRideFare(8)
    assert.equal(platformFloor(null, DEFAULT_MIN_PER_MINUTE, undefined, 2), 8)
    // 30 km a R$ 2 = R$ 60; 38 min a R$ 40/h = R$ 25,34: o km manda
    assert.equal(platformFloor(38, DEFAULT_MIN_PER_MINUTE, undefined, 30), 60)
    // entrega de loja (mínimo por minuto 0) continua fora do piso
    assert.equal(platformFloor(null, 0, undefined, 30), 0)
    setMinRideFare(DEFAULT_MIN_RIDE_FARE)
})
