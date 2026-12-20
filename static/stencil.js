const $ = id => document.getElementById(id);
const canvas = $('canvas'), viewport = $('viewport'), modal = $('modal');
const storageKey = $('local').dataset.key;
const help = 'Drag a title to move a table. Click Edit to change columns. Click two rows to connect them, or a line to remove it.';
const W = 320, H = 42, R = 34;
const empty = () => ({tables:[], links:[]});
const uid = () => crypto.randomUUID();
const column = (name='id', type='INT', key='PK') => ({id:uid(),name,type,key});
const height = t => H + t.columns.length*R;
let model = empty(), selected, editing, drag;
const historyStack = [];

function persist() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(model));
    $('local').textContent = 'Saved in this browser';
  } catch {
    $('local').textContent = 'Storage unavailable. Use Save JSON.';
  }
}
function change(fn) {
  historyStack.push(JSON.stringify(model));
  if (historyStack.length > 40) historyStack.shift();
  fn();
  selected = null;
  draw();
  persist();
}
$('undo').onclick = () => {
  if (!historyStack.length) return;
  model = JSON.parse(historyStack.pop());
  selected = null;
  draw();
  persist();
};
function node(parent, tag, attrs, text) {
  const n = document.createElementNS(canvas.namespaceURI,tag);
  for (const [key,value] of Object.entries(attrs)) n.setAttribute(key,value);
  if (text !== undefined) n.textContent = text;
  parent.append(n);
  return n;
}
function label(parent,x,y,value,fill,width,weight=400) {
  const attrs = {x,y,fill,'font-weight':weight};
  if (value.length*8 > width) Object.assign(attrs,{textLength:width,lengthAdjust:'spacingAndGlyphs'});
  node(parent,'text',attrs,value);
}
function ports() {
  const map = new Map();
  for (const t of model.tables) t.columns.forEach((c,i) => map.set(c.id,{t,c,y:t.y+H+i*R+R/2}));
  return map;
}
function draw() {
  canvas.replaceChildren();
  $('undo').disabled = !historyStack.length;
  $('instructions').textContent = selected ? 'Select another column to connect. Press Escape to cancel.' : help;
  const points = ports();
  model.links.forEach(([from,to],i) => {
    const a = points.get(from), b = points.get(to);
    const left = a.t.x <= b.t.x;
    const facing = Math.abs(a.t.x-b.t.x) > W+20;
    const rightSide = Math.max(a.t.x,b.t.x)+W+40 < 2400;
    const x1 = a.t.x + ((facing ? left : rightSide) ? W : 0);
    const x2 = b.t.x + ((facing ? !left : rightSide) ? W : 0);
    const mid = facing ? (x1+x2)/2 : rightSide ? Math.max(x1,x2)+28 : Math.min(x1,x2)-28;
    const d = 'M'+x1+' '+a.y+' H'+mid+' V'+b.y+' H'+x2;
    node(canvas,'path',{d,fill:'none',stroke:'#6254d7','stroke-width':4,'data-line':i});
    for (const [cx,cy] of [[x1,a.y],[x2,b.y]]) node(canvas,'circle',{cx,cy,r:5,fill:'#6254d7'});
  });
  for (const t of model.tables) {
    const g = node(canvas,'g',{transform:'translate('+t.x+' '+t.y+')'});
    node(g,'rect',{width:W,height:height(t),fill:'white',stroke:'#c2cadd',rx:7});
    const head = node(g,'g',{'data-drag':t.id});
    node(head,'rect',{width:W,height:H,rx:6,fill:'#243455'});
    label(head,13,26,t.name,'white',240,700);
    const edit = node(g,'g',{'data-edit':t.id});
    node(edit,'rect',{x:263,y:6,width:50,height:30,rx:5,fill:'#455880'});
    label(edit,276,26,'Edit','white',35);
    t.columns.forEach((c,i) => {
      const row = node(g,'g',{'data-port':c.id,transform:'translate(0 '+(H+i*R)+')'});
      node(row,'rect',{x:1,width:W-2,height:R-1,fill:c.id===selected?'#ddd9ff':i%2?'#f2f5fa':'#fff'});
      label(row,10,22,c.key,'#5240c1',43,700);
      label(row,58,22,c.name,'#162840',144);
      label(row,210,22,c.type,'#556880',100);
    });
  }
}
function bound(t,x,y) {
  t.x = Math.max(0, Math.min(2400-W,x));
  t.y = Math.max(0, Math.min(1600-height(t),y));
}
canvas.onpointerdown = e => {
  const head = e.target.closest('[data-drag]');
  if (!head || e.button !== 0) return;
  const t = model.tables.find(t => t.id===head.dataset.drag);
  drag = {t,x:t.x,y:t.y,startX:e.clientX,startY:e.clientY};
  canvas.setPointerCapture(e.pointerId);
};
canvas.onpointermove = e => {
  if (!drag) return;
  bound(drag.t,drag.x+e.clientX-drag.startX,drag.y+e.clientY-drag.startY);
  draw();
};
canvas.onlostpointercapture = () => {
  if (!drag) return;
  const {t,x,y} = drag, end = [t.x,t.y];
  drag = null;
  bound(t,x,y);
  change(() => bound(t,...end));
};
canvas.onclick = e => {
  const target = e.target.closest('[data-edit],[data-port],[data-line]');
  if (!target) return;
  const {edit,port,line} = target.dataset;
  if (edit) return properties(model.tables.find(t => t.id===edit));
  if (line !== undefined) return change(() => model.links.splice(Number(line),1));
  if (!selected || selected === port) {
    selected = selected ? null : port;
    draw();
  } else if (!model.links.some(pair => pair.includes(port) && pair.includes(selected))) {
    change(() => model.links.push([selected,port]));
  } else { selected=null; draw(); }
};
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') { selected=null; draw(); }
});
function addField(c) {
  if ($('columns').childElementCount >= 40) return alert('Maximum 40 columns per table.');
  const field = document.createElement('div');
  field.className = 'field';
  field.dataset.id = c.id;
  field.innerHTML = '<input required maxlength="32" aria-label="Column name"><input required maxlength="24" aria-label="Data type"><select aria-label="Key"><option value="">None</option><option>PK</option><option>FK</option><option>PK/FK</option></select><button type="button" aria-label="Remove column">×</button>';
  [c.name,c.type,c.key].forEach((v,i) => field.children[i].value = v);
  field.lastChild.onclick = () => field.remove();
  $('columns').append(field);
}
function properties(t) {
  editing = t;
  $('name').value = t?.name || '';
  $('columns').replaceChildren();
  (t?.columns || [column()]).forEach(addField);
  $('remove').hidden = !t;
  modal.showModal();
  $('name').focus();
}
$('new').onclick = () => properties(null);
$('column').onclick = () => addField(column('','TEXT',''));
$('cancel').onclick = () => modal.close();
function prune() {
  const map = ports();
  model.links = model.links.filter(pair => pair.every(id => map.has(id)));
}
$('remove').onclick = () => {
  change(() => { model.tables = model.tables.filter(t => t!==editing); prune(); });
  modal.close();
};
$('tableForm').onsubmit = e => {
  e.preventDefault();
  const name = $('name').value.trim();
  const columns = Array.from($('columns').children, field => {
    const [name,type,key] = Array.from(field.children,el => el.value.trim());
    return {id:field.dataset.id,name,type,key};
  });
  if (!name || !columns.length || columns.some(c => !c.name || !c.type)) return alert('Enter a table name and at least one complete column.');
  if (model.tables.some(t => t!==editing && t.name===name) || new Set(columns.map(c=>c.name)).size!==columns.length)
    return alert('Use distinct table and column names.');
  change(() => {
    const t = editing || {id:uid()};
    Object.assign(t,{name,columns});
    if (!editing) {
      const n = model.tables.length;
      bound(t,viewport.scrollLeft+24+(n%2)*404,viewport.scrollTop+24+Math.floor(n/2)%5*190);
      model.tables.push(t);
    } else bound(t,t.x,t.y);
    prune();
  });
  modal.close();
};
function example() {
  const customers = {id:uid(),name:'customers',x:30,y:48,columns:[column(),column('name','VARCHAR(80)',''),column('email','TEXT','')]};
  const orders = {id:uid(),name:'orders',x:460,y:110,columns:[column(),column('customer_id','INT','FK'),column('total','DECIMAL(10,2)','')]};
  return {tables:[customers,orders],links:[[customers.columns[0].id,orders.columns[1].id]]};
}
$('sample').onclick = () => change(() => { model=example(); });
$('clear').onclick = () => change(() => { model=empty(); });
function download(content,type,ext) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([content],{type}));
  a.download = 'schema.'+ext;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href),30000);
}
$('saveJson').onclick = () => download(JSON.stringify(model,null,2),'application/json','json');
$('export').onclick = () => {
  selected=null; draw();
  const copy = canvas.cloneNode(true);
  copy.querySelectorAll('[data-edit]').forEach(el => el.remove());
  const box = canvas.getBBox();
  copy.setAttribute('viewBox',[box.x-20,box.y-20,box.width+40,box.height+40].join(' '));
  copy.setAttribute('width',box.width+40);
  copy.setAttribute('height',box.height+40);
  download(new XMLSerializer().serializeToString(copy),'image/svg+xml','svg');
};
function parse(text) {
  const data = JSON.parse(text);
  const ids = new Set(), fields = new Set();
  function check(ok) { if (!ok) throw Error('Invalid schema'); }
  function unique(id) {
    check(typeof id==='string' && /^[a-z0-9-]{1,64}$/i.test(id) && !ids.has(id));
    ids.add(id);
  }
  const valid = (s,max) => typeof s==='string' && s.trim() && s.length<=max;
  check(Array.isArray(data.tables) && Array.isArray(data.links));
  for (const t of data.tables) {
    unique(t.id);
    check(valid(t.name,32) && Number.isFinite(t.x) && Number.isFinite(t.y));
    check(Array.isArray(t.columns) && t.columns.length && t.columns.length<=40);
    bound(t,t.x,t.y);
    for (const c of t.columns) {
      unique(c.id); fields.add(c.id);
      check(valid(c.name,32) && valid(c.type,24) && ['','PK','FK','PK/FK'].includes(c.key));
    }
  }
  for (const pair of data.links) check(Array.isArray(pair) && pair.length===2 && pair.every(id=>fields.has(id)));
  return data;
}
$('open').onclick = () => $('json').click();
$('json').onchange = async e => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    if (file.size>5000000) throw Error();
    const data = parse(await file.text());
    change(() => { model=data; });
  } catch { alert('Choose a Way2Plot schema JSON file under 5 MB.'); }
};
try {
  const saved = localStorage.getItem(storageKey);
  model = saved ? parse(saved) : example();
} catch { $('local').textContent='Cannot load local draft. Use Open JSON.'; }
draw();
