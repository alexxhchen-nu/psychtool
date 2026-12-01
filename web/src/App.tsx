import { useCallback, useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Button, Glass, Input, Progress, Select } from 'glisse'
import { apiRequest, createCase, getEvidence, getWorkspace, jsonRequest, sectionWriteRequest, workspaceUrl } from './api'
import { ApiError } from './api'
import type { Claim, ClaimSuggestion, DraftSentence, EvidenceInvalidation, EvidenceItem, Material, ReportTemplate, SectionState, SectionStatus, TemplateSection, UploadResult, Workspace } from './types'
import { validateCaseId } from './case-form'
import { citedEvidenceLine } from './claims'
import { applyInvalidationToSections } from './correction'
import MaterialUploadPanel from './components/MaterialUploadPanel'
import PasteMaterialPanel from './components/PasteMaterialPanel'
import DimensionsPanel from './components/DimensionsPanel'
import EgressReviewPanel from './components/EgressReviewPanel'
import EvidencePanel from './components/EvidencePanel'
import ClaimRow from './components/ClaimRow'
import SentenceDraft from './components/SentenceDraft'
import ReportColumns from './components/ReportColumns'
import SourceCard from './components/SourceCard'
import { sourceCardFromClaim, sourceCardFromEvidence } from './source-card'
import type { SourceCardModel } from './source-card'
import {
  CLINICIAN_AUTHORED_EMPTY,
  CLINICIAN_AUTHORED_NOTICE,
  applyGeneratedText,
  applySentences,
  applyUnverifiedGeneratedText,
  canApproveSection,
  CITECHECK_FAILURE_MESSAGE,
  draftFromSectionState,
  editDraftText,
  markSentenceJudgment,
  saveBarPrimaryAction,
  saveStateLabel,
  sectionUsesGeneration,
  setDraftStatus,
  textFromSentences,
  toggleDraftClaim,
} from './section-editor'
import type { EditorDraft } from './section-editor'
import {
  EMPTY_WORKSPACE_HINT,
  HEALTH_CHECKING,
  HEALTH_NOT_RUNNING,
  HEALTH_OFFLINE,
  HEALTH_READY,
  OFFLINE_MESSAGE,
  initialLoadErrorMessage,
  saveFailureMessage,
} from './copy'
import './App.css'

export const PRIVACY_BANNER = 'Please note: This prototype is not HIPAA compliant yet. Do not enter real patient information. Use only synthetic or separately approved practice materials.'

const STATUS_LABELS: Record<SectionStatus, string> = { empty: 'Empty', draft: 'Draft', needs_review: 'Needs review', approved: 'Approved' }
const STATUS_ORDER: SectionStatus[] = ['empty', 'draft', 'needs_review', 'approved']

// PT-10: every status tag pairs colour with a glyph (✓ / ? / !) so the
// state is never carried by colour alone.
const STATUS_GLYPHS: Record<SectionStatus, string> = { empty: '', draft: '!', needs_review: '?', approved: '✓' }

