const assert=require('node:assert/strict')
const {parseDraft,profiles,scan}=require('./review')
for(const [id,[name,...labels]] of Object.entries(profiles)){
 for(const label of labels){
  const fields={[label]:'EXAMPLE'}
  const json=JSON.stringify({subclass:id,fields})
  assert.deepEqual(parseDraft(json,id),fields)
  assert.throws(()=>parseDraft(json,id==='500'?'600':'500'))
  global.location=new URL('https://online.immi.gov.au/')
  const input={getClientRects:()=>[1],labels:[{innerText:label}],type:'text',matches:()=>false,value:'',validity:{valid:true},dispatchEvent(){},isConnected:true}
  global.document={querySelectorAll:()=>[input]}
  scan(fields,false)
  assert.equal(input.value,'')
  scan(fields,true)
  assert.equal(input.value,'EXAMPLE')
  scan({[label]:'OTHER'},true)
  assert.equal(input.value,'EXAMPLE')
 }
 console.log(id,name,'passed')
}
assert.throws(()=>parseDraft('{"subclass":"600","fields":{"Policy number":"123"}}','600'))
