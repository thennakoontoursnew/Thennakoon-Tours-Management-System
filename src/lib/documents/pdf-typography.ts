/**
 * Shared corporate PDF typography tokens for Thennakoon Tours (Private) Limited.
 * Ensures every system PDF (Agreements, Quotations, Invoices, Receipts) shares one cohesive
 * Helvetica font family and visual size hierarchy aligned with HTML Previews and Print views.
 */

export const PDF_FONT_FAMILY = 'helvetica' as const

export const PDF_FONT_SIZES = {
  companyTitle: 15,
  companyMeta: 8.5,
  docTitle: 11.5,
  docRef: 9.5,
  sectionHeading: 10,
  body: 9.5,
  tableHeader: 9,
  tableBody: 9,
  smallLabel: 8.5,
  footer: 8,
} as const

export const PDF_LINE_HEIGHTS = {
  body: 4.6,
  compact: 4.2,
  tableRow: 3.8,
} as const
