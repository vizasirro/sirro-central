const SUPABASE_URL="https://nndwrcwahiqlrkbedxqa.supabase.co";
const SUPABASE_KEY="sb_publishable_l4icMHnXToufRfc7Tvs1UA_22s7z7QZ";
const sb=supabase.createClient(SUPABASE_URL,SUPABASE_KEY);
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
let currentUser=null, profile=null, establishments=[], municipios=[], ecors=[], routes=[], cases=[], tramos=[], movements=[], notifications=[], users=[], emailPreferences=null;
let deferredInstallPrompt=null;
const esc=(v='')=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[c]));
const fmt=x=>x?new Date(x).toLocaleString('es-HN'):'';
async function authEmail(u){
  u=u.trim().toLowerCase();
  if(u.includes('@'))return u;
  const {data,error}=await sb.rpc('sirro_resolver_login_email',{p_username:u});
  if(error||!data)throw new Error('No se pudo resolver el nombre de usuario.');
  return data;
}
function showMsg(sel,text,type=''){const e=$(sel);if(!e)return;e.className='notice '+type;e.textContent=text;e.style.display=text?'block':'none'}
function fac(id){return establishments.find(x=>x.id===id)}
function mun(id){return municipios.find(x=>x.id===id)}
function ecor(id){return ecors.find(x=>x.id===id)}
function roleClinical(){return ['USUARIO_US','USUARIO_HOSPITAL'].includes(profile?.rol)}
function isAdmin(){return profile?.rol==='ADMIN_REGIONAL'}
function isAudit(){return ['ADMIN_REGIONAL','AUDITOR_CONSULTA'].includes(profile?.rol)}
function isGuest(){return profile?.rol==='AUDITOR_CONSULTA'}
const roleLabels={ADMIN_REGIONAL:'Administrador Regional',ECOR:'ECOR',JEFE_MUNICIPAL:'Jefe Municipal',USUARIO_US:'Usuario de Establecimiento',USUARIO_HOSPITAL:'Usuario de Hospital',AUDITOR_CONSULTA:'Auditor / Consulta'};
const roleLabel=r=>roleLabels[r]||r||'';
const scopeLabels={ESTABLECIMIENTO:'Establecimiento',MUNICIPIO:'Municipio',ECOR:'ECOR',DEPARTAMENTO:'Todo Olancho'};
const helpGuides={
  ADMIN_REGIONAL:{title:'Administrador Regional',sections:[
    ['Ingresar y revisar el estado general',['Ingrese con su usuario y contraseña.','Revise Inicio para conocer establecimientos, casos abiertos y cerrados.','Abra Monitoreo y Evaluación R/R para revisar el desempeño regional.']],
    ['Crear un usuario',['Abra Usuarios.','Complete nombre, usuario, contraseña y confirmación, identidad, correo, teléfono y cargo.','Seleccione el rol y su ECOR, municipio o establecimiento cuando corresponda.','Para Invitado/Auditor, defina el alcance y si tendrá Centro Regional de Monitoría.','Pulse Crear usuario y confirme que aparece en la lista.']],
    ['Gestionar accesos',['En Usuarios, localice la persona.','Use Activar, Ausencia, Suspender o Inactivar.','Escriba siempre el motivo; el cambio quedará en auditoría.','Para Invitado/Auditor, use Configurar acceso para cambiar alcance o Centro de Monitoría.']],
    ['Auditar',['Abra Auditoría.','Revise acción, usuario, establecimiento, cambio de estado, motivo y fecha/hora.','No borre datos para ocultar errores; repórtelos y corríjalos con trazabilidad.']]
  ]},
  ECOR:{title:'Usuario ECOR',sections:[
    ['Monitorear su ECOR',['Ingrese y abra Monitoreo.','Despliegue su ECOR para revisar tramos abiertos y respondidos.','Use Seguimiento para buscar por código o paciente y filtrar por estado.']],
    ['Gestionar una incidencia',['Identifique el establecimiento y el estado del tramo.','Coordine con el Jefe Municipal o la unidad responsable.','Si necesita crear usuarios o cambiar una asignación, solicítelo al Administrador Regional según los permisos vigentes.']]
  ]},
  JEFE_MUNICIPAL:{title:'Jefe Municipal',sections:[
    ['Revisar referencias del municipio',['Abra Seguimiento.','Busque el código de referencia o el nombre del paciente.','Revise el estado y la unidad responsable.']],
    ['Intervenir por ausencia',['Confirme que el responsable está en Ausencia temporal, Suspendido o Inactivo.','Documente el motivo de la intervención.','Realice únicamente la acción permitida para asegurar continuidad y verifique el nuevo estado.']]
  ]},
  USUARIO_US:{title:'Usuario de Establecimiento',sections:[
    ['Crear una referencia',['Abra Nueva referencia.','Compruebe que el origen mostrado sea su unidad.','Complete nombre, identidad, contacto, tipo, motivo, servicio, diagnóstico, destino y observación.','Revise los datos y pulse Registrar y enviar referencia.','Anote el código SIRRO mostrado.']],
    ['Dar seguimiento y cerrar',['Abra Seguimiento y busque el código o paciente.','Cuando aparezca Respuesta enviada, lea y confirme que corresponde al caso.','Pulse Confirmar respuesta y cerrar únicamente después de verificarla.']],
    ['Corregir un rechazo',['Localice el tramo Rechazado en Seguimiento.','Pulse Corregir y reenviar.','Seleccione destino, corrija servicio, diagnóstico u observación y escriba el motivo.','Verifique que el nuevo tramo quede enviado.']]
  ]},
  USUARIO_HOSPITAL:{title:'Usuario de Hospital',sections:[
    ['Recibir una referencia',['Abra Recibidas.','Revise paciente, origen, destino y código.','Seleccione Recibir ambulatorio o Recibir hospitalizado según corresponda.','Si debe rechazarla, pulse Rechazar y escriba el motivo obligatorio.']],
    ['Evaluar y responder',['Para atención ambulatoria, pulse Marcar evaluada y registre la observación.','Pulse Enviar respuesta y escriba la respuesta o contrarreferencia.','Si proviene de una cadena secundaria, elija respuesta directa al originador o respuesta por la cadena.']],
    ['Hacer referencia secundaria',['Abra la referencia recibida en atención.','Pulse Referencia secundaria.','Seleccione únicamente un destino autorizado.','Escriba la justificación clínica y confirme el nuevo estado en Seguimiento.']]
  ]},
  AUDITOR_CONSULTA:{title:'Invitado / Auditor de consulta',sections:[
    ['Consultar información',['Ingrese y revise Inicio dentro del alcance autorizado: establecimiento, municipio, ECOR o departamento.','Use Seguimiento para buscar y filtrar referencias visibles.','Abra Evaluación R/R para revisar resultados hospitalarios.']],
    ['Usar el Centro de Monitoría',['Abra Monitoreo solo si el Administrador Regional habilitó este permiso.','Revise pendientes y respuestas sin modificar datos.','Reporte inconsistencias al responsable; este perfil es únicamente de consulta.']],
    ['Revisar auditoría',['Abra Auditoría.','Consulte quién realizó cada acción, cuándo, dónde y con qué motivo.','No intente crear, cambiar o cerrar referencias.']]
  ]}
};

