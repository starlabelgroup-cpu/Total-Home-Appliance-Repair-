// ─── Pepper Assist ──────────────────────────────────────────────────────────
// The on-site guide for Total Home Appliance Repair (named by Ramone,
// 2026-12-07): it talks to visitors — above all the customers who arrive
// from a Google Ads click — and walks them to a completed booking without
// leaving the page. Two paths, one panel:
//
//   • Book — a short guided flow (service → problem → details → summary →
//     confirm) that submits through the SAME Service OS intake as this
//     site's booking form (src/booking.ts), honestly sourced SPEEDY_CHAT
//     because the booking happens in a guided conversation, and fires the
//     Google Ads booking conversion with the booking reference, exactly
//     like the Book view does.
//   • Ask — a live chat with Speedy, the network's AI assistant, on the
//     Service OS chat endpoint; the booking path stays one tap away.
//
// Voice (PT-441, Ramone "Fix mic permanently" 2026-12-10): the Ask tab
// carries a mic — this panel previously had none. It follows the network
// never-silent standard: permission pre-check, a visible listening state,
// live interim transcript in the composer (voice never sends on its own),
// one calm message per recognition error, a no-speech timeout, and abort
// cleanup on stop / tab switch / panel close / unmount.
//
// Behaviour rules (network standard): never auto-opens, no pop-up loops —
// the launcher is a quiet pill; a human Service Setter still confirms
// every booking; hours stated plainly (Mon–Fri 8am–7pm).

import { useEffect, useRef, useState } from 'react'
import { CITIES, PHONE_DISPLAY, PHONE_TEL, SERVICES, SERVICE_OS_TRACK_URL } from './data'
import {
  SERVICE_OS_API,
  buildBookingPayload,
  firstTouchAttribution,
  submitBooking,
  validateBookingForm,
  type BookingFormState,
  type BookingResult,
} from './booking'
import { fireGoogleAdsConversion } from './googleAds'
import { Icon } from './icons'

const WINDOWS = ['First available', 'Morning', 'Afternoon', 'Evening']

interface ChatMsg {
  who: 'me' | 'speedy'
  text: string
}

