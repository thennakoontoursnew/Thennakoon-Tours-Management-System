/**
 * Shared corporate PDF typography tokens for Thennakoon Tours (Private) Limited.
 * - Legal Agreements (`PDF_FONT_SIZES` / `PDF_LINE_HEIGHTS`) use a comfortable 11pt legal scale.
 * - A4 Commercial documents (`COMMERCIAL_PDF_FONT_SIZES` / `COMMERCIAL_PDF_LINE_HEIGHTS`) preserve
 *   compact single-page A4 density across Quotations, Commercial Invoices, Receipts, and vouchers.
 */

export const PDF_FONT_FAMILY = 'helvetica' as const

export const PDF_FONT_SIZES = {
  companyTitle: 16,
  companyMeta: 9.5,
  docTitle: 13,
  docRef: 10.5,
  sectionHeading: 11.5,
  body: 11,
  tableHeader: 10.5,
  tableBody: 10.5,
  smallLabel: 9.5,
  footer: 8.5,
} as const

export const PDF_LINE_HEIGHTS = {
  body: 5.2,
  compact: 4.6,
  tableRow: 4.3,
} as const

export const COMMERCIAL_PDF_FONT_SIZES = {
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

export const COMMERCIAL_PDF_LINE_HEIGHTS = {
  body: 4.6,
  compact: 4.2,
  tableRow: 3.8,
} as const