const isStandalone=()=>window.matchMedia('(display-mode: standalone)').matches||window.navigator.standalone===true;
function updateInstallButton(){
  if(isStandalone()){
    $('#installBtn').classList.add('hidden');
    $('#installHelp').textContent='SIRRO ya está instalado en este dispositivo.';
  }
}
async function installSirro(){
  if(isStandalone())return updateInstallButton();
  if(deferredInstallPrompt){
    deferredInstallPrompt.prompt();
    const {outcome}=await deferredInstallPrompt.userChoice;
    deferredInstallPrompt=null;
    if(outcome==='accepted')updateInstallButton();
    return;
  }
  const ios=/iphone|ipad|ipod/i.test(navigator.userAgent);
  if(ios){
    alert('Para instalar SIRRO en iPhone o iPad: abra esta página en Safari, toque el botón Compartir y seleccione “Añadir a pantalla de inicio”.');
  }else{
    alert('Abra el menú del navegador y seleccione “Instalar aplicación” o “Añadir a pantalla de inicio”.');
  }
}
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();deferredInstallPrompt=e;updateInstallButton()});
window.addEventListener('appinstalled',()=>{deferredInstallPrompt=null;updateInstallButton()});

async function login(){
  showMsg('#loginMsg','Ingresando…');
  const u=$('#loginUser').value.trim(), p=$('#loginPass').value;
  if(!u||!p)return showMsg('#loginMsg','Escriba usuario y contraseña.','error');
  let email;
  try{email=await authEmail(u)}catch{return showMsg('#loginMsg','No se pudo validar el usuario. Intente nuevamente.','error')}
  const {data,error}=await sb.auth.signInWithPassword({email,password:p});
  if(error)return showMsg('#loginMsg','Usuario o contraseña incorrectos.','error');
  await enter(data.user);
}
async function enter(user){
  currentUser=user;
  const {data,error}=await sb.from('perfiles').select('*').eq('id',user.id).maybeSingle();
  if(error||!data){await sb.auth.signOut();return showMsg('#loginMsg','El usuario no tiene perfil SIRRO.','error')}
  profile=data;
  if(profile.estado!=='ACTIVO'){await sb.auth.signOut();return showMsg('#loginMsg','Usuario no activo: '+profile.estado,'error')}
  $('#loginView').classList.add('hidden'); $('#forgotPasswordView').classList.add('hidden'); $('#updatePasswordView').classList.add('hidden'); $('#appView').classList.remove('hidden'); $('#logoutBtn').classList.remove('hidden'); $('#helpBtn').classList.remove('hidden');
  $('#userName').textContent=profile.nombre_completo;
  $('#userMeta').textContent=[roleLabel(profile.rol),profile.cargo_funcion].filter(Boolean).join(' · ');
  await loadCatalogs(); configureTabs(); await refreshAll();
}
function showForgotPassword(){
  $('#loginView').classList.add('hidden'); $('#forgotPasswordView').classList.remove('hidden'); $('#recoveryUser').value=$('#loginUser').value.trim(); showMsg('#recoveryMsg','');
}
function showLogin(){
  $('#forgotPasswordView').classList.add('hidden'); $('#updatePasswordView').classList.add('hidden'); $('#loginView').classList.remove('hidden');
}
async function sendRecovery(){
  const user=$('#recoveryUser').value.trim(); if(!user)return showMsg('#recoveryMsg','Escriba su usuario o correo.','error');
  showMsg('#recoveryMsg','Procesando solicitud…');
  try{
    const email=await authEmail(user);
    await sb.auth.resetPasswordForEmail(email,{redirectTo:location.origin+location.pathname});
  }catch{}
  showMsg('#recoveryMsg','Si la cuenta existe y tiene correo habilitado, recibirá un enlace de recuperación. Revise también correo no deseado.','ok');
}
function showPasswordRecovery(){
  $('#loginView').classList.add('hidden'); $('#forgotPasswordView').classList.add('hidden'); $('#appView').classList.add('hidden'); $('#helpView').classList.add('hidden'); $('#updatePasswordView').classList.remove('hidden');
}
async function updateRecoveredPassword(){
  const p=$('#recoveryPassword').value, c=$('#recoveryPasswordConfirm').value;
  if(!(p.length>=12&&/[a-z]/.test(p)&&/[A-Z]/.test(p)&&/[0-9]/.test(p)&&/[^A-Za-z0-9]/.test(p)))return showMsg('#updatePasswordMsg','La contraseña debe tener al menos 12 caracteres e incluir mayúscula, minúscula, número y símbolo.','error');
  if(p!==c)return showMsg('#updatePasswordMsg','Las contraseñas no coinciden.','error');
  const {error}=await sb.auth.updateUser({password:p});
  if(error)return showMsg('#updatePasswordMsg','No se pudo actualizar la contraseña. Solicite un nuevo enlace.','error');
  showMsg('#updatePasswordMsg','Contraseña actualizada correctamente. Ya puede ingresar.','ok');
  await sb.auth.signOut(); setTimeout(showLogin,1200);
}
function showHelp(){
  const guide=helpGuides[profile?.rol]||helpGuides.AUDITOR_CONSULTA;
  $('#appView').classList.add('hidden'); $('#helpView').classList.remove('hidden'); $('#helpRole').textContent='Guía para: '+guide.title;
  $('#helpContent').innerHTML=guide.sections.map(([title,steps])=>`<section><h3>${esc(title)}</h3><ol>${steps.map(step=>`<li>${esc(step)}</li>`).join('')}</ol></section>`).join('');
  window.scrollTo({top:0,behavior:'smooth'});
}
function closeHelp(){ $('#helpView').classList.add('hidden'); $('#appView').classList.remove('hidden'); }
async function loadCatalogs(){
  let r=await sb.from('establecimientos').select('*').eq('activo',true).order('nombre'); establishments=r.data||[];
  r=await sb.from('municipios').select('*').eq('activo',true).order('nombre'); municipios=r.data||[];
  r=await sb.from('ecor').select('*').eq('activo',true).order('nombre'); ecors=r.data||[];
  r=await sb.from('rutas_referencia').select('*').eq('activo',true); routes=r.data||[];
  const o=fac(profile.establecimiento_id);
  $('#originBox').innerHTML=o?`<strong>Origen:</strong> ${esc(o.nombre)} · RUPS ${esc(o.codigo_rups)}${mun(o.municipio_id)?' · '+esc(mun(o.municipio_id).nombre):''}`:'';
  fillDestinations(); fillUserCatalogs();
}
function configureTabs(){
  $('button[data-tab="nueva"]').classList.toggle('hidden',!roleClinical()||!profile.establecimiento_id);
  $('button[data-tab="recibidas"]').classList.toggle('hidden',!roleClinical()||!profile.establecimiento_id);
  $('button[data-tab="usuarios"]').classList.toggle('hidden',!isAdmin());
  $('button[data-tab="auditoria"]').classList.toggle('hidden',!isAudit());
  $('button[data-tab="evaluacion"]').classList.toggle('hidden',!isAudit());
  $('button[data-tab="monitoreo"]').classList.toggle('hidden',isGuest()&&!profile.permiso_centro_monitoria);
}
function fillDestinations(){
  const sel=$('#destFacility'); if(!sel)return;
  const t=$('#refType').value;
  let rr=routes.filter(r=>r.establecimiento_origen_id===profile.establecimiento_id && (t==='URGENTE'?r.permite_urgente:r.permite_no_urgente));
  let list=rr.map(r=>fac(r.establecimiento_destino_id)).filter(Boolean);
  const uniq=[...new Map(list.map(x=>[x.id,x])).values()];
  sel.innerHTML='<option value="">Seleccione</option>'+uniq.map(x=>`<option value="${x.id}">${esc(x.nombre)} · RUPS ${esc(x.codigo_rups)}</option>`).join('');
  if(!uniq.length) sel.innerHTML='<option value="">No hay ruta autorizada para este tipo</option>';
}
async function refreshAll(){
  await Promise.all([loadCases(),loadTramos(),loadMovements(),loadNotifications(),loadEmailPreferences(),loadUsers(),loadAudit()]);
  renderStats(); renderReceived(); renderTracking(); renderMonitoring(); renderEvaluation(); renderNotifications(); renderUsers();
  sb.functions.invoke('sirro-send-maternal-alerts').catch(()=>{});\n  if(emailPreferences?.correo_activo) sb.functions.invoke('sirro-send-email-notifications').catch(()=>{});
}
async function fetchAll(table,order='creado_en'){
  const pageSize=1000, rows=[];
  for(let from=0;;from+=pageSize){
    const {data,error}=await sb.from(table).select('*').order(order,{ascending:false}).range(from,from+pageSize-1);
    if(error)throw error;
    rows.push(...(data||[]));
    if(!data||data.length<pageSize)break;
  }
  return rows;
}
async function loadCases(){
  try{cases=await fetchAll('casos_referencia')}catch{cases=[]}
}
async function loadTramos(){
  try{tramos=await fetchAll('tramos_referencia')}catch{tramos=[]}
}
async function loadMovements(){try{movements=await fetchAll('movimientos_referencia')}catch{movements=[]}}
async function loadNotifications(){try{notifications=await fetchAll('notificaciones','creada_en')}catch{notifications=[]}}
async function loadEmailPreferences(){
  const {data,error}=await sb.rpc('sirro_mis_preferencias_email');
  if(error){emailPreferences=null;return}
  emailPreferences=Array.isArray(data)?data[0]:data;
}
async function loadUsers(){
  if(!isAdmin())return users=[];
  const {data}=await sb.from('perfiles').select('*').order('nombre_completo'); users=data||[];
}
function auditActionLabel(a){
  const key=(a.tabla||'')+'|'+(a.accion||'')+'|'+(a.estado_anterior||'')+'|'+(a.estado_nuevo||'');
  const labels={
    'casos_referencia|INSERT||ABIERTO':'Referencia creada',
    'tramos_referencia|INSERT||CREADO':'Tramo creado',
    'tramos_referencia|UPDATE|CREADO|ENVIADO':'Referencia enviada',
    'tramos_referencia|UPDATE|ENVIADO|EN_ATENCION':'Recepción ambulatoria',
    'tramos_referencia|UPDATE|ENVIADO|HOSPITALIZADO':'Recepción hospitalaria',
    'tramos_referencia|UPDATE|EN_ATENCION|RESPUESTA_ENVIADA':'Respuesta enviada',
    'tramos_referencia|UPDATE|HOSPITALIZADO|RESPUESTA_ENVIADA':'Alta y respuesta enviada',
    'tramos_referencia|UPDATE|RESPUESTA_ENVIADA|CERRADO':'Respuesta confirmada y tramo cerrado',
    'casos_referencia|UPDATE|EN_PROCESO|CERRADO':'Caso cerrado'
  };
  return labels[key]||({'INSERT':'Registro creado','UPDATE':'Registro actualizado','DELETE':'Registro eliminado'}[a.accion]||a.accion||'Acción');
}
async function loadAudit(){
  if(!isAudit())return $('#auditList').innerHTML='';
  const {data,error}=await sb.rpc('sirro_auditoria_legible');
  if(error)return $('#auditList').innerHTML='<p class="muted">No se pudo cargar la auditoría.</p>';
  $('#auditList').innerHTML=(data||[]).map(a=>{
    const state=a.estado_anterior||a.estado_nuevo
      ?`<br><span>Estado: ${esc(a.estado_anterior||'—')} → ${esc(a.estado_nuevo||'—')}</span>`:'';
    const user=[a.usuario_nombre,a.usuario_rol].filter(Boolean).map(esc).join(' · ');
    const place=a.establecimiento_nombre?` · ${esc(a.establecimiento_nombre)}`:'';
    const reason=a.motivo?`<br><span>Motivo: ${esc(a.motivo)}</span>`:'';
    return `<div class="item"><strong>${esc(auditActionLabel(a))}</strong>${a.codigo_referencia?` · ${esc(a.codigo_referencia)}`:''}<br><span>Usuario: ${user||'Usuario del sistema'}${place}</span>${state}${reason}<br><small>${fmt(a.fecha_hora)}</small></div>`;
  }).join('')||'<p class="muted">Sin registros.</p>';
}
function renderStats(){
  let visibleEstablishments=establishments.filter(e=>!String(e.codigo_rups||'').startsWith('EXT-'));
  if(isGuest()){
    const scope=profile.alcance_consulta||'DEPARTAMENTO';
    if(scope==='ECOR')visibleEstablishments=visibleEstablishments.filter(e=>e.ecor_id===profile.ecor_id);
    if(scope==='MUNICIPIO')visibleEstablishments=visibleEstablishments.filter(e=>e.municipio_id===profile.municipio_id);
    if(scope==='ESTABLECIMIENTO')visibleEstablishments=visibleEstablishments.filter(e=>e.id===profile.establecimiento_id);
  }
  $('#statEst').textContent=visibleEstablishments.length;
  $('#statCasos').textContent=cases.length;
  $('#statAbiertos').textContent=cases.filter(x=>['ABIERTO','EN_PROCESO'].includes(x.estado_actual)).length;
  $('#statCerrados').textContent=cases.filter(x=>String(x.estado_actual).startsWith('CERRADO')).length;
}
function caseOf(id){return cases.find(c=>c.id===id)}
function tramoItem(t,withActions=true){
  const c=caseOf(t.caso_id), o=fac(t.establecimiento_origen_id), d=fac(t.establecimiento_destino_id);
  const buttons=[];
  if(withActions && profile.establecimiento_id===t.establecimiento_destino_id && t.estado_actual==='ENVIADO'){
    buttons.push(`<button onclick="receiveTramo('${t.id}','AMBULATORIO')">Recibir ambulatorio</button>`,`<button onclick="receiveTramo('${t.id}','HOSPITALIZADO')">Recibir hospitalizado</button>`,`<button class="danger" onclick="rejectTramo('${t.id}')">Rechazar</button>`);
  }
  if(withActions && profile.establecimiento_id===t.establecimiento_destino_id && t.estado_actual==='EN_ATENCION'){
    buttons.push(`<button onclick="evaluateTramo('${t.id}')">Marcar evaluada</button>`);
  }
  if(withActions && profile.establecimiento_id===t.establecimiento_destino_id && ['EVALUADO','HOSPITALIZADO'].includes(t.estado_actual)){
    buttons.push(`<button onclick="answerTramo('${t.id}')">Enviar respuesta</button>`);
    if(profile.rol==='USUARIO_HOSPITAL')buttons.push(`<button class="ghost" onclick="secondaryTramo('${t.id}')">Referencia secundaria</button>`);
  }
  if(withActions && profile.establecimiento_id===t.establecimiento_origen_id && t.estado_actual==='RESPUESTA_ENVIADA'){
    buttons.push(`<button onclick="closeTramo('${t.id}')">Confirmar respuesta y cerrar</button>`);
  }
  if(withActions && profile.establecimiento_id===t.establecimiento_origen_id && t.estado_actual==='RECHAZADO'){
    buttons.push(`<button onclick="reorientTramo('${t.id}')">Corregir y reenviar</button>`);
  }
  return `<div class="item"><div class="row"><div><strong>${esc(c?.codigo_visible||'')}</strong> · ${esc(c?.paciente_nombre||'')}<br><small>${esc(o?.nombre||'')} → ${esc(d?.nombre||'')} · Tramo ${t.numero_tramo} · ${fmt(t.creado_en)}</small></div><span class="badge">${esc(t.estado_actual)}</span></div>${buttons.length?`<div class="actions">${buttons.join('')}</div>`:''}</div>`;
}
function renderReceived(){
  if(!roleClinical())return;
  const rows=tramos.filter(t=>t.establecimiento_destino_id===profile.establecimiento_id && ['ENVIADO','EN_ATENCION','EVALUADO','HOSPITALIZADO'].includes(t.estado_actual));
  $('#receivedList').innerHTML=rows.map(t=>tramoItem(t,true)).join('')||'<p class="muted">No hay referencias pendientes.</p>';
}
function renderTracking(){
  const statuses=[...new Set(tramos.map(t=>t.estado_actual))].sort();
  const sf=$('#statusFilter'), old=sf.value;
  sf.innerHTML='<option value="">Todos los estados</option>'+statuses.map(s=>`<option>${esc(s)}</option>`).join(''); sf.value=old;
  const q=$('#searchRef').value.trim().toLowerCase(), st=sf.value;
  let rows=tramos;
  if(st)rows=rows.filter(t=>t.estado_actual===st);
  if(q)rows=rows.filter(t=>{const c=caseOf(t.caso_id);return [c?.codigo_visible,c?.paciente_nombre,c?.paciente_identidad].some(v=>String(v||'').toLowerCase().includes(q))});
  $('#trackingList').innerHTML=rows.map(t=>tramoItem(t,true)).join('')||'<p class="muted">Sin resultados.</p>';
}
function renderMonitoring(){
  const groups=new Map();
  for(const t of tramos){const o=fac(t.establecimiento_origen_id);if(!o)continue;const name=ecor(o.ecor_id)?.nombre||'Sin ECOR';if(!groups.has(name))groups.set(name,[]);groups.get(name).push(t)}
  $('#monitoring').innerHTML=[...groups.entries()].sort().map(([name,rows])=>{
    const open=rows.filter(t=>!['CERRADO','CIERRE_ADMINISTRATIVO_EXTERNO','ANULADO','RECHAZADO'].includes(t.estado_actual)).length;
    const ans=rows.filter(t=>['RESPUESTA_ENVIADA','RESPUESTA_RECIBIDA','CERRADO'].includes(t.estado_actual)).length;
    return `<details><summary>${esc(name)} · ${rows.length} tramos</summary><p>Abiertos: <strong>${open}</strong> · Con respuesta/cierre: <strong>${ans}</strong></p></details>`
  }).join('')||'<p class="muted">Sin datos visibles.</p>';
}
function renderEvaluation(){
  if(!isAudit())return;
  const hospitals=establishments.filter(e=>String(e.tipo).includes('HOSPITAL')||String(e.subtipo||'').toLowerCase().includes('hospital'));
  const hasMovement=(t,types)=>movements.some(m=>m.tramo_id===t.id&&types.includes(m.tipo));
  const answeredRows=tramos.filter(t=>hasMovement(t,['RESPUESTA_ENVIADA','RESPUESTA_RECIBIDA','TRAMO_CERRADO']));
  const total=tramos.length, answered=answeredRows.length, closed=tramos.filter(t=>t.estado_actual==='CERRADO').length;
  $('#rrSummary').innerHTML=`<article class="card"><span>Tramos visibles</span><strong>${total}</strong></article><article class="card"><span>Con respuesta</span><strong>${answered}</strong></article><article class="card"><span>Cerrados</span><strong>${closed}</strong></article><article class="card"><span>Nivel R/R</span><strong>${total?Math.round(answered*100/total):0}%</strong></article>`;
  $('#rrHospitals').innerHTML=hospitals.map(h=>{const r=tramos.filter(t=>t.establecimiento_destino_id===h.id), a=r.filter(t=>hasMovement(t,['RESPUESTA_ENVIADA','RESPUESTA_RECIBIDA','TRAMO_CERRADO'])).length;return `<details><summary>${esc(h.nombre)}</summary><p>Referencias recibidas: <strong>${r.length}</strong> · Con respuesta: <strong>${a}</strong> · Nivel R/R: <strong>${r.length?Math.round(a*100/r.length):0}%</strong></p></details>`}).join('');
}
function renderNotifications(){
  const unread=notifications.filter(n=>!n.leida).length;
  $('#notificationCount').textContent=unread?`(${unread})`:'';
  $('#notificationsList').innerHTML=notifications.map(n=>`<div class="item"><strong>${esc(n.titulo)}</strong>${n.critica?' · CRÍTICA':''}<br><span>${esc(n.mensaje)}</span><br><small>${fmt(n.creada_en)} · ${n.leida?'Leída':`<button class="ghost" onclick="markNotificationRead('${n.id}')">Marcar leída</button>`}</small></div>`).join('')||'<p class="muted">Sin notificaciones.</p>';
  renderEmailPreferences();
  renderWhatsappTest();
}
const emailPreferenceFields={
  NUEVA_REFERENCIA:'nueva_referencia',REFERENCIA_URGENTE:'referencia_urgente',RESPUESTA_DISPONIBLE:'respuesta_disponible',
  REFERENCIA_RECHAZADA:'referencia_rechazada',REFERENCIA_SECUNDARIA:'referencia_secundaria',CIERRE_ADMINISTRATIVO:'cierre_administrativo',
  ALERTA_AMARILLA:'alerta_amarilla',ALERTA_ROJA:'alerta_roja'
};
function renderEmailPreferences(){
  const enabled=!!emailPreferences?.correo_activo;
  $('#emailNotificationsEnabled').checked=enabled;
  $$('#emailNotificationOptions input').forEach(input=>{
    input.checked=emailPreferences?emailPreferences[emailPreferenceFields[input.dataset.emailType]]!==false:true;
  });
  toggleEmailPreferenceOptions();
}
function toggleEmailPreferenceOptions(){
  const enabled=$('#emailNotificationsEnabled').checked;
  $$('#emailNotificationOptions input').forEach(input=>input.disabled=!enabled);
}
async function saveEmailPreferences(){
  const selected={};
  $$('#emailNotificationOptions input').forEach(input=>selected[emailPreferenceFields[input.dataset.emailType]]=input.checked);
  showMsg('#emailPreferencesMsg','Guardando preferencias…');
  const {error}=await sb.rpc('sirro_actualizar_mis_preferencias_email',{
    p_correo_activo:$('#emailNotificationsEnabled').checked,
    p_nueva_referencia:selected.nueva_referencia,p_referencia_urgente:selected.referencia_urgente,
    p_respuesta_disponible:selected.respuesta_disponible,p_referencia_rechazada:selected.referencia_rechazada,
    p_referencia_secundaria:selected.referencia_secundaria,p_cierre_administrativo:selected.cierre_administrativo,
    p_alerta_amarilla:selected.alerta_amarilla,p_alerta_roja:selected.alerta_roja
  });
  if(error)return showMsg('#emailPreferencesMsg',error.message,'error');
  await loadEmailPreferences();renderEmailPreferences();showMsg('#emailPreferencesMsg','Preferencias de correo guardadas correctamente.','ok');
}
function renderWhatsappTest(){
  const settings=$('#whatsappTestSettings');
  if(!settings)return;
  settings.classList.toggle('hidden',!isAdmin());
}
async function sendWhatsappTest(){
  if(!isAdmin())return showMsg('#whatsappTestMsg','Acceso no autorizado.','error');
  const button=$('#sendWhatsappTestBtn');
  button.disabled=true;
  showMsg('#whatsappTestMsg','Enviando prueba segura…');
  try{
    const {data,error}=await sb.functions.invoke('sirro-whatsapp-test',{body:{}});
    if(error){
      let detail=null;
      try{detail=await error.context?.json()}catch{}
      const provider=detail?.provider_code?` (código Meta ${detail.provider_code})`:'';
      const reason=detail?.provider_message?`: ${detail.provider_message}`:'';
      throw new Error((detail?.error||error.message||'No se pudo enviar la prueba.')+provider+reason);
    }
    if(!data?.ok)throw new Error(data?.error||'No se pudo enviar la prueba.');
    showMsg('#whatsappTestMsg','Prueba enviada. Revise el WhatsApp autorizado.','ok');
  }catch(error){
    showMsg('#whatsappTestMsg',error?.message||'No se pudo enviar la prueba.','error');
  }finally{
    button.disabled=false;
  }
}
function toggleOtherReason(){
  const isOther=$('#refReason').value==='OTRO';
  $('#otherReasonWrap').classList.toggle('hidden',!isOther);
  $('#otherReason').required=isOther;
  if(!isOther)$('#otherReason').value='';
}
async function createRef(e){
  e.preventDefault(); showMsg('#refMsg','Registrando y enviando…');
  const reason=$('#refReason').value;
  const otherReason=$('#otherReason').value.trim();
  if(reason==='OTRO'&&!otherReason)return showMsg('#refMsg','Especifique el otro motivo.','error');
  const observation=$('#observation').value.trim();
  const detail=reason==='OTRO'?('Otro motivo: '+otherReason+(observation?'\nObservación: '+observation:'')):observation;
  const payload={
    p_destino:$('#destFacility').value,
    p_paciente_identidad:$('#patientId').value.trim(),
    p_paciente_nombre:$('#patientName').value.trim(),
    p_paciente_contacto:$('#patientContact').value.trim(),
    p_tipo:$('#refType').value,
    p_motivo:reason,
    p_servicio:$('#requestedService').value.trim(),
    p_diagnostico:$('#diagnosis').value.trim(),
    p_observacion:detail||null,
    p_destino_externo_nombre:null
  };
  const {data,error}=await sb.rpc('crear_referencia_v3',payload);
  if(error)return showMsg('#refMsg',error.message,'error');
  const row=Array.isArray(data)?data[0]:data;
  if(row?.tramo_id){const sent=await sb.rpc('enviar_tramo',{p_tramo:row.tramo_id});if(sent.error)return showMsg('#refMsg','Referencia creada, pero no se pudo enviar: '+sent.error.message,'error')}
  showMsg('#refMsg','Referencia registrada y enviada correctamente: '+(row?.codigo_visible||''),'ok');
  e.target.reset(); fillDestinations(); await refreshAll();
}
async function receiveTramo(id,modalidad){
  const {error}=await sb.rpc('recibir_tramo',{p_tramo:id,p_modalidad:modalidad}); if(error)return alert(error.message); await refreshAll();
}
async function evaluateTramo(id){
  const detail=prompt('Observación de la evaluación (opcional):'); if(detail===null)return;
  const {error}=await sb.rpc('sirro_marcar_evaluado',{p_tramo:id,p_detalle:detail.trim()||null}); if(error)return alert(error.message); await refreshAll();
}
async function rejectTramo(id){
  const reason=prompt('Motivo obligatorio del rechazo:'); if(!reason?.trim())return;
  const {error}=await sb.rpc('sirro_rechazar_tramo',{p_tramo:id,p_motivo:reason.trim()}); if(error)return alert(error.message); await refreshAll();
}
async function answerTramo(id){
  const detail=prompt('Escriba la respuesta / contrarreferencia:'); if(!detail?.trim())return;
  const t=tramos.find(x=>x.id===id);
  const mode=t?.parent_tramo_id&&confirm('¿Enviar la respuesta directamente al establecimiento que originó el caso?\nAceptar: respuesta directa.\nCancelar: respuesta por la cadena de referencia.')?'DIRECTO_ORIGINADOR':'ORIGEN_TRAMO';
  const {error}=await sb.rpc('sirro_enviar_respuesta_v2',{p_tramo:id,p_detalle:detail.trim(),p_modo:mode}); if(error)return alert(error.message); await refreshAll();
}
async function secondaryTramo(id){
  const rr=routes.filter(r=>r.establecimiento_origen_id===profile.establecimiento_id);
  const list=[...new Map(rr.map(r=>[r.establecimiento_destino_id,fac(r.establecimiento_destino_id)]).filter(x=>x[1])).values()];
  if(!list.length)return alert('No hay destinos secundarios autorizados para este hospital.');
  const text=list.map((x,i)=>`${i+1}. ${x.nombre}`).join('\n');
  const n=Number(prompt('Seleccione destino:\n'+text)); if(!n||!list[n-1])return;
  const detail=prompt('Justificación de la referencia secundaria:'); if(!detail?.trim())return;
  const {error}=await sb.rpc('sirro_referencia_secundaria',{p_tramo:id,p_destino:list[n-1].id,p_detalle:detail.trim()}); if(error)return alert(error.message); await refreshAll();
}
async function reorientTramo(id){
  const t=tramos.find(x=>x.id===id), c=caseOf(t?.caso_id); if(!t||!c)return;
  const rr=routes.filter(r=>r.establecimiento_origen_id===profile.establecimiento_id);
  const list=[...new Map(rr.map(r=>[r.establecimiento_destino_id,fac(r.establecimiento_destino_id)]).filter(x=>x[1])).values()];
  const n=Number(prompt('Seleccione nuevo destino:\n'+list.map((x,i)=>`${i+1}. ${x.nombre}`).join('\n'))); if(!n||!list[n-1])return;
  const service=prompt('Servicio solicitado:',c.servicio_requerido||''); if(service===null)return;
  const diagnosis=prompt('Diagnóstico o impresión diagnóstica:',c.diagnostico_detalle||''); if(diagnosis===null)return;
  const observation=prompt('Observación:',c.observacion||''); if(observation===null)return;
  const reason=prompt('Motivo de la corrección y reenvío:'); if(!reason?.trim())return;
  const {error}=await sb.rpc('sirro_reorientar_referencia_rechazada',{p_tramo_rechazado:id,p_destino:list[n-1].id,p_motivo:reason.trim(),p_destino_externo_nombre:null,p_paciente_identidad:c.paciente_identidad,p_paciente_nombre:c.paciente_nombre,p_paciente_contacto:c.paciente_contacto,p_servicio:service.trim(),p_diagnostico:diagnosis.trim(),p_observacion:observation.trim()||null});
  if(error)return alert(error.message); await refreshAll();
}
async function markNotificationRead(id){
  const {error}=await sb.rpc('sirro_marcar_notificacion_leida',{p_notificacion:id}); if(error)return alert(error.message); await loadNotifications(); renderNotifications();
}
async function closeTramo(id){
  if(!confirm('¿Confirmar que recibió la respuesta y cerrar este tramo?'))return;
  const {error}=await sb.rpc('confirmar_respuesta_y_cerrar',{p_tramo:id}); if(error)return alert(error.message); await refreshAll();
}
function fillUserCatalogs(){
  $('#newEcor').innerHTML='<option value="">Seleccione</option>'+ecors.map(x=>`<option value="${x.id}">${esc(x.nombre)}</option>`).join('');
  $('#newMunicipio').innerHTML='<option value="">Seleccione municipio</option>'+municipios.map(x=>`<option value="${x.id}">${esc(x.nombre)}</option>`).join('');
  fillUserEstablishments();
}
function fillUserEstablishments(){
  const municipioId=$('#newMunicipio').value;
  const options=municipioId?establishments.filter(x=>x.municipio_id===municipioId):[];
  $('#newEst').innerHTML='<option value="">'+(municipioId?'Seleccione establecimiento':'Seleccione primero un municipio')+'</option>'+options.map(x=>`<option value="${x.id}">${esc(x.nombre)} · RUPS ${esc(x.codigo_rups)}</option>`).join('');
  $('#newEst').disabled=!municipioId;
}
function userRoleUI(){
  const r=$('#newRole').value;
  const guest=r==='AUDITOR_CONSULTA', scope=$('#newScope').value;
  const needsEstablishment=['USUARIO_US','USUARIO_HOSPITAL'].includes(r)||(guest&&scope==='ESTABLECIMIENTO');
  $('#newScopeWrap').classList.toggle('hidden',!guest);
  $('#newMonitorWrap').classList.toggle('hidden',!guest);
  $('#newEcorWrap').classList.toggle('hidden',!(['ECOR','JEFE_MUNICIPAL'].includes(r)||(guest&&scope==='ECOR')));
  $('#newMunicipioWrap').classList.toggle('hidden',!(r==='JEFE_MUNICIPAL'||needsEstablishment||(guest&&scope==='MUNICIPIO')));
  $('#newEstWrap').classList.toggle('hidden',!needsEstablishment);
  if(!needsEstablishment) $('#newEst').value='';
  fillUserEstablishments();
}
async function createUser(e){
  e.preventDefault(); showMsg('#userMsg','Creando usuario…');
  const newPassword=$('#newPassword').value;
  if(!(newPassword.length>=12&&/[a-z]/.test(newPassword)&&/[A-Z]/.test(newPassword)&&/[0-9]/.test(newPassword)&&/[^A-Za-z0-9]/.test(newPassword)))return showMsg('#userMsg','La contraseña debe tener al menos 12 caracteres e incluir mayúscula, minúscula, número y símbolo.','error');
  if($('#newPassword').value!==$('#confirmPassword').value)return showMsg('#userMsg','Las contraseñas no coinciden.','error');
  const body={username:$('#newUsername').value.trim(),password:$('#newPassword').value,profile:{
    nombre_completo:$('#newName').value.trim(),identidad:$('#newIdentity').value.trim(),correo:$('#newEmail').value.trim(),
    telefono:$('#newPhone').value.trim(),cargo_funcion:$('#newJob').value.trim(),rol:$('#newRole').value,
    ecor_id:$('#newEcor').value||null,municipio_id:$('#newMunicipio').value||null,establecimiento_id:$('#newEst').value||null,notificaciones_activas:true
  }};
  if(body.profile.rol==='USUARIO_US'||body.profile.rol==='USUARIO_HOSPITAL'){
    const e0=fac(body.profile.establecimiento_id); if(e0){body.profile.ecor_id=e0.ecor_id||null;body.profile.municipio_id=e0.municipio_id||null}
  }
  const {data,error}=await sb.functions.invoke('sirro-create-user',{body});
  if(error)return showMsg('#userMsg',error.message,'error');
  if(data?.error)return showMsg('#userMsg',data.error,'error');
  if(body.profile.rol==='AUDITOR_CONSULTA'){
    const configured=await sb.rpc('sirro_admin_configurar_invitado',{
      p_usuario:data?.user?.id,
      p_alcance:$('#newScope').value,
      p_ecor:$('#newScope').value==='ECOR'?($('#newEcor').value||null):null,
      p_municipio:$('#newScope').value==='MUNICIPIO'?($('#newMunicipio').value||null):null,
      p_establecimiento:$('#newScope').value==='ESTABLECIMIENTO'?($('#newEst').value||null):null,
      p_centro_monitoria:$('#newMonitorPermission').value==='true'
    });
    if(configured.error)return showMsg('#userMsg','Usuario creado, pero no se pudo configurar su alcance: '+configured.error.message,'error');
  }
  showMsg('#userMsg','Usuario creado correctamente: '+body.username,'ok'); e.target.reset(); userRoleUI(); await loadUsers(); renderUsers();
}
function guestScopeText(u){
  const scope=u.alcance_consulta||'DEPARTAMENTO';
  if(scope==='ECOR')return scopeLabels[scope]+': '+(ecor(u.ecor_id)?.nombre||'Sin asignar');
  if(scope==='MUNICIPIO')return scopeLabels[scope]+': '+(mun(u.municipio_id)?.nombre||'Sin asignar');
  if(scope==='ESTABLECIMIENTO')return scopeLabels[scope]+': '+(fac(u.establecimiento_id)?.nombre||'Sin asignar');
  return scopeLabels.DEPARTAMENTO;
}
function renderUsers(){
  if(!isAdmin())return;
  $('#usersList').innerHTML=users.map(u=>`<div class="item"><div class="row"><div><strong>${esc(u.nombre_completo)}</strong><br><small>${esc(roleLabel(u.rol))} · ${esc(u.correo)} · ${esc(u.telefono)}</small>${u.rol==='AUDITOR_CONSULTA'?`<br><small>Consulta: ${esc(guestScopeText(u))} · Centro de Monitoría: ${u.permiso_centro_monitoria?'Habilitado':'No habilitado'}</small>`:''}</div><span class="badge">${esc(u.estado)}</span></div><div class="actions">${u.rol==='AUDITOR_CONSULTA'?`<button onclick="configureGuest('${u.id}')">Configurar acceso</button>`:''}${u.id!==profile.id?`<button class="ghost" onclick="setUserState('${u.id}','ACTIVO')">Activar</button><button class="ghost" onclick="setUserState('${u.id}','AUSENCIA_TEMPORAL')">Ausencia</button><button class="ghost" onclick="setUserState('${u.id}','SUSPENDIDO')">Suspender</button><button class="ghost" onclick="setUserState('${u.id}','INACTIVO')">Inactivar</button>`:''}</div></div>`).join('')||'<p class="muted">Sin usuarios.</p>';
}
async function configureGuest(id){
  const u=users.find(x=>x.id===id); if(!u)return;
  const choice=prompt('Alcance de consulta:\n1. Establecimiento\n2. Municipio\n3. ECOR\n4. Todo el departamento de Olancho',({ESTABLECIMIENTO:'1',MUNICIPIO:'2',ECOR:'3',DEPARTAMENTO:'4'}[u.alcance_consulta]||'4'));
  if(choice===null)return;
  const scopes={1:'ESTABLECIMIENTO',2:'MUNICIPIO',3:'ECOR',4:'DEPARTAMENTO'}, scope=scopes[Number(choice)];
  if(!scope)return alert('Seleccione una opción del 1 al 4.');
  let est=null,municipio=null,ecorId=null;
  if(scope==='ESTABLECIMIENTO'){
    const n=Number(prompt('Seleccione establecimiento:\n'+establishments.map((x,i)=>`${i+1}. ${x.nombre} · RUPS ${x.codigo_rups}`).join('\n')));
    if(!n||!establishments[n-1])return; est=establishments[n-1].id;
  }
  if(scope==='MUNICIPIO'){
    const n=Number(prompt('Seleccione municipio:\n'+municipios.map((x,i)=>`${i+1}. ${x.nombre}`).join('\n')));
    if(!n||!municipios[n-1])return; municipio=municipios[n-1].id;
  }
  if(scope==='ECOR'){
    const n=Number(prompt('Seleccione ECOR:\n'+ecors.map((x,i)=>`${i+1}. ${x.nombre}`).join('\n')));
    if(!n||!ecors[n-1])return; ecorId=ecors[n-1].id;
  }
  const monitor=confirm('¿Habilitar el Centro Regional de Monitoría para este Invitado?');
  const {error}=await sb.rpc('sirro_admin_configurar_invitado',{p_usuario:id,p_alcance:scope,p_ecor:ecorId,p_municipio:municipio,p_establecimiento:est,p_centro_monitoria:monitor});
  if(error)return alert(error.message); await loadUsers();renderUsers(); alert('Acceso del Invitado actualizado correctamente.');
}
async function setUserState(id,state){
  const reason=prompt('Motivo del cambio de estado:'); if(!reason?.trim())return;
  const {error}=await sb.rpc('sirro_admin_set_user_estado',{p_usuario:id,p_estado:state,p_motivo:reason.trim()}); if(error)return alert(error.message); await loadUsers();renderUsers();
}