const s: Record<string, React.CSSProperties> = {
  launcher: {
    position: 'fixed', right: 10, bottom: 10, zIndex: 300,
    display: 'inline-flex', alignItems: 'center', gap: 9,
    background: 'var(--navy)', color: '#fff', border: '1px solid rgba(255,255,255,0.18)',
    borderRadius: 999, padding: '0.58rem 0.85rem', fontWeight: 700, fontSize: '0.88rem',
    boxShadow: '0 10px 30px rgba(4,15,28,0.4)', cursor: 'pointer',
  },
  launcherDot: { width: 9, height: 9, borderRadius: 999, background: 'var(--orange)', flex: '0 0 auto' },
  panel: {
    position: 'fixed', right: 12, left: 12, top: 12, bottom: 12, zIndex: 300,
    width: 'auto', maxWidth: 392, marginLeft: 'auto', maxHeight: 'calc(100dvh - 24px)', boxSizing: 'border-box',
    display: 'flex', flexDirection: 'column',
    background: 'var(--card)', color: 'var(--ink)', borderRadius: 18,
    border: '1px solid var(--line)', boxShadow: '0 24px 60px rgba(4,15,28,0.45)',
    overflow: 'hidden',
  },
  head: { background: 'var(--navy)', color: '#fff', padding: '0.9rem 1rem 0.8rem' },
  headTitle: { fontFamily: "'Manrope','DM Sans',sans-serif", fontWeight: 800, fontSize: '1.02rem', display: 'flex', alignItems: 'center', gap: 8 },
  headSub: { fontSize: '0.8rem', color: '#c8d8e8', marginTop: 2 },
  tabs: { display: 'flex', gap: 6, padding: '0.6rem 0.8rem 0' },
  body: { padding: '0.85rem 0.95rem 1rem', overflowY: 'auto', overflowX: 'hidden', flex: '1 1 auto', minHeight: 0 },
  label: { display: 'block', fontSize: '0.82rem', fontWeight: 700, color: 'var(--navy)', margin: '0.7rem 0 0.3rem' },
  input: {
    width: '100%', border: '1px solid var(--line)', borderRadius: 10, padding: '0.55rem 0.65rem',
    font: 'inherit', fontSize: '0.93rem', background: '#fff', color: 'var(--ink)',
  },
  chips: { display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 4 },
  cta: {
    width: '100%', marginTop: 14, background: 'var(--orange)', color: '#fff', border: 0,
    borderRadius: 11, padding: '0.72rem 1rem', fontWeight: 800, fontSize: '0.97rem', cursor: 'pointer',
  },
  ghost: {
    width: '100%', marginTop: 8, background: '#fff', color: 'var(--navy)', border: '1px solid var(--line)',
    borderRadius: 11, padding: '0.6rem 1rem', fontWeight: 700, fontSize: '0.9rem', cursor: 'pointer',
  },
  err: { marginTop: 10, background: 'var(--warn-bg)', border: '1px solid #ffd9c2', color: '#7a3a10', borderRadius: 10, padding: '0.6rem 0.7rem', fontSize: '0.87rem' },
  note: { fontSize: '0.83rem', color: 'var(--muted)', marginTop: 8, lineHeight: 1.5 },
  sumRow: { display: 'flex', flexDirection: 'column', gap: 1, padding: '0.4rem 0', borderBottom: '1px dashed var(--line)', fontSize: '0.9rem', minWidth: 0, maxWidth: '100%', boxSizing: 'border-box' },
  sumLabel: { color: 'var(--muted)', fontSize: '0.76rem', fontWeight: 700, letterSpacing: '0.04em', textTransform: 'uppercase' },
  sumValue: { minWidth: 0, maxWidth: '100%', overflowWrap: 'anywhere' as const, wordBreak: 'break-word' as const, whiteSpace: 'normal' as const },
  chatLog: { display: 'flex', flexDirection: 'column', gap: 8 },
  chatRow: { display: 'flex', gap: 6, marginTop: 10 },
  send: { background: 'var(--orange)', color: '#fff', border: 0, borderRadius: 10, padding: '0 0.9rem', fontWeight: 800, cursor: 'pointer' },
  mic: { background: '#fff', color: 'var(--navy)', border: '1px solid var(--line)', borderRadius: 10, padding: '0 0.65rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' },
  micOn: { background: '#fdecec', color: '#c01419', border: '1px solid #f3b8b8', borderRadius: 10, padding: '0 0.65rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' },
  voiceNote: { fontSize: '0.83rem', color: 'var(--navy)', marginTop: 8, lineHeight: 1.5, background: 'var(--bg)', border: '1px solid var(--line)', borderRadius: 10, padding: '0.5rem 0.65rem' },
  ref: { fontFamily: "'Manrope',sans-serif", fontWeight: 800, color: 'var(--navy)', fontSize: '1.05rem' },
}

const tabStyle = (on: boolean): React.CSSProperties => ({
  flex: 1, borderRadius: 10, padding: '0.5rem 0.4rem', fontWeight: 700, fontSize: '0.88rem',
  border: '1px solid var(--line)', cursor: 'pointer',
  background: on ? 'var(--navy)' : '#fff', color: on ? '#fff' : 'var(--navy)',
})

const chipStyle = (on: boolean): React.CSSProperties => ({
  borderRadius: 999, padding: '0.42rem 0.75rem', fontSize: '0.85rem', fontWeight: 600, cursor: 'pointer',
  border: '1px solid ' + (on ? 'var(--orange)' : 'var(--line)'),
  background: on ? 'var(--warn-bg)' : '#fff', color: 'var(--ink)',
})

const bubbleStyle = (me: boolean): React.CSSProperties => ({
  alignSelf: me ? 'flex-end' : 'flex-start', maxWidth: '86%',
  background: me ? 'var(--navy)' : 'var(--bg)', color: me ? '#fff' : 'var(--ink)',
  border: me ? 'none' : '1px solid var(--line)',
  borderRadius: 14, padding: '0.55rem 0.7rem', fontSize: '0.9rem', lineHeight: 1.5, whiteSpace: 'pre-wrap',
})

