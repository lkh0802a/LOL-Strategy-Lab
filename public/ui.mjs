export const $=id=>document.getElementById(id);
export function el(tag,text,cls){const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;}
export function table(headers,rows){const wrap=el('div',null,'scroll'),t=el('table'),head=el('thead'),tr=el('tr');for(const h of headers)tr.append(el('th',h));head.append(tr);t.append(head);const body=el('tbody');for(const row of rows){const tr=el('tr');for(const cell of row)tr.append(el('td',cell??'—'));body.append(tr);}t.append(body);wrap.append(t);return wrap;}
export function handle(fn,target='status'){return async e=>{e?.preventDefault();$(target).textContent='';try{await fn();}catch(err){$(target).textContent=err.message;}};}