async function configureResetKey(){
  if(!isAdmin()) return;
  const key=prompt('Defina una clave especial de reinicio (mínimo 8 caracteres):');
  if(key===null)return;
  if(key.length<8)return alert('La clave debe tener al menos 8 caracteres.');
  const confirmKey=prompt('Confirme la clave especial:');
  if(confirmKey===null)return;
  if(key!==confirmKey)return alert('Las claves no coinciden.');
  showMsg('#resetMsg','Guardando clave especial…');
  const {error}=await sb.rpc('sirro_configurar_clave_reinicio',{p_clave:key});
  if(error)return showMsg('#resetMsg',error.message,'error');
  showMsg('#resetMsg','Clave especial configurada correctamente.','ok');
}

async function resetAllTestData(){
  if(!isAdmin())return;
  const first=confirm('Esta acción borrará TODAS las referencias, tramos y movimientos de prueba. Los usuarios, establecimientos, rutas y configuración se conservarán. ¿Desea continuar?');
  if(!first)return;
  const phrase=prompt('Para confirmar, escriba exactamente: BORRAR PRUEBAS SIRRO');
  if(phrase!=='BORRAR PRUEBAS SIRRO')return alert('Confirmación cancelada.');
  const key=prompt('Escriba la clave especial de reinicio:');
  if(!key)return;
  showMsg('#resetMsg','Eliminando datos de prueba…');
  const {data,error}=await sb.rpc('sirro_reiniciar_datos_prueba',{p_clave:key});
  if(error)return showMsg('#resetMsg',error.message,'error');
  const r=Array.isArray(data)?data[0]:data;
  showMsg('#resetMsg',`Reinicio completado. Casos: ${r?.casos_eliminados??0}, tramos: ${r?.tramos_eliminados??0}, movimientos: ${r?.movimientos_eliminados??0}.`,'ok');
  await refreshAll();
}