export default function PepperAssist() {
  const [open, setOpen] = useState(false)
  const [tab, setTab] = useState<'book' | 'ask'>('book')
  const [step, setStep] = useState(1)
  const [form, setForm] = useState<BookingFormState>({
    name: '', phone: '', city: '', zip: '', service: '', appliance: '', window: 'First available', problem: '',
  })
  const [error, setError] = useState('')
  const [sending, setSending] = useState(false)
  const [result, setResult] = useState<BookingResult | null>(null)

  const [chat, setChat] = useState<ChatMsg[]>([
    { who: 'speedy', text: "Hi, I'm Speedy — Total Home's AI assistant. Ask me about a symptom, a service, or what happens next. When you're ready, tap “Book a repair” above and Pepper Assist will walk you through it." },
  ])
  const [chatInput, setChatInput] = useState('')
  const [chatBusy, setChatBusy] = useState(false)
  const [listening, setListening] = useState(false)
  const [voiceNote, setVoiceNote] = useState('')
  const recRef = useRef<any>(null)
  const voiceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const voiceBaseRef = useRef('')
  const voiceHeardRef = useRef(false)
  const voiceSettledRef = useRef(true)
  const sessionRef = useRef<string>('')
  if (!sessionRef.current) {
    sessionRef.current =
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `pa-${Date.now()}-${Math.floor(Math.random() * 1e9)}`
  }
  const logRef = useRef<HTMLDivElement | null>(null)
  const bodyRef = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight
  }, [chat, open, tab])
  useEffect(() => {
    if (bodyRef.current) bodyRef.current.scrollTop = 0
  }, [step, tab, result])

  const set = (k: keyof BookingFormState) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }))

  const confirmBooking = async () => {
    if (sending) return
    const problem = validateBookingForm(form)
    if (problem) {
      setError(problem)
      return
    }
    const payload = buildBookingPayload(form, firstTouchAttribution(window.location.search), window.location.href.split('#')[0])
    if (!payload) {
      setError('Please check the details and try again.')
      return
    }
    // This booking happens inside a guided conversation — source it
    // honestly as SPEEDY_CHAT (the classic form on this site uses WEB_FORM).
    payload.source = 'SPEEDY_CHAT'
    setSending(true)
    setError('')
    try {
      const r = await submitBooking(payload)
      fireGoogleAdsConversion(r.referenceCode)
      setResult(r)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Your request did not go through — nothing was submitted.')
    } finally {
      setSending(false)
    }
  }

  // ── Voice — never silent ──────────────────────────────────────────────
  const VOICE_BLOCKED =
    'The microphone is blocked for this site. Tap the lock icon in the address bar, set Microphone to Allow for this site, then tap the mic again — or just type, that always works.'

  const clearVoiceTimer = () => {
    if (voiceTimerRef.current) {
      clearTimeout(voiceTimerRef.current)
      voiceTimerRef.current = null
    }
  }

  // Abort cleanup: stop the recognizer and timers without a message of
  // its own — callers that owe the customer an explanation set it first.
  const abortVoice = () => {
    clearVoiceTimer()
    voiceSettledRef.current = true
    const rec = recRef.current
    recRef.current = null
    if (rec) {
      rec.onresult = null
      rec.onerror = null
      rec.onend = null
      try { rec.abort() } catch { /* already stopped */ }
    }
    setListening(false)
  }

  // Leaving the Ask tab, closing the panel, or unmounting must never
  // leave a live microphone behind.
  useEffect(() => {
    if (!open || tab !== 'ask') abortVoice()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, tab])
  useEffect(() => () => abortVoice(), []) // eslint-disable-line react-hooks/exhaustive-deps

  const voiceErrorMessage = (err: string): string => {
    if (err === 'not-allowed' || err === 'service-not-allowed') return VOICE_BLOCKED
    if (err === 'audio-capture')
      return "I couldn't reach a microphone on this device. Check that one is connected and not being used by another app — or type instead, that always works."
    if (err === 'network')
      return 'Voice needs a connection to the speech service. Check your signal and try again — or type instead, that always works.'
    if (err === 'no-speech')
      return "I didn't hear anything that time. Tap the mic and try again — typing always works too."
    if (err === 'language-not-supported')
      return "Voice isn't available in this language on this browser — type instead, and I'll help the same way."
    return 'Voice hit a snag just now. You can type instead — that always works.'
  }

  const startVoice = () => {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
    if (!SR) {
      setVoiceNote(
        "Voice isn't available on this browser — you can type instead, and I'll help the same way. (Voice works in Chrome on desktop and Android.) If this page is open inside another app, opening it in Chrome makes voice work.",
      )
      return
    }
    const rec = new SR()
    recRef.current = rec
    voiceBaseRef.current = chatInput.replace(/\s+$/, '')
    voiceHeardRef.current = false
    voiceSettledRef.current = false
    rec.lang = 'en-US'
    rec.interimResults = true
    rec.maxAlternatives = 1
    rec.onresult = (e: any) => {
      voiceHeardRef.current = true
      clearVoiceTimer()
      let fin = ''
      let interim = ''
      for (let i = 0; i < e.results.length; i++) {
        if (e.results[i].isFinal) fin += e.results[i][0].transcript
        else interim += e.results[i][0].transcript
      }
      const base = voiceBaseRef.current
      setChatInput((base ? base + ' ' : '') + fin + interim)
    }
    rec.onerror = (e: any) => {
      const err = (e && e.error) || ''
      const wasSettled = voiceSettledRef.current
      abortVoice()
      // 'aborted' after our own stop/timeout already carries its message.
      if (!wasSettled && err !== 'aborted') setVoiceNote(voiceErrorMessage(err))
      else if (!wasSettled) setVoiceNote('Voice stopped before I heard anything. Tap the mic to try again — or type instead.')
    }
    rec.onend = () => {
      const wasSettled = voiceSettledRef.current
      abortVoice()
      if (!wasSettled && !voiceHeardRef.current)
        setVoiceNote("I didn't hear anything that time. Tap the mic and try again — typing always works too.")
      else if (!wasSettled) setVoiceNote('Got it — check the text above, edit if you like, then tap Send.')
    }
    try {
      rec.start()
    } catch {
      abortVoice()
      setVoiceNote('Voice could not start just now. Tap the mic to try again — or type instead, that always works.')
      return
    }
    setListening(true)
    setVoiceNote('Listening… speak now, then tap the mic again to stop. Your words land in the box — nothing sends until you tap Send.')
    // No-speech timeout: some browsers never fire no-speech, so silence
    // gets its own deadline instead of a mic that hangs forever.
    clearVoiceTimer()
    voiceTimerRef.current = setTimeout(() => {
      if (!voiceHeardRef.current) {
        abortVoice()
        setVoiceNote("I didn't hear anything that time. Tap the mic and try again — typing always works too.")
      }
    }, 8000)
  }

  const toggleMic = async () => {
    if (listening) {
      abortVoice()
      setVoiceNote(
        voiceHeardRef.current
          ? 'Stopped — check the text above, edit if you like, then tap Send.'
          : 'Stopped. Tap the mic when you are ready to talk — or type instead.',
      )
      return
    }
    // Permissions pre-check: a denied mic explains itself up front
    // instead of failing silently after the tap.
    try {
      const perms: any = (navigator as any).permissions
      if (perms && typeof perms.query === 'function') {
        const st = await perms.query({ name: 'microphone' })
        if (st && st.state === 'denied') {
          setVoiceNote(VOICE_BLOCKED)
          return
        }
      }
    } catch {
      // Some browsers reject the microphone query — fall through and let
      // recognition itself ask; its errors are all surfaced above.
    }
    startVoice()
  }


  const sendChat = async () => {
    const text = chatInput.trim()
    if (!text || chatBusy) return
    setChat((c) => [...c, { who: 'me', text }])
    setChatInput('')
    setChatBusy(true)
    try {
      const res = await fetch(`${SERVICE_OS_API}/speedy/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: text, sessionId: sessionRef.current, source: 'PEPPER_ASSIST' }),
      })
      const body = (await res.json().catch(() => null)) as { data?: { reply?: string } } | null
      const reply = body?.data?.reply
      setChat((c) => [
        ...c,
        { who: 'speedy', text: reply || `I couldn't reach the assistant just now — call or text ${PHONE_DISPLAY} and a Service Setter will help you right away.` },
      ])
    } catch {
      setChat((c) => [
        ...c,
        { who: 'speedy', text: `I couldn't connect just now — call or text ${PHONE_DISPLAY} and a Service Setter will help you right away.` },
      ])
    } finally {
      setChatBusy(false)
    }
  }

  if (!open) {
    return (
      <button type="button" style={s.launcher} onClick={() => setOpen(true)} aria-label="Open Pepper Assist — book a repair or ask a question">
        <span style={s.launcherDot} />
        Pepper Assist
        <span style={{ fontWeight: 600, fontSize: '0.8rem', color: '#c8d8e8' }}>Book or ask</span>
      </button>
    )
  }

  return (
    <div className="pa-panel" style={s.panel} role="dialog" aria-label="Pepper Assist">
      <div className="pa-head" style={s.head}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <div>
            <div style={s.headTitle}><Icon name="speedy" size={19} /> Pepper Assist</div>
            <div style={s.headSub}>Total Home Appliance Repair · Mon–Fri, 8am–7pm · <a href={PHONE_TEL} style={{ color: '#ffb287', fontWeight: 700, textDecoration: 'none' }}>{PHONE_DISPLAY}</a></div>
          </div>
          <button type="button" onClick={() => setOpen(false)} aria-label="Close Pepper Assist" style={{ background: 'none', border: 0, color: '#fff', fontSize: '1.25rem', lineHeight: 1, cursor: 'pointer', padding: '0 0.1rem' }}>×</button>
        </div>
      </div>

      <div className="pa-tabs" style={s.tabs}>
        <button type="button" style={tabStyle(tab === 'book')} onClick={() => setTab('book')}>Book a repair</button>
        <button type="button" style={tabStyle(tab === 'ask')} onClick={() => setTab('ask')}>Ask Speedy</button>
      </div>

      <div className="pa-body" style={s.body} ref={tab === 'ask' ? logRef : bodyRef}>
        {tab === 'book' && !result && (
          <>
            {step === 1 && (
              <>
                <p style={{ fontSize: '0.92rem', lineHeight: 1.55 }}>I'll walk you to a booked visit in about a minute. What do you need looked at?</p>
                <span style={s.label}>Service</span>
                <div style={s.chips}>
                  {SERVICES.map((svc) => (
                    <button key={svc.id} type="button" style={chipStyle(form.service === svc.name)} onClick={() => setForm((f) => ({ ...f, service: svc.name }))}>
                      {svc.name.replace(' Repair', '')}
                    </button>
                  ))}
                </div>
                <label style={s.label}>What's the problem?
                  <textarea style={{ ...s.input, marginTop: 4 }} rows={3} value={form.problem} onChange={set('problem')} placeholder="Describe the symptom — noises, leaks, error codes, when it started…" />
                </label>
                <label style={s.label}>Appliance (brand / model if known)
                  <input style={{ ...s.input, marginTop: 4 }} value={form.appliance} onChange={set('appliance')} placeholder="e.g. Samsung French-door fridge" />
                </label>
                {error && <div style={s.err}>{error}</div>}
                <button type="button" className="pa-cta" style={s.cta} onClick={() => {
                  if (!form.service) { setError('Please choose the service you need.'); return }
                  if (form.problem.trim().length < 3) { setError('A sentence about the problem helps the tech bring the right parts.'); return }
                  setError(''); setStep(2)
                }}>Continue</button>
                <p style={s.note}>Diagnosis first, with a written quote before any work — a Service Setter confirms every booking by phone.</p>
              </>
            )}

            {step === 2 && (
              <>
                <p style={{ fontSize: '0.92rem', lineHeight: 1.55 }}>Almost there — where's the visit, and who should the setter ask for?</p>
                <label style={s.label}>Your name
                  <input style={{ ...s.input, marginTop: 4 }} value={form.name} onChange={set('name')} placeholder="Full name" autoComplete="name" />
                </label>
                <label style={s.label}>Phone (confirmation & updates go here)
                  <input style={{ ...s.input, marginTop: 4 }} value={form.phone} onChange={set('phone')} placeholder="Mobile number" autoComplete="tel" inputMode="tel" />
                </label>
                <label style={s.label}>City
                  <select style={{ ...s.input, marginTop: 4 }} value={form.city} onChange={set('city')}>
                    <option value="">Choose your city…</option>
                    {CITIES.map((c) => (<option key={c.id} value={c.name}>{c.name}</option>))}
                  </select>
                </label>
                <label style={s.label}>ZIP code
                  <input style={{ ...s.input, marginTop: 4 }} value={form.zip} onChange={set('zip')} placeholder="5-digit ZIP" inputMode="numeric" maxLength={5} />
                </label>
                <label style={s.label}>Preferred window
                  <select style={{ ...s.input, marginTop: 4 }} value={form.window} onChange={set('window')}>
                    {WINDOWS.map((w) => (<option key={w}>{w}</option>))}
                  </select>
                </label>
                {error && <div style={s.err}>{error}</div>}
                <button type="button" className="pa-cta" style={s.cta} onClick={() => {
                  const v = validateBookingForm(form)
                  if (v) { setError(v); return }
                  setError(''); setStep(3)
                }}>Review my booking</button>
                <button type="button" style={s.ghost} onClick={() => { setError(''); setStep(1) }}>Back</button>
              </>
            )}

            {step === 3 && (
              <>
                <p style={{ fontSize: '0.92rem', lineHeight: 1.55 }}>Here's your request — check it over, then confirm and I'll send it to the Service Setters.</p>
                <div style={{ marginTop: 6 }}>
                  <div style={s.sumRow}><span style={s.sumLabel}>Service</span><strong>{form.service}</strong></div>
                  <div style={s.sumRow}><span style={s.sumLabel}>Problem</span><span style={s.sumValue}>{form.problem}</span></div>
                  {form.appliance && <div style={s.sumRow}><span style={s.sumLabel}>Appliance</span><span style={s.sumValue}>{form.appliance}</span></div>}
                  <div style={s.sumRow}><span style={s.sumLabel}>Name</span><span style={s.sumValue}>{form.name}</span></div>
                  <div style={s.sumRow}><span style={s.sumLabel}>Phone</span><span style={s.sumValue}>{form.phone}</span></div>
                  <div style={s.sumRow}><span style={s.sumLabel}>Visit</span><span style={s.sumValue}>{form.city} · {form.zip}</span></div>
                  <div style={s.sumRow}><span style={s.sumLabel}>Window</span><span style={s.sumValue}>{form.window}</span></div>
                </div>
                {error && <div style={s.err}>{error}</div>}
                <button type="button" className="pa-cta" style={s.cta} onClick={confirmBooking} disabled={sending}>{sending ? 'Sending…' : 'Confirm — book my visit'}</button>
                <button type="button" style={s.ghost} onClick={() => { setError(''); setStep(2) }}>Back and edit</button>
                <p style={s.note}>Nothing is dispatched or charged from here — a Service Setter calls to confirm the job, the window and the pricing first.</p>
              </>
            )}
          </>
        )}

        {tab === 'book' && result && (
          <>
            <span style={{ display: 'inline-block', background: '#e7f6ee', color: 'var(--ok)', fontWeight: 700, fontSize: '0.8rem', borderRadius: 999, padding: '0.25rem 0.7rem' }}>
              {result.areaStatus === 'OUT_OF_AREA' ? 'Request saved' : 'Booking received'}
            </span>
            <p style={{ marginTop: 10, fontSize: '0.95rem', lineHeight: 1.55 }}>
              {result.areaStatus === 'OUT_OF_AREA'
                ? (result.areaMessage || 'That address is outside our current service area — your request is saved and the office will follow up.')
                : <>Your {result.appliance} request in {result.city} is in the queue. Watch for the setter's call to confirm your {result.preferredWindow ? result.preferredWindow.toLowerCase() : 'preferred'} window.</>}
            </p>
            <p style={{ marginTop: 8 }}>Your reference: <span style={s.ref}>{result.referenceCode}</span></p>
            <a href={`${SERVICE_OS_TRACK_URL}?t=${encodeURIComponent(result.referenceCode)}`} target="_blank" rel="noreferrer" style={{ ...s.cta, display: 'block', textAlign: 'center', textDecoration: 'none' }}>Track my visit</a>
            <button type="button" style={s.ghost} onClick={() => { setResult(null); setStep(1); setForm({ name: '', phone: '', city: '', zip: '', service: '', appliance: '', window: 'First available', problem: '' }) }}>Book another visit</button>
          </>
        )}

        {tab === 'ask' && (
          <>
            <div style={s.chatLog}>
              {chat.map((m, i) => (<div key={i} style={bubbleStyle(m.who === 'me')}>{m.text}</div>))}
              {chatBusy && <div style={bubbleStyle(false)}>Speedy is typing…</div>}
            </div>
            <div style={s.chatRow}>
              <input
                style={{ ...s.input, flex: 1 }}
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void sendChat() } }}
                placeholder="Ask about a symptom or service…"
                aria-label="Message Speedy"
              />
              <button
                type="button"
                style={listening ? s.micOn : s.mic}
                onClick={() => void toggleMic()}
                aria-pressed={listening}
                aria-label={listening ? 'Stop voice input' : 'Speak to Speedy instead of typing'}
                title={listening ? 'Listening — tap to stop' : 'Speak instead of typing'}
              >
                <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="9" y="2.5" width="6" height="11" rx="3" /><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7" /></svg>
              </button>
              <button type="button" style={s.send} onClick={() => void sendChat()} disabled={chatBusy}>Send</button>
            </div>
            {voiceNote && <p style={s.voiceNote} role="status" aria-live="polite">{voiceNote}</p>}
            <p style={s.note}>Speedy answers from the network's real knowledge. Ready to book? The “Book a repair” tab walks you through it in about a minute.</p>
          </>
        )}
      </div>
    </div>
  )
}
