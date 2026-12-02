export type ChecklistStatus = 'ok' | 'issue' | 'na'

export interface InspectionChecklistItemDef {
  key: string
  label: string
}

export const INSPECTION_CHECKLIST_ITEMS: InspectionChecklistItemDef[] = [
  { key: 'exterior_body', label: 'Exterior Body & Paint' },
  { key: 'interior_upholstery', label: 'Interior, Seats & A/C' },
  { key: 'tyres_spare', label: 'Tyres, Rims & Spare Wheel' },
  { key: 'lights_glass', label: 'Lights, Signals & Windscreen' },
  { key: 'mechanical_fluids', label: 'Engine, Brakes & Fluids' },
  { key: 'documents_toolkit', label: 'Rev. License, Insurance & Toolkit' },
]

export function createDefaultChecklist(): Record<string, ChecklistStatus> {
  return INSPECTION_CHECKLIST_ITEMS.reduce<Record<string, ChecklistStatus>>((acc, item) => {
    acc[item.key] = 'ok'
    return acc
  }, {})
}

export interface InspectionPhotoItem {
  url: string
  name?: string
}