function App() {
  const [templates, setTemplates] = useState<ReportTemplate[]>([])
  const [workspaces, setWorkspaces] = useState<Workspace[]>([])
  const [templateId, setTemplateId] = useState('')
  const [workspaceId, setWorkspaceId] = useState('')
  const [health, setHealth] = useState(HEALTH_CHECKING)
  const [error, setError] = useState('')
  const [createCaseError, setCreateCaseError] = useState('')
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [online, setOnline] = useState(() => typeof navigator === 'undefined' || navigator.onLine)
  useEffect(() => {
    const goOnline = () => setOnline(true)
    const goOffline = () => setOnline(false)
    window.addEventListener('online', goOnline)
    window.addEventListener('offline', goOffline)
    setOnline(navigator.onLine)
    return () => {
      window.removeEventListener('online', goOnline)
      window.removeEventListener('offline', goOffline)
    }
  }, [])
  useEffect(() => {
    let active = true
    Promise.all([
      apiRequest<{ version: string }>('/api/health'),
      apiRequest<ReportTemplate[]>('/api/templates'),
      apiRequest<Workspace[]>('/api/workspaces'),
    ]).then(([, templateData, workspaceData]) => {
      if (!active) return
      setHealth(HEALTH_READY)
      setTemplates(templateData)
      setWorkspaces(workspaceData)
      setTemplateId(templateData[0]?.template_id ?? '')
      setWorkspaceId(workspaceData[0]?.case_id ?? '')
    }).catch(() => {
      if (!active) return
      const reachable = typeof navigator === 'undefined' || navigator.onLine
      setHealth(reachable ? HEALTH_NOT_RUNNING : HEALTH_OFFLINE)
      setError(initialLoadErrorMessage(reachable))
    }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])
  const template = templates.find((item) => item.template_id === templateId)
  const caseCreated = useCallback((created: Workspace) => {
    setCreateCaseError('')
    setWorkspaces((items) => [...items.filter((item) => item.case_id !== created.case_id), created]
      .sort((a, b) => a.case_id.localeCompare(b.case_id)))
    setWorkspaceId(created.case_id)
  }, [])
  return <div className="app-shell" data-theme="light">
    <div className="glisse-ambient" data-glisse-backdrop="" aria-hidden="true" />
    <header className="topbar">
      <div className="brand-lockup"><span className="brand-mark">P</span><div><h1>psychtool</h1><p className="brand-description">Source-traceable writing</p></div></div>
      <div className="topbar-controls">
        <label className="inline-picker"><span>Case</span>
          <Select
            size="md"
            value={workspaceId}
            disabled={busy || loading}
            items={workspaces.length ? workspaces.map((item) => ({ value: item.case_id, label: item.case_id })) : [{ value: '', label: 'No workspaces' }]}
            onValueChange={setWorkspaceId}
          />
        </label>
        <div className="system-status" role="status">{online ? health : HEALTH_OFFLINE}</div>
      </div>
    </header>
    <div className="privacy-banner" role="note">{PRIVACY_BANNER}</div>
    <main className="workspace">
      {!online && <div className="error-banner" role="alert">{OFFLINE_MESSAGE}</div>}
      {online && error && <div className="error-banner" role="alert">{error}</div>}
      {createCaseError && <div className="error-banner" role="alert">{createCaseError}</div>}
      {loading && <p className="workspace-loading" role="status">Loading workspace…</p>}
      {workspaceId && template && <Workbench key={`${workspaceId}/${template.template_id}/${template.version}`} workspaceId={workspaceId} template={template} templates={templates} onTemplateId={setTemplateId} onBusyChange={setBusy} onCaseCreated={caseCreated} onCaseError={setCreateCaseError} />}
      {!loading && !error && !workspaceId && <section className="empty-workspace"><h3 className="paper-title">Create a case to begin.</h3><p>{EMPTY_WORKSPACE_HINT}</p><CreateCasePanel onCreated={caseCreated} onError={setCreateCaseError} /><TemplatePicker templateId={templateId} templates={templates} disabled={busy || loading} onChange={setTemplateId} /></section>}
    </main>
  </div>
}

function CreateCasePanel({ onCreated, onError }: { onCreated: (workspace: Workspace) => void; onError: (message: string) => void }) {
  const [caseId, setCaseId] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const invalid = validateCaseId(caseId)
    if (invalid) { onError(invalid); return }
    setBusy(true); onError('')
    try {
      const created = await createCase(caseId)
      setCaseId('')
      onCreated(created)
    } catch {
      onError('Could not create the case. The ID may already exist or be invalid.')
    } finally {
      setBusy(false)
    }
  }
  return <form className="create-case-inline" aria-label="Create a case" onSubmit={submit} noValidate>
    <label className="inline-picker" htmlFor="new-case-id"><span>New case ID</span>
      <Input id="new-case-id" size="md" className="topbar-input" value={caseId} maxLength={64} autoCapitalize="off" autoComplete="off" spellCheck={false} disabled={busy} onValueChange={setCaseId} placeholder="e.g. demo-case-1" />
    </label>
    <Button size="md" variant="glass" className="secondary-button topbar-button" type="submit" disabled={busy || !caseId}>Create case</Button>
  </form>
}

interface WorkbenchProps { workspaceId: string; template: ReportTemplate; onBusyChange: (busy: boolean) => void }

interface WorkbenchShellProps extends WorkbenchProps {
  templates: ReportTemplate[]
  onTemplateId: (templateId: string) => void
  onCaseCreated: (workspace: Workspace) => void
  onCaseError: (message: string) => void
}

