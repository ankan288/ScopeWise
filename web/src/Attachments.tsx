import { useState } from 'react'
import { request, base } from './api'

type FileInfo = {id:string, filename:string, size:number}

export default function Attachments({projectId}:{projectId:string}) {
  const path = '/v1/projects/'+encodeURIComponent(projectId)+'/files'
  const [files,setFiles]=useState<FileInfo[]>([])
  const [message,setMessage]=useState('')
  const [enabled,setEnabled]=useState(false)
  const [busy,setBusy]=useState(false)

  async function refresh(change?:()=>Promise<unknown>) {
    setBusy(true)
    setMessage('')
    try {
      if(change) await change()
      const result=await request(path,AbortSignal.timeout(15000))
      setEnabled(result.enabled)
      setFiles(result.files)
      if(!result.enabled) setMessage('Private storage is not configured on this server.')
    } catch {
      setMessage('Could not update attachments. Refresh to check the saved files.')
    } finally { setBusy(false) }
  }

  function attach(file:File) {
    if(!file.size || file.size>4194304) return setMessage('Choose a nonempty file up to 4 MiB.')
    refresh(async()=>{
      const content=await new Promise<string>((resolve,reject)=>{
        const reader=new FileReader()
        reader.onerror=reject
        reader.onload=()=>resolve(String(reader.result).split(',')[1])
        reader.readAsDataURL(file)
      })
      await request(path,AbortSignal.timeout(45000),{filename:file.name,content})
    })
  }

  return <details className="my-4 rounded-xl border p-4" onToggle={e=>{if(e.currentTarget.open) refresh()}}>
    <summary className="cursor-pointer font-bold">Private project files</summary>
    <p>Keep originals here separately from message imports. Review links exclude attachments.</p>
    <input type="file" aria-label="Attach private file" disabled={!enabled||busy}
      accept=".pdf,.docx,.txt,.eml,.png,.jpg,.jpeg,.wav,.mp3,.ogg"
      onChange={e=>{const f=e.target.files?.[0]; if(f) attach(f); e.target.value=''}}/>
    <p role="status">{busy?'Updating…':message}</p>
    {files.map(f=><div className="between" key={f.id}>
      <a download href={base+path+'/'+f.id}>{f.filename} ({Math.ceil(f.size/1024)} KiB)</a>
      <button disabled={busy} className="plain" onClick={()=>{
        if(confirm('Delete this saved attachment?')) refresh(()=>request(path+'/'+f.id,AbortSignal.timeout(30000),undefined,'DELETE'))
      }}>Remove</button>
    </div>)}
  </details>
}
