import { useState } from 'react'
import { request } from './api'
export default function Intake({
  append,
  live,
}: {
  append: (s: string) => void
  live: boolean
}) {
  const [draft, D] = useState(''),
    [note, N] = useState(''),
    [busy, B] = useState(false),
    [lang, L] = useState('en-IN')
  async function load(file: File) {
    const audio = /\.(wav|mp3|ogg)$/i.test(file.name)
    if (file.size > 4194304) return N('Choose a file up to 4 MiB.')
    if (
      audio &&
      (!live || !confirm('Send this recording to Gemini for transcription?'))
    )
      return N('Voice files require live mode and consent.')
    B(true)
    N('Reading…')
    try {
      const content = await new Promise<string>((resolve, reject) => {
        const r = new FileReader()
        r.onload = () => resolve(String(r.result).split(',')[1])
        r.onerror = reject
        r.readAsDataURL(file)
      })
      const data = await request('/v1/intake', AbortSignal.timeout(45000), {
        filename: file.name,
        content,
        audio_consent: audio,
      })
      D(data.text)
      N(
        data.truncated
          ? 'Preview limited to the first 20,000 characters.'
          : /\.pdf$/i.test(file.name)
            ? 'Check the preview against the original. Text extraction covers up to 20 pages. Image-only PDFs use OCR on the first 5 pages. Scanned pages in mixed PDFs may be missing.'
            : 'Check the extracted text before adding it.',
      )
    } catch (e) {
      N((e as Error).message)
    } finally {
      B(false)
    }
  }
  function dictate() {
    const w = window as any,
      Speech = w.SpeechRecognition || w.webkitSpeechRecognition
    if (!Speech)
      return N(
        'This browser lacks dictation. Upload audio or paste a transcript.',
      )
    const r = new Speech()
    r.lang = lang
    r.onresult = (e: any) => {
      D(e.results[0][0].transcript)
      N('Review your transcript.')
    }
    r.onerror = () => N('Unable to hear you. Check microphone access.')
    r.onend = () => B(false)
    B(true)
    N('Listening…')
    r.start()
  }
  return (
    <details className="border rounded-xl p-4 mb-4">
      <summary className="font-bold cursor-pointer">
        Import a message or voice note
      </summary>
      <p>
        PDF (first 20 pages), DOCX, email (.eml), WhatsApp (.txt), PNG, JPEG or
        MP3/WAV/OGG. Up to 4 MiB. Browser dictation may use an external speech
        service.
      </p>
      <input
        aria-label="Import client file"
        type="file"
        disabled={busy}
        accept=".pdf,.txt,.docx,.eml,.png,.jpg,.jpeg,.mp3,.wav,.ogg"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) load(f)
          e.target.value = ''
        }}
      />
      <select
        aria-label="Dictation language"
        value={lang}
        onChange={(e) => L(e.target.value)}
      >
        <option value="en-IN">English</option>
        <option value="hi-IN">हिन्दी</option>
        <option value="bn-IN">বাংলা</option>
      </select>
      <button className="secondary" disabled={busy} onClick={dictate}>
        Dictate
      </button>
      <p role="status">{note}</p>
      {draft && (
        <>
          <textarea
            aria-label="Import preview"
            value={draft}
            onChange={(e) => D(e.target.value)}
          />
          <button
            className="secondary"
            disabled={busy}
            onClick={() => {
              append(draft)
              D('')
              N('')
            }}
          >
            Append to message
          </button>
        </>
      )}
    </details>
  )
}