$$('#tabs button').forEach(b=>b.onclick=()=>{$$('#tabs button').forEach(x=>x.classList.remove('active'));b.classList.add('active');$$('.tabpane').forEach(x=>x.classList.add('hidden'));$('#tab-'+b.dataset.tab).classList.remove('hidden')});
$('#loginBtn').onclick=login; $('#loginPass').addEventListener('keydown',e=>{if(e.key==='Enter')login()});
$('#forgotPasswordBtn').onclick=showForgotPassword; $('#backToLoginBtn').onclick=showLogin; $('#sendRecoveryBtn').onclick=sendRecovery; $('#updatePasswordBtn').onclick=updateRecoveredPassword;
$('#installBtn').onclick=installSirro; updateInstallButton();
$('#logoutBtn').onclick=async()=>{await sb.auth.signOut();location.reload()};
$('#helpBtn').onclick=showHelp; $('#closeHelpBtn').onclick=closeHelp;
$('#refForm').addEventListener('submit',createRef); $('#refType').addEventListener('change',fillDestinations); $('#refReason').addEventListener('change',toggleOtherReason); toggleOtherReason();
$('#userForm').addEventListener('submit',createUser); $('#newRole').addEventListener('change',userRoleUI);
$('#newScope').addEventListener('change',userRoleUI); $('#newMunicipio').addEventListener('change',fillUserEstablishments);
$('#setResetKeyBtn').onclick=configureResetKey; $('#resetAllBtn').onclick=resetAllTestData;
$('#emailNotificationsEnabled').addEventListener('change',toggleEmailPreferenceOptions); $('#saveEmailPreferencesBtn').onclick=saveEmailPreferences;
$('#sendWhatsappTestBtn').onclick=sendWhatsappTest;
$('#refreshBtn').onclick=refreshAll; $('#searchRef').addEventListener('input',renderTracking); $('#statusFilter').addEventListener('change',renderTracking);

sb.auth.onAuthStateChange(event=>{if(event==='PASSWORD_RECOVERY')showPasswordRecovery()});

if('serviceWorker' in navigator){
  window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(()=>{}));
}
(async()=>{const {data:{session}}=await sb.auth.getSession();if(session)await enter(session.user)})();
