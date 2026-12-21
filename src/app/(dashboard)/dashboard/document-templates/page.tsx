import { createClient } from '@/lib/supabase/server'
import { isPrimarySystemOwner } from '@/lib/auth/owner-guard'
import Link from 'next/link'
import TemplateForm from './template-form'
import {
  getAgreementTemplatesOverview,
  getDocumentTemplateByType,
} from './template-actions'
import { AgreementTemplatesOverview } from './agreement-templates-overview'
import { FileSpreadsheet, Receipt, FileText, CheckCircle2, ShieldAlert, Lock, FileCheck, CalendarPlus, FileSignature } from 'lucide-react'

interface PageProps {
  searchParams: Promise<{ type?: string }>
}

export default async function DocumentTemplatesPage({ searchParams }: PageProps) {
  const { type = 'owner_agreement' } = await searchParams
  const supabase = await createClient()

  // 1. Authenticated User & Profile Role Verification
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) {
    return (
      <div className="p-8 text-center space-y-3 max-w-md mx-auto my-12 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800">
        <Lock size={36} className="mx-auto text-rose-500" />
        <h2 className="text-base font-black text-slate-900 dark:text-white">Authentication Required</h2>
        <p className="text-xs text-slate-500">Please sign in to access document template administration.</p>
      </div>
    )
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('id, full_name, role, designation, signature_url, nic, address, is_active')
    .eq('id', user.id)
    .single()

  const isAuthorized = isPrimarySystemOwner(profile, user)

  if (!isAuthorized) {
    return (
      <div className="p-8 text-center space-y-3 max-w-md mx-auto my-12 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm">
        <Lock size={36} className="mx-auto text-rose-500" />
        <h2 className="text-base font-black text-slate-900 dark:text-white">Access Denied</h2>
        <p className="text-xs text-slate-500">Only Senitha Anujaya (Owner) is authorized to access or edit Document Settings &amp; Templates.</p>
        <div className="pt-2">
          <Link href="/dashboard" className="px-4 py-2 bg-slate-900 text-white rounded-xl text-xs font-bold hover:bg-slate-800">
            Return to Dashboard
          </Link>
        </div>
      </div>
    )
  }

  const normalizedType = type === 'rental_agreement' ? 'user_agreement' : type

  // 2. Fetch Active Template, 4 Agreement/Extension Overview Templates & Current User/Seal Preview Branding
  const [res, overviewTemplates, csRes] = await Promise.all([
    getDocumentTemplateByType(normalizedType),
    getAgreementTemplatesOverview(),
    supabase
      .from('company_settings')
      .select('company_seal_url, letterhead_url, company_name, signature_url, address')
      .limit(1)
      .maybeSingle(),
  ])
  const activeTemplate = res.template
  const companySettings = csRes.data || null
  const previewBranding = {
    officerName: profile?.full_name || 'Authorized Officer',
    officerDesignation: profile?.designation || profile?.role?.replace(/_/g, ' ') || 'Management',
    officerNic: profile?.nic || null,
    officerAddress: profile?.address || companySettings?.address || null,
    officerSignatureUrl: profile?.signature_url || null,
    companySealUrl: companySettings?.company_seal_url || null,
    letterheadUrl: companySettings?.letterhead_url || '/documents/thennakoon-tours-letterhead.png',
    companyName: companySettings?.company_name || 'Thennakoon Tours (Pvt) Ltd',
  }

  const tabs = [
    { type: 'quotation', label: 'Quotation Template', icon: FileSpreadsheet },
    { type: 'hiring_quotation', label: 'Hiring Quotation Template', icon: FileSpreadsheet },
    { type: 'invoice', label: 'Invoice Template', icon: Receipt },
    { type: 'receipt', label: 'Receipt Template', icon: CheckCircle2 },
    { type: 'user_agreement', label: 'User Agreement', icon: FileCheck },
    { type: 'owner_agreement', label: 'Owner Agreement', icon: FileText },
    { type: 'user_extension_letter', label: 'User Extension Letter', icon: CalendarPlus },
    { type: 'owner_extension_letter', label: 'Owner Extension Letter', icon: FileSignature },
  ]

  return (
    <div className="space-y-6 max-w-5xl mx-auto pb-16">
      <div>
        <h1 className="text-2xl font-black text-slate-900 dark:text-white">Document & Agreement Templates</h1>
        <p className="text-xs text-slate-500">
          Configure master legal agreement templates with auto-fill merge tags, as well as global billing defaults, messages, and bank details.
        </p>
      </div>

      {/* 1-Click Preview & Sample PDF Cards for Agreement & Extension Templates */}
      <AgreementTemplatesOverview
        templates={overviewTemplates}
        activeType={normalizedType || 'owner_agreement'}
        branding={previewBranding}
        companySettings={companySettings}
      />

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
        {tabs.map((tab) => {
          const Icon = tab.icon
          const isActive = (normalizedType || 'owner_agreement') === tab.type
          return (
            <Link
              key={tab.type}
              href={`/dashboard/document-templates?type=${tab.type}`}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 ${
                isActive
                  ? 'bg-amber-400 text-slate-950 shadow-sm'
                  : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-850 border border-slate-200 dark:border-slate-800'
              }`}
            >
              <Icon size={15} />
              <span>{tab.label}</span>
            </Link>
          )
        })}
      </div>

      {/* Notice */}
      <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-700 dark:text-amber-300 flex items-center gap-2">
        <ShieldAlert size={18} className="shrink-0" />
        <span>
          <strong>Template Safety & Snapshot Locking:</strong> Saved template settings auto-fill new agreements and documents.
          Once generated, each agreement permanently locks an immutable snapshot (<code>rendered_content_snapshot</code>).
          Future edits to master templates here will <strong>never</strong> alter previously issued or signed agreements.
        </span>
      </div>

      {/* Template Editor */}
      {activeTemplate ? (
        <TemplateForm
          key={activeTemplate.document_type}
          template={activeTemplate}
          previewBranding={previewBranding}
          companySettings={companySettings}
        />
      ) : (
        <div className="p-8 text-center text-xs text-rose-500">Failed to load template.</div>
      )}
    </div>
  )
}
