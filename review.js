const profiles={
 '500':['Student','Confirmation of Enrolment code','Policy number'],
 '600':['Visitor','Purpose of visit','Name of host'],
 '485':['Temporary Graduate','Course name','Education provider','Policy number'],
 '482':['Skills in Demand','Name of sponsoring organisation','Nominated occupation'],
 '820':['Partner (temporary)','Sponsor family name','Sponsor given names'],
 '801':['Partner (permanent)','Sponsor family name','Sponsor given names']
}
const common=['Family name','Given names','Passport number','Email address']
function parseDraft(s,visa){
 if(!Object.hasOwn(profiles,visa)) throw Error('Select a visa.')
 const draft=JSON.parse(s)
 if(draft?.subclass!==visa) throw Error('Draft subclass must match the selected visa.')
 const keys=common.concat(profiles[visa].slice(1))
 const data=draft.fields
 if(!data||Array.isArray(data)||typeof data!=='object'||!Object.keys(data).length||Object.entries(data).some(([k,v])=>!keys.includes(k)||typeof v!=='string'||!v.trim()||v.length>200||/[\r\n]/.test(v))) throw Error('Use a nonempty JSON object with supported fields and single-line text values.')
 return data
}
function scan(data,write){
 if(location.protocol!=='https:'||location.hostname!=='online.immi.gov.au') throw Error('Open the ImmiAccount application page first.')
 return Object.entries(data).map(([key,value])=>{
 const matches=[...document.querySelectorAll('input')].filter(i=>i.getClientRects().length&&[...(i.labels||[])].some(l=>l.innerText.replace(/\s+/g,' ').replace(/[ *:]+$/,'').trim().toLowerCase()===key.toLowerCase()))
 const i=matches[0]
 if(matches.length!==1||!['text','email'].includes(i.type)||i.matches(':disabled')||i.readOnly||i.value||i.maxLength>=0&&value.length>i.maxLength)return [key,'Skipped — check label, duplicates or existing value']
 if(!write)return [key,'Ready']
 i.value=value
 if(!i.validity.valid){i.value='';return [key,'Invalid']}
 for(const e of ['input','change'])i.dispatchEvent(new Event(e,{bubbles:true}))
 return [key,i.isConnected&&i.value===value?'Entered — verify on page':'Check manually']
 })
}
if(typeof module!=='undefined')module.exports={parseDraft,scan,profiles}
else{
 const el=s=>document.querySelector(s), box=el('div'),fill=el('#fill'),status=el('#status')
 const reset=()=>{box.replaceChildren();fill.hidden=true;status.textContent=''}
 const visa=el('select')
 for(const [id,[name]] of Object.entries(profiles)) visa.add(new Option(id+' · '+name,id))
 let revision=0
 const clear=()=>{revision++;reset()}
 visa.onchange=()=>{
   clear()
   el('textarea').value=''
   el('small').textContent='Supported labels · '+common.concat(profiles[visa.value].slice(1)).join(', ')
   el('textarea').placeholder=JSON.stringify({subclass:visa.value,fields:{'Family name':'EXAMPLE'}})
 }
 visa.value='500'
 visa.onchange()
 el('textarea').oninput=clear
 el('#preview').onclick=async()=>{
 reset()
 try{
 const request=++revision
 const data=parseDraft(el('textarea').value,visa.value)
 const [tab]=await chrome.tabs.query({active:true,currentWindow:true})
 const run=async(target,d,w)=>{
 const [result]=await chrome.scripting.executeScript({target,func:scan,args:[d,w]})
 if(!result?.result)throw Error('Cannot inspect this page. Check the ImmiAccount tab.')
 return result}
 const r=await run({tabId:tab.id},data,false)
 if(request!==revision)return
 reset()
 for(const [k,state] of r.result){
 const l=document.createElement('label'),c=document.createElement('input')
 c.type='checkbox';c.value=k;c.disabled=state!=='Ready'
 l.append(c,k+' · '+data[k]+' · '+state);box.append(l)}
 fill.hidden=false
 fill.onclick=async()=>{
 const selected=[...box.querySelectorAll(':checked')].map(c=>[c.value,data[c.value]])
 if(!selected.length)return
 reset()
 try{const out=await run({tabId:tab.id,documentIds:[r.documentId]},Object.fromEntries(selected),true)
 status.textContent=out.result.map(row=>row.join(' · ')).join('\n')}
 catch{status.textContent='Page changed or inaccessible. Check the form before retrying.'}
 }
 }catch(e){status.textContent=e.message}
 }
}
