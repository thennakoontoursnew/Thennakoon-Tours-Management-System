'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import {
  computeVehicleAvailabilityMap,
  formatShortDateLabel,
  normalizeDateYmd,
  type AvailabilityVehicleInput,
  type BlockingInterval,
  type VehicleAvailabilityStatus,
} from '@/lib/fleet/vehicle-availability'

interface UseVehicleAvailabilityParams<TVehicle extends AvailabilityVehicleInput> {
  vehicles: TVehicle[]
  initialBlockingIntervals?: BlockingInterval[]
  startDate: string | null | undefined
  endDate: string | null | undefined
  excludeBookingId?: string | null
  excludeQuotationId?: string | null
  allowedVehicleIds?: string[]
}

interface AvailabilityApiResponse {
  success?: boolean
  availabilityMap?: Record<string, VehicleAvailabilityStatus>
  blockingIntervals?: BlockingInterval[]
}

/**
 * Evaluates date-range vehicle availability synchronously from SSR intervals
 * and refreshes live from /api/vehicles/availability whenever dates change.
 */
export function useVehicleAvailability<TVehicle extends AvailabilityVehicleInput>({
  vehicles,
  initialBlockingIntervals = [],
  startDate,
  endDate,
  excludeBookingId = null,
  excludeQuotationId = null,
  allowedVehicleIds,
}: UseVehicleAvailabilityParams<TVehicle>) {
  const [liveIntervals, setLiveIntervals] = useState<BlockingInterval[] | null>(null)
  const [serverAvailabilityMap, setServerAvailabilityMap] = useState<Record<string, VehicleAvailabilityStatus> | null>(null)
  const [serverRangeKey, setServerRangeKey] = useState<string>('')
  const [isRefreshing, setIsRefreshing] = useState(false)
  const didMountRef = useRef(false)

  const startYmd = normalizeDateYmd(startDate)
  const endYmd = normalizeDateYmd(endDate)
  const rangeKey = `${startYmd}:${endYmd}:${excludeQuotationId || ''}:${excludeBookingId || ''}`

  useEffect(() => {
    if (!didMountRef.current) {
      didMountRef.current = true
      return
    }
    if (!startYmd || !endYmd || endYmd < startYmd) return

    const controller = new AbortController()
    const timeoutId = setTimeout(async () => {
      setIsRefreshing(true)
      try {
        const qs = new URLSearchParams({ start: startYmd, end: endYmd })
        if (excludeBookingId) qs.set('excludeBookingId', excludeBookingId)
        if (excludeQuotationId) qs.set('excludeQuotationId', excludeQuotationId)

        const res = await fetch(`/api/vehicles/availability?${qs.toString()}`, {
          method: 'GET',
          cache: 'no-store',
          signal: controller.signal,
        })
        if (!res.ok) return
        const data = (await res.json()) as AvailabilityApiResponse
        if (data.success && data.availabilityMap) {
          setServerAvailabilityMap(data.availabilityMap)
          setServerRangeKey(rangeKey)
          if (Array.isArray(data.blockingIntervals)) {
            setLiveIntervals(data.blockingIntervals)
          }
        }
      } catch (err: unknown) {
        if (err instanceof DOMException && err.name === 'AbortError') return
      } finally {
        if (!controller.signal.aborted) {
          setIsRefreshing(false)
        }
      }
    }, 150)

    return () => {
      clearTimeout(timeoutId)
      controller.abort()
    }
  }, [startYmd, endYmd, excludeBookingId, excludeQuotationId, rangeKey])

  const localAvailabilityMap = useMemo(() => {
    return computeVehicleAvailabilityMap({
      vehicles,
      blockingIntervals:
        serverRangeKey === rangeKey && liveIntervals ? liveIntervals : initialBlockingIntervals,
      startDate: startYmd,
      endDate: endYmd,
      excludeBookingId,
      excludeQuotationId,
      allowedVehicleIds,
    })
  }, [
    vehicles,
    liveIntervals,
    serverRangeKey,
    rangeKey,
    initialBlockingIntervals,
    startYmd,
    endYmd,
    excludeBookingId,
    excludeQuotationId,
    allowedVehicleIds,
  ])

  const availabilityMap =
    serverRangeKey === rangeKey && serverAvailabilityMap
      ? serverAvailabilityMap
      : localAvailabilityMap

  const { availableVehicles, unavailableVehicles } = useMemo(() => {
    const avail: TVehicle[] = []
    const unavail: TVehicle[] = []
    for (const v of vehicles) {
      const entry = availabilityMap[v.id]
      if (!entry || entry.isAvailable) avail.push(v)
      else unavail.push(v)
    }
    return { availableVehicles: avail, unavailableVehicles: unavail }
  }, [vehicles, availabilityMap])

  const dateRangeLabel = useMemo(() => {
    if (!startYmd || !endYmd) return 'Selected Dates'
    if (startYmd === endYmd) return formatShortDateLabel(startYmd)
    return `${formatShortDateLabel(startYmd)} – ${formatShortDateLabel(endYmd)}`
  }, [startYmd, endYmd])

  return {
    availabilityMap,
    availableVehicles,
    unavailableVehicles,
    availableCount: availableVehicles.length,
    unavailableCount: unavailableVehicles.length,
    isRefreshing,
    dateRangeLabel,
  }
}