function Workbench({ workspaceId, template, templates, onTemplateId, onBusyChange, onCaseCreated, onCaseError }: WorkbenchShellProps) {
  const [sections, setSections] = useState<SectionState[]>([])
  const [claims, setClaims] = useState<Claim[]>([])
  const [materials, setMaterials] = useState<Material[]>([])
  const [names, setNames] = useState<string[]>([])
  const [namesText, setNamesText] = useState('')
  const [selectedId, setSelectedId] = useState(template.sections[0]?.id ?? '')
  const [materialId, setMaterialId] = useState('')
  const [providerRole, setProviderRole] = useState<ClaimSuggestion['provider_role']>('self_report')
  const [suggestions, setSuggestions] = useState<ClaimSuggestion[]>([])
  const [suggestionsLoaded, setSuggestionsLoaded] = useState(false)
  const [showUpload, setShowUpload] = useState(false)
  const [showPaste, setShowPaste] = useState(false)
  const [showIntake, setShowIntake] = useState(false)
  const [showNames, setShowNames] = useState(false)
  const [showEvidence, setShowEvidence] = useState(false)
  const [showDimensions, setShowDimensions] = useState(false)
  const [railMode, setRailMode] = useState<'source' | 'case'>('source')
  const [error, setError] = useState('')
  const [ready, setReady] = useState(false)
  const [busy, setBusy] = useState(false)
  const [sourceRevision, setSourceRevision] = useState(0)
  const [syntheticConfirmed, setSyntheticConfirmed] = useState(false)
  // PT-09 (R6 / ADR 0018): the exact server toast after a correction. The
  // toast is rendered verbatim; the client never invents counts.
  const [correctionToast, setCorrectionToast] = useState('')
  // PT-10: one selected source for the right column. Selecting a section
  // clears it; the card never replaces the editor with a modal.
  const [sourceCard, setSourceCard] = useState<SourceCardModel | null>(null)
  const alive = useRef(false)
  const mutation = useRef(false)
  const base = workspaceUrl(workspaceId)
  const changeBusy = useCallback((value: boolean) => { mutation.current = value; setBusy(value); onBusyChange(value) }, [onBusyChange])

  // R6: a correction in the Evidence or Dimensions panel cascades on the
  // server in one transaction. Here we only (1) show the server's toast,
  // (2) flip the status pill of an open APPROVED section the server returned
  // to needs_review, and (3) bump sourceRevision so the egress panel notices
  // an invalidated request. The section editor's textarea value is local
  // state and is NEVER rewritten from here.
  const correctionApplied = useCallback((toast: string, invalidation: EvidenceInvalidation) => {
    if (!alive.current) return
    setCorrectionToast(toast)
    setSections((items) => applyInvalidationToSections(items, invalidation))
    if (invalidation.egress.length > 0) setSourceRevision((value) => value + 1)
  }, [])

  useEffect(() => {
    alive.current = true
    let active = true
    Promise.all([
      apiRequest<SectionState[]>(`${base}/sections?template_id=${encodeURIComponent(template.template_id)}`),
      apiRequest<Claim[]>(`${base}/claims`), apiRequest<Material[]>(`${base}/materials`), apiRequest<{ names: string[] }>(`${base}/names`),
      getWorkspace(workspaceId),
    ]).then(([states, claimData, materialData, nameData, detail]) => {
      if (!active) return
      setSections(states); setClaims(claimData); setMaterials(materialData)
      setMaterialId(materialData[0]?.id ?? '')
      setNames(nameData.names); setNamesText(nameData.names.join('\n')); setReady(true)
      setSyntheticConfirmed(detail.synthetic_confirmed)
    }).catch(() => { if (active) setError('Could not load the case. Reload to try again.') })
    return () => { active = false; alive.current = false }
  }, [base, template.template_id, workspaceId])

  async function refreshSources() {
    const [claimData, materialData] = await Promise.all([apiRequest<Claim[]>(`${base}/claims`), apiRequest<Material[]>(`${base}/materials`)])
    if (!alive.current) return
    setClaims(claimData); setMaterials(materialData)
  }
  async function uploaded(result: UploadResult) {
    if (!alive.current) return
    setSourceRevision((value) => value + 1)
    setSuggestions([]); setSuggestionsLoaded(false)
    // Keep the successful upload selectable even if a subsequent list refresh fails.
    setMaterials((items) => [...items.filter((item) => item.id !== result.material.id), result.material])
    setMaterialId(result.material.id)
    await refreshSources()
  }
  function reviewMaterial(id: string) {
    setMaterialId(id); setSuggestions([]); setSuggestionsLoaded(false); setShowIntake(true); setShowUpload(false); setShowPaste(false); setRailMode('case')
  }
  function showSource(card: SourceCardModel) {
    setSourceCard(card); setRailMode('source')
  }
  async function runMutation(action: () => Promise<void>, failure: string) {
    if (mutation.current) return
    changeBusy(true); setError('')
    try { await action() } catch { if (alive.current) setError(failure) }
    finally { if (alive.current) changeBusy(false) }
  }
  function saveNames() {
    void runMutation(async () => {
      const result = await jsonRequest<{ names: string[] }>(`${base}/names`, 'PUT', { names: namesText.split('\n').map((name) => name.trim()).filter(Boolean) })
      if (!alive.current) return
      setNames(result.names); setNamesText(result.names.join('\n')); setSourceRevision((value) => value + 1)
    }, 'Could not save identifying names. Review the entries and try again.')
  }
  function loadSuggestions() {
    if (!materialId) return
    void runMutation(async () => {
      const items = await apiRequest<ClaimSuggestion[]>(`${base}/materials/${encodeURIComponent(materialId)}/suggestions?provider_role=${encodeURIComponent(providerRole)}`)
      if (alive.current) { setSuggestions(items); setSuggestionsLoaded(true) }
    }, 'Could not read intake passages. Check the selected material and source role.')
  }
  function acceptSuggestion(suggestion: ClaimSuggestion) {
    void runMutation(async () => {
      await jsonRequest(`${base}/claims`, 'POST', suggestion)
      if (!alive.current) return
      setSuggestions((items) => items.filter((item) => item.id !== suggestion.id))
      setSourceRevision((value) => value + 1)
      await refreshSources()
    }, 'Could not complete claim acceptance or refresh the list. Reload to check the saved state before trying again.')
  }
  function updateSuggestion(index: number, patch: Partial<ClaimSuggestion>) {
    setSuggestions((items) => items.map((item, position) => position === index ? { ...item, ...patch } : item))
  }
  const selected = template.sections.find((section) => section.id === selectedId)
  const selectedState = sections.find((section) => section.section_id === selectedId)
  const approved = sections.filter((section) => section.status === 'approved').length
  return <>
    {error && <div className="error-banner" role="alert">{error}</div>}
    {correctionToast && <div className="correction-toast" role="status" data-testid="correction-toast">{correctionToast}</div>}
    {!ready && !error && <p className="workspace-loading" role="status">Loading case…</p>}
    {ready && selected && selectedState && <ReportColumns
      rail={<aside className="section-rail" aria-label="Report sections"><div className="rail-heading"><span>Report sections</span><strong>{template.sections.length} sections</strong></div>
        <ol>{template.sections.map((section, index) => {
          const status = sections.find((state) => state.section_id === section.id)?.status ?? 'empty'
          return <li key={section.id}><button className={section.id === selectedId ? 'section-link active' : 'section-link'} disabled={busy} aria-current={section.id === selectedId ? 'step' : undefined} aria-label={`${section.title}, ${STATUS_LABELS[status]}`} onClick={() => { setSelectedId(section.id); setSourceCard(null); setRailMode('source') }}>
            <span className="section-number">{String(index + 1).padStart(2, '0')}</span><span className="section-name">{section.title}</span><span className={`status-tag ${status}`} aria-hidden="true">{STATUS_GLYPHS[status]}</span>
          </button></li>
        })}</ol>
      </aside>}
      editor={<SectionEditor workspaceId={workspaceId} template={template} section={selected} initial={selectedState} claims={claims} sourceRevision={sourceRevision} busy={busy} onBusyChange={changeBusy} onOpenSourceClaim={(claim) => showSource(sourceCardFromClaim(claim, materials))} onOpenEvidence={(item) => showSource(sourceCardFromEvidence(item))} onSaved={(state) => setSections((items) => items.map((item) => item.section_id === state.section_id ? state : item))} />}
      source={<>
        <section className="case-strip" aria-label="Case tools">
          <div className="rail-switch" role="group" aria-label="Review column">
            <button type="button" className="rail-tab" aria-pressed={railMode === 'source'} onClick={() => setRailMode('source')}>Source</button>
            <button type="button" className="rail-tab" aria-pressed={railMode === 'case'} onClick={() => setRailMode('case')}>Case</button>
          </div>
          <div className="case-tools" hidden={railMode !== 'case'}>
            <div className="case-meta"><span className="case-id">{workspaceId}</span><span>{materials.length} materials</span><span>{claims.length} claims</span><span>{approved}/{template.sections.length} sections approved</span></div>
            {railMode === 'case' && sourceCard && <SourceCard card={sourceCard} onClose={() => setSourceCard(null)} />}
            <CreateCasePanel onCreated={onCaseCreated} onError={onCaseError} />
            <TemplatePicker templateId={template.template_id} templates={templates} disabled={busy} onChange={onTemplateId} />
            <div className="case-actions">
              <div className="case-actions-group" role="group" aria-label="Materials">
                <button type="button" className={showUpload ? 'ghost-button is-on' : 'ghost-button'} disabled={busy || !ready} aria-expanded={showUpload} onClick={() => { setShowUpload(!showUpload); setShowPaste(false); setRailMode('case') }}>Upload material</button>
                <button type="button" className={showPaste ? 'ghost-button is-on' : 'ghost-button'} disabled={busy || !ready} aria-expanded={showPaste} onClick={() => { setShowPaste(!showPaste); setShowUpload(false); setRailMode('case') }}>Paste synthetic text</button>
              </div>
              <span className="case-actions-sep" aria-hidden="true" />
              <div className="case-actions-group" role="group" aria-label="Case review">
                <button type="button" className={showIntake ? 'ghost-button is-on' : 'ghost-button'} disabled={busy || !ready} aria-expanded={showIntake} onClick={() => { setShowIntake(!showIntake); setRailMode('case') }}>Review intake claims</button>
                <button type="button" className={showEvidence ? 'ghost-button is-on' : 'ghost-button'} disabled={busy || !ready} aria-expanded={showEvidence} onClick={() => { setShowEvidence(!showEvidence); setRailMode('case') }}>Evidence</button>
                <button type="button" className={showDimensions ? 'ghost-button is-on' : 'ghost-button'} disabled={busy || !ready} aria-expanded={showDimensions} onClick={() => { setShowDimensions(!showDimensions); setRailMode('case') }}>Dimensions</button>
                <button type="button" className={showNames ? 'ghost-button is-on' : 'ghost-button'} disabled={busy || !ready} aria-expanded={showNames} onClick={() => { setShowNames(!showNames); setRailMode('case') }}>Identifying info</button>
              </div>
            </div>
            {ready && <div hidden={!showUpload}><fieldset className="upload-lock" disabled={busy}><MaterialUploadPanel workspaceId={workspaceId} confirmed={syntheticConfirmed} onConfirmed={() => setSyntheticConfirmed(true)} onUploaded={uploaded} onReview={reviewMaterial} onBusyChange={changeBusy} /></fieldset></div>}
            {ready && showPaste && <fieldset className="upload-lock" disabled={busy}><PasteMaterialPanel workspaceId={workspaceId} onPasted={uploaded} onReview={reviewMaterial} onBusyChange={changeBusy} /></fieldset>}
            {showIntake && <Glass variant="regular" className="names-panel intake-panel" role="region" aria-label="Intake claim review">
              <div className="names-panel-copy"><h3>Review each source passage.</h3><p>Assign topic, category and attribution before accepting. These are passage candidates, not diagnostic conclusions.</p></div>
              <div>
                <label className="field-label">Material
                  <Select
                    size="md"
                    className="select-input"
                    disabled={busy}
                    value={materialId}
                    items={materials.length ? materials.map((item) => ({ value: item.id, label: `${item.title} · v${item.version}` })) : [{ value: '', label: 'Upload a material first' }]}
                    onValueChange={(value) => { setMaterialId(value); setSuggestions([]); setSuggestionsLoaded(false) }}
                  />
                </label>
                <label className="field-label">Source role
                  <Select
                    size="md"
                    className="select-input"
                    disabled={busy}
                    value={providerRole}
                    items={[
                      { value: 'self_report', label: 'Self report' },
                      { value: 'other_report', label: 'Other report' },
                      { value: 'clinician_interpretation', label: 'Clinician interpretation' },
                    ]}
                    onValueChange={(value) => { setProviderRole(value as ClaimSuggestion['provider_role']); setSuggestions([]); setSuggestionsLoaded(false) }}
                  />
                </label>
                <Button size="md" variant="filled" className="primary-button" type="button" disabled={busy || !materialId} loading={busy} aria-busy={busy} onClick={loadSuggestions}>Create candidates</Button>
              </div>
              <div className="intake-suggestions">
                {suggestionsLoaded && !suggestions.length && <p role="status">No remaining candidates. Accepted claims are available in the section editor.</p>}
                {suggestions.map((item, index) => <div className="intake-card" key={item.id}>
                  <p className="field-label">{item.source_document_id} v{item.source_version} / {item.source_passage_id}</p><p>{item.source_text}</p>
                  <p className="field-label" data-testid="cited-evidence-ids">{citedEvidenceLine(item.evidence_ids)}</p>
                  <label className="field-label">Claim text<textarea className="editor-input" value={item.text} disabled={busy} onChange={(event) => updateSuggestion(index, { text: event.target.value })} /></label>
                  <div className="editor-controls"><label className="field-label">Topic<Input size="md" className="text-input" disabled={busy} value={item.topic} onValueChange={(value) => updateSuggestion(index, { topic: value })} /></label>
                    <label className="field-label">Category<Input size="md" className="text-input" disabled={busy} value={item.category} onValueChange={(value) => updateSuggestion(index, { category: value })} /></label></div>
                  <Button size="md" variant="filled" className="primary-button" type="button" disabled={busy || !item.text.trim() || !item.topic.trim() || !item.category.trim()} onClick={() => acceptSuggestion(item)}>Accept claim</Button>
                </div>)}
              </div>
            </Glass>}
            {showNames && <Glass variant="regular" className="names-panel" role="region" aria-label="Identifying names">
              <div className="names-panel-copy"><h3>Names used for identifier detection.</h3><p>Entries are saved to the psychtool server. Add one name per line before uploading materials or preparing requests. Automatic detection can miss identifiers; inspect every request preview.</p></div>
              <label className="field-label">Identifying names ({names.length} saved)<textarea className="names-input" rows={5} value={namesText} disabled={busy} onChange={(event) => setNamesText(event.target.value)} /></label>
              <Button size="md" variant="filled" className="primary-button" type="button" disabled={busy} onClick={saveNames}>Save names</Button>
            </Glass>}
            {ready && showEvidence && <EvidencePanel key={workspaceId} workspaceId={workspaceId} materials={materials} busy={busy} onCorrection={correctionApplied} onOpenSource={(item) => setSourceCard(sourceCardFromEvidence(item))} />}
            {ready && showDimensions && <DimensionsPanel key={workspaceId} workspaceId={workspaceId} materials={materials} busy={busy} syntheticConfirmed={syntheticConfirmed} onCorrection={correctionApplied} />}
          </div>
        </section>
        {railMode === 'source' && <>
        <div className="inspector-head">
          <h3>{approved} of {template.sections.length} approved</h3>
          <Progress aria-label="Approved sections" value={approved} max={template.sections.length || 1} />
        </div>
        <div className="inspector-body">
          {sourceCard
            ? <SourceCard card={sourceCard} onClose={() => setSourceCard(null)} />
            : <p className="source-hint" data-testid="source-card-hint">Select a claim or an evidence item to see its source here. The editor stays open.</p>}
        </div>
        <div className="inspector-footer">
          <div className="state-key">{STATUS_ORDER.map((status) => <div key={status}><span className={`status-tag ${status}`} aria-hidden="true">{STATUS_GLYPHS[status]}</span>{STATUS_LABELS[status]}</div>)}</div>
          <p>Model requests and report sections have separate approval steps. Generated text stays unsaved until you save it.</p>
          <small>Development workspace for synthetic or public materials. Reviewer names are labels, not verified identities. These controls do not establish HIPAA compliance.</small>
        </div>
        </>}
      </>}
    />}
  </>
}

