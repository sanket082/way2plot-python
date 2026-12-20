const el = id => document.getElementById(id);
const fields = ['kind','title','x','y','color'];
const sample = {kind:'Line', title:'Monthly orders', x:'Month', y:'Orders', color:'#5146df',
  rows:[['Jan',145],['Feb',218],['Mar',182],['Apr',305],['May',272],['Jun',390]]};
let id = location.pathname.startsWith('/edit/') ? Number(location.pathname.split('/').pop()) : null;
let timer, version = 0, previewURL;
function message(text) { el('status').textContent = text; }
function add(label='', value='') {
  const row = document.createElement('div');
  row.className = 'row';
  row.innerHTML = '<input aria-label="Label or X" maxlength="40" placeholder="Label"><input aria-label="Value" type="number" step="any" placeholder="Value"><button aria-label="Remove row">×</button>';
  row.children[0].value = label;
  row.children[1].value = value;
  row.lastChild.onclick = () => { row.remove(); refresh(); };
  el('rows').append(row);
}
function load(data) {
  for (const f of fields) el(f).value = data[f];
  el('rows').replaceChildren();
  data.rows.forEach(row => add(...row));
  refresh();
}
function read() {
  const data = Object.fromEntries(fields.map(f => [f, el(f).value]));
  data.rows = Array.from(el('rows').children, r => [r.children[0].value,r.children[1].value]);
  return data;
}
async function send(action) {
  const response = await fetch('/plot/' + action, {method:'POST',
    headers:{'Content-Type':'application/json','X-CSRFToken':document.querySelector('meta[name=csrf]').content},
    body:JSON.stringify({...read(),id})});
  if (!response.ok) throw Error(response.status === 400 ? 'Check values and row limits, or reload if your session expired.' : 'Request failed. Check your sign-in and try again.');
  return action === 'save' ? response.json() : URL.createObjectURL(await response.blob());
}
function refresh() {
  const current = ++version;
  const type = el('kind').value;
  el('axes').hidden = type === 'Pie';
  el('hint').textContent = type === 'Scatter' ? 'Numeric X and Y · up to 200 rows' :
    type === 'Pie' ? 'Label and nonnegative value · up to 20 rows' : 'Label and value · up to 200 rows';
  message('Updating…');
  clearTimeout(timer);
  timer = setTimeout(async () => {
    try {
      const url = await send('png');
      if (current !== version) return URL.revokeObjectURL(url);
      if (previewURL) URL.revokeObjectURL(previewURL);
      el('image').src = previewURL = url;
      el('image').hidden = false;
      message(el('rows').childElementCount + ' rows · Live preview');
    } catch (error) {
      if (current === version) { el('image').hidden = true; message(error.message); }
    }
  }, 280);
}
document.querySelector('.layout').addEventListener('input', e => { if (e.target.id !== 'file') refresh(); });
el('add').onclick = () => { add(); el('rows').lastChild.firstChild.focus(); refresh(); };
el('sample').onclick = () => load(el("kind").value === "Scatter" ? {...sample,kind:"Scatter",rows:sample.rows.map((r,i) => [i+1,r[1]])} : {...sample,kind:el("kind").value});
document.querySelectorAll('[data-format]').forEach(button => button.onclick = async () => {
  try {
    const link = document.createElement('a');
    link.href = await send(button.dataset.format);
    link.download = 'way2plot.' + button.dataset.format;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  } catch (error) { message(error.message); }
});
if (el('save')) el('save').onclick = async () => {
  el('save').disabled = true;
  try {
    id = (await send('save')).id;
    history.replaceState(null,'','/edit/'+id);
    message('Saved to My charts');
  } catch (error) { message(error.message); }
  finally { el('save').disabled = false; }
};
el('import').onclick = () => el('file').click();
el('file').onchange = async event => {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  if (file.size > 100000) return message('Choose a CSV under 100 KB.');
  const rows = (await file.text()).trim().split(/\r?\n/).map(line => line.split(',').map(s => s.trim()));
  if (rows.length > 1 && !Number.isFinite(Number(rows[0][1]))) rows.shift();
  if (rows.length > 200 || rows.some(r => r.length !== 2 || !r[0] || !r[1] || !Number.isFinite(Number(r[1]))))
    return message('Use two simple columns, label and number, up to 200 rows.');
  load({...read(), rows});
};
const draftKey = 'way2plot.guest';
if (!el('save')) {
  document.querySelectorAll('a[href^="/account/"]').forEach(link => {
    link.addEventListener('click', () => sessionStorage.setItem(draftKey, JSON.stringify(read())));
  });
}
const draft = sessionStorage.getItem(draftKey);
const kind = el('initial').dataset.kind;
const example = {...sample, kind};
if (kind === 'Scatter') example.rows = sample.rows.map((r,i) => [i+1,r[1]]);
const restore = !location.search && draft && JSON.parse(draft);
load(JSON.parse(el('initial').textContent) || restore || example);
sessionStorage.removeItem(draftKey);
