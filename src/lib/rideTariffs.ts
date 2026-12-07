// src/lib/rideTariffs.ts
//
// "Tarifa iUser" e "Minha tarifa" de uma corrida pro motorista — mesma conta
// que o card em /aceitar-corridas faz, aqui isolada pra o toast de "Nova
// corrida disponível!" (que só recebe a linha crua do Realtime) mostrar os
// mesmos valores sem carregar a página inteira.
import {
    computeSuggestedPrice,
    computeConditionExtras,
    computeRideExtras,
    getCustomPricing,
    PLATFORM_DEFAULT_PRICING_BY_VEHICLE,
    type DriverPricing,
    type DriverPricingRow,
    type RideConditionFlags,
    type RideRequestType,
} from '@/lib/driverPricing'
import { kindForRideType, type VehicleType } from '@/lib/rideVehicle'

export interface RideTariffSource {
    ride_type?: RideRequestType | null
    vehicle_type?: VehicleType | null
    distance_km?: number | null
    origin_needs_access?: boolean | null
    destination_needs_access?: boolean | null
    has_shopping?: boolean | null
    has_special_needs?: boolean | null
    special_needs_wheelchair?: boolean | null
    special_needs_visual_impairment?: boolean | null
    has_guide_dog?: boolean | null
    pet_has_carrier?: boolean | null
    delivery_location?: 'portaria' | 'area_interna' | 'apartamento' | null
    wants_air_conditioning?: boolean | null
}

// preferredPrice: o valor do plano que o motorista escolheu (pricing_mode) —
// "Minha tarifa" só se ele estiver nela, senão a Tarifa iUser, mesmo que ele
// ainda tenha valores próprios salvos de antes.
export function computeRideTariffs(ride: RideTariffSource, pricing: DriverPricingRow): { platformPrice: number; customPrice: number | null; preferredPrice: number; customShape: DriverPricing | null; useCustom: boolean; timeRate: number | null; timeExtras: number } {
    const rideKind = kindForRideType(ride.vehicle_type || 'carro')
    const rideType: RideRequestType = ride.ride_type || 'pessoa'
    const flags: RideConditionFlags = {
        origin_needs_access: !!ride.origin_needs_access,
        destination_needs_access: !!ride.destination_needs_access,
        is_grocery_shopping: !!ride.has_shopping,
        has_special_needs: !!ride.has_special_needs,
        special_needs_wheelchair: !!ride.special_needs_wheelchair,
        special_needs_visual_impairment: !!ride.special_needs_visual_impairment,
        has_guide_dog: !!ride.has_guide_dog,
        pet_has_carrier: ride.pet_has_carrier ?? null,
        delivery_location: ride.delivery_location ?? null,
        wants_air_conditioning: !!ride.wants_air_conditioning,
    }
    const priceWith = (shape: DriverPricing) => ride.distance_km != null
        ? computeSuggestedPrice(ride.distance_km, shape, rideType, flags)
        : shape.baseFee + shape.extraFees[rideType] + computeConditionExtras(flags, shape.conditionExtraFees)

    const customShape = getCustomPricing(pricing, rideKind)
    const platformPrice = priceWith(PLATFORM_DEFAULT_PRICING_BY_VEHICLE[rideKind])
    // A tarifa própria nunca fica abaixo da Tarifa iUser da mesma corrida
    const customPrice = customShape ? Math.max(priceWith(customShape), platformPrice) : null
    return {
        platformPrice,
        customPrice,
        preferredPrice: pricing.pricing_mode === 'custom' && customPrice != null ? customPrice : platformPrice,
        customShape,
        useCustom: pricing.pricing_mode === 'custom' && customPrice != null,
        timeRate: customShape?.pricePerMinute ?? null,
        timeExtras: computeRideExtras(rideType, flags, customShape ?? PLATFORM_DEFAULT_PRICING_BY_VEHICLE[rideKind]),   // sem tarifa própria, os extras do tempo são os da plataforma (o "Por tempo" usa o padrão do iUser)
    }
}