function TemplatePicker({ templateId, templates, disabled, onChange }: { templateId: string; templates: ReportTemplate[]; disabled: boolean; onChange: (templateId: string) => void }) {
  return <label className="inline-picker template-inline-picker"><span>Report template</span>
    <Select
      size="md"
      value={templateId}
      disabled={disabled}
      items={templates.map((item) => ({ value: item.template_id, label: item.title }))}
      onValueChange={onChange}
    />
  </label>
}

interface EditorProps extends WorkbenchProps {
  section: TemplateSection
  initial: SectionState
  claims: Claim[]
  sourceRevision: number
  busy: boolean
  onSaved: (state: SectionState) => void
  onOpenSourceClaim: (claim: Claim) => void
  onOpenEvidence: (item: EvidenceItem) => void
}
function SectionEditor({ workspaceId, template, section, initial, claims, sourceRevision, busy, onBusyChange, onSaved, onOpenSourceClaim, onOpenEvidence }: EditorProps) {
  // R9-AC1/AC2: drafts are kept per section id so switching away and back
  // does not drop unsaved text. The editor itself is NOT keyed by section id.
  const [forms, setForms] = useState<Record<string, EditorDraft>>(() => ({
    [initial.section_id]: draftFromSectionState(initial),
  }))
  const [dirty, setDirty] = useState<Record<string, boolean>>({})
  const [versions, setVersions] = useState<Record<string, number>>({ [initial.section_id]: initial.version })
  const [messages, setMessages] = useState<Record<string, string>>({})
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)
  const inFlight = useRef(false)
  const alive = useRef(false)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])

  const draft = forms[section.id] ?? draftFromSectionState(initial)
  const isDirty = dirty[section.id] ?? false
  const version = versions[section.id] ?? initial.version
  const message = messages[section.id] ?? ''
  const error = errors[section.id] ?? ''
  const clinicianAuthored = !sectionUsesGeneration(section)
  const [sendStepActive, setSendStepActive] = useState(false)
  const [selectedSentenceId, setSelectedSentenceId] = useState<string | null>(null)
  useEffect(() => { setSendStepActive(false); setSelectedSentenceId(null) }, [section.id])
  const approvable = canApproveSection(draft, section.review_gate)
  const barPrimary = saveBarPrimaryAction({ dirty: isDirty, canApprove: approvable, sendStepActive })

  const updateDraft = useCallback((updater: (current: EditorDraft) => EditorDraft) => {
    setForms((current) => {
      const base = current[section.id] ?? draftFromSectionState(initial)
      const next = updater(base)
      return next === base ? current : { ...current, [section.id]: next }
    })
  }, [section.id, initial])
  const markDirty = useCallback((value: boolean) => {
    setDirty((current) => ({ ...current, [section.id]: value }))
  }, [section.id])

  // R6 (PT-09 / ADR 0018): when a correction returns this open APPROVED
  // section to needs_review on the server, the pill follows — but ONLY the
  // status. The saved/unsaved textarea text is never rewritten here.
  useEffect(() => {
    if (initial.status !== 'needs_review') return
    let flipped = false
    setForms((current) => {
      const base = current[section.id] ?? draftFromSectionState(initial)
      if (base.status !== 'approved') return current
      flipped = true
      return { ...current, [section.id]: { ...base, status: 'needs_review' } }
    })
    if (flipped) {
      setMessages((current) => ({
        ...current,
        [section.id]: 'A source correction returned this section to Needs review. Your unsaved text was not changed.',
      }))
    }
  }, [initial.status, initial.section_id, section.id])

  const generated = useCallback((text: string, claimIds: string[]) => {
    if (!alive.current) return
    if (clinicianAuthored) return
    void (async () => {
      try {
        const checked = await jsonRequest<{ sentences: DraftSentence[]; blocked: boolean; detail: string | null }>(
          `${workspaceUrl(workspaceId)}/sections/${encodeURIComponent(section.id)}/citecheck`,
          'POST',
          { text, claim_ids: claimIds, template_id: template.template_id },
        )
        if (!alive.current) return
        if (checked.blocked) {
          setErrors((current) => ({ ...current, [section.id]: checked.detail ?? 'This draft cannot be used.' }))
          setMessages((current) => ({ ...current, [section.id]: '' }))
          return
        }
        setForms((current) => {
          const base = current[section.id] ?? draftFromSectionState(initial)
          const applied = applyGeneratedText(section, base, text, claimIds)
          if (applied === base) return current
          return { ...current, [section.id]: applySentences(applied, checked.sentences) }
        })
        markDirty(true)
        setMessages((current) => ({ ...current, [section.id]: 'Generated draft is in the editor. Review it, then Save section.' }))
        setErrors((current) => ({ ...current, [section.id]: '' }))
      } catch {
        if (!alive.current) return
        setForms((current) => {
          const base = current[section.id] ?? draftFromSectionState(initial)
          const applied = applyUnverifiedGeneratedText(section, base, text, claimIds)
          if (applied === base) return current
          return { ...current, [section.id]: applied }
        })
        markDirty(true)
        setMessages((current) => ({ ...current, [section.id]: 'Generated draft is in the editor. Review it, then Save section.' }))
        setErrors((current) => ({ ...current, [section.id]: CITECHECK_FAILURE_MESSAGE }))
      }
    })()
  }, [clinicianAuthored, initial, markDirty, section, template.template_id, workspaceId])

  function changeText(text: string) {
    updateDraft((current) => editDraftText(current, text))
    markDirty(true)
  }
  function toggleClaim(id: string) {
    updateDraft((current) => toggleDraftClaim(current, id))
    markDirty(true)
  }
  async function saveSection(status?: EditorDraft['status']) {
    if (inFlight.current || busy) return
    const form = status ? { ...draft, status } : draft
    if (status) updateDraft((current) => setDraftStatus(current, status))
    inFlight.current = true; setSaving(true); onBusyChange(true)
    setErrors((current) => ({ ...current, [section.id]: '' }))
    setMessages((current) => ({ ...current, [section.id]: '' }))
    try {
      const saved = await sectionWriteRequest<{ version: number; sentences?: DraftSentence[] }>(`${workspaceUrl(workspaceId)}/sections/${encodeURIComponent(section.id)}`, {
        template_id: template.template_id, template_version: template.version, text: form.text,
        claim_ids: form.claimIds, status: form.status, reviewer: form.reviewer.trim() || null,
        sentences: form.sentences,
      })
      if (!alive.current) return
      const savedSentences = saved.sentences ?? form.sentences
      setVersions((current) => ({ ...current, [section.id]: saved.version }))
      updateDraft((current) => applySentences(current, savedSentences))
      markDirty(false)
      onSaved({ ...initial, text: form.text, status: form.status, reviewer: form.reviewer.trim() || null, claim_ids: form.claimIds, version: saved.version, sentences: savedSentences })
      setMessages((current) => ({ ...current, [section.id]: 'Section saved.' }))
    } catch (error) {
      if (alive.current) {
        const failure = error instanceof ApiError
          ? saveFailureMessage({ status: error.status, serverMessage: error.serverMessage })
          : saveFailureMessage(null)
        setErrors((current) => ({ ...current, [section.id]: failure }))
      }
    }
    finally { if (alive.current) { inFlight.current = false; setSaving(false); onBusyChange(false) } }
  }
  return <article className="section-canvas">
    <div className="canvas-meta"><span className={`status-pill ${draft.status}`}>{STATUS_LABELS[draft.status]}</span><span>v{version} · {template.template_id}</span></div>
    <h3 className="paper-title">{section.title}</h3><p className="section-id">{section.id}</p>
    <div className="editor-toolbar">
      <div className="save-bar">
        <Button size="md" type="button" variant={barPrimary === 'approve' ? 'filled' : 'glass'} className={barPrimary === 'approve' ? 'primary-button' : 'secondary-button'} disabled={busy || isDirty || !approvable} data-testid="approve-section" title={isDirty ? 'Save first' : undefined} onClick={() => void saveSection('approved')}>Approve section</Button>
        <Button size="md" type="button" variant={barPrimary === 'save' ? 'filled' : 'glass'} className={barPrimary === 'save' ? 'primary-button' : 'secondary-button'} disabled={busy || !isDirty} loading={saving} aria-busy={saving} data-testid="save-section" onClick={() => void saveSection()}>{saving ? 'Saving…' : 'Save section'}</Button>
        <span className={`saved-state${isDirty ? ' dirty' : ''}`} data-testid="save-state" role="status">{saveStateLabel(isDirty)}</span>
        {message && <span className="saved-flash" role="status">{message}</span>}
      </div>
      <div className="editor-controls">
        <label className="field-label inline-field"><span>Status</span><Select size="md" className="select-input" disabled={busy} value={draft.status} items={STATUS_ORDER.map((status) => ({ value: status, label: STATUS_LABELS[status] }))} onValueChange={(value) => { updateDraft((current) => setDraftStatus(current, value as SectionStatus)); markDirty(true) }} /></label>
        {section.review_gate === 'licensed_clinician' && <label className="field-label inline-field"><span>Reviewer (required to approve)</span><Input size="md" className="text-input" disabled={busy} value={draft.reviewer} onValueChange={(value) => { updateDraft((current) => ({ ...current, reviewer: value })); markDirty(true) }} /></label>}
      </div>
    </div>
    {error && <div className="error-banner" role="alert">{error}</div>}
    {clinicianAuthored && <section className="clinician-authored-notice" role="note" data-testid="clinician-authored-notice">
      <h4>You write this section</h4>
      <p>{CLINICIAN_AUTHORED_NOTICE}</p>
    </section>}
    <div className="editor-block"><label className="field-label" htmlFor="section-text">Section text</label>
      {draft.sentences.length > 0 && (
        <SentenceDraft
          sentences={draft.sentences}
          selectedId={selectedSentenceId}
          disabled={busy}
          onSelect={setSelectedSentenceId}
          onCite={(_sentenceId, evidenceId) => {
            const claimed = claims.find((claim) => claim.evidence_ids.includes(evidenceId))
            if (claimed) { onOpenSourceClaim(claimed); return }
            void getEvidence(workspaceId).then((response) => {
              const item = response.items.find((entry) => entry.id === evidenceId)
              if (item) onOpenEvidence(item)
            }).catch(() => { /* source panel stays as-is if evidence cannot be loaded */ })
          }}
          onEdit={(sentenceId, nextText) => {
            const sentences = draft.sentences.map((sentence) => sentence.sentence_id === sentenceId ? { ...sentence, text: nextText } : sentence)
            updateDraft((current) => ({ ...current, text: textFromSentences(sentences), sentences, status: current.status === 'approved' ? 'draft' : current.status }))
            markDirty(true)
            setSelectedSentenceId(sentenceId)
          }}
          onMarkJudgment={(sentenceId, judged) => {
            updateDraft((current) => markSentenceJudgment(current, sentenceId, judged))
            markDirty(true)
            setSelectedSentenceId(sentenceId)
          }}
        />
      )}
      <textarea id="section-text" className={draft.sentences.length > 0 ? 'editor-input sr-only' : 'editor-input'} value={draft.text} disabled={busy} onChange={(event) => changeText(event.target.value)} rows={12} placeholder={clinicianAuthored ? 'Write this section yourself. It is never generated.' : 'Write this section. Approved sections must be non-empty.'} />
      {clinicianAuthored && draft.text.trim() === '' && <p className="you-write-this" data-testid="you-write-this">{CLINICIAN_AUTHORED_EMPTY}</p>}
    </div>
    <div className="claims-block"><p className="field-label">Source claims</p>
      {!claims.length ? <p className="muted">Upload a material and review intake claims to add sources.</p> : <ul className="claim-list">{claims.map((claim) => <ClaimRow key={claim.id} claim={claim} checked={draft.claimIds.includes(claim.id)} busy={busy} onToggle={toggleClaim} onOpenSource={onOpenSourceClaim} />)}</ul>}
    </div>
    {!clinicianAuthored && <EgressReviewPanel key={section.id} workspaceId={workspaceId} templateId={template.template_id} templateVersion={template.version} sectionId={section.id} sectionTitle={section.title} claimIds={draft.claimIds} sourceRevision={sourceRevision} onGenerated={generated} onBusyChange={onBusyChange} onPrimaryStepChange={setSendStepActive} disabled={busy} />}
    <div className={`review-gate${section.review_gate === 'licensed_clinician' ? ' clinical' : ''}`}><div><strong>{section.review_gate === 'licensed_clinician' ? 'Licensed clinician gate' : 'Standard review gate'}</strong><p>{section.review_gate === 'licensed_clinician' ? 'Section approval requires a reviewer name and non-empty text.' : 'Section approval requires non-empty text.'}</p></div></div>
  </article>
}
export default App
