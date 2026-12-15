const ACTIVE = new Set(['pending','accepted','confirmed']);
const INACTIVE = new Set(['cancelled','canceled','annulé','annulee','annulée','completed','done','terminé','termine','rejected']);
export const scheduleTimeMinutes = value => { const m=/^(\d{2}):(\d{2})/.exec(String(value||'')); if(!m)return null; const h=Number(m[1]),n=Number(m[2]); return h<=23&&n<=59?h*60+n:null; };
const overlap=(a,b,c,d)=>a<d&&b>c;
const parisParts=now=>new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Paris',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(now).reduce((o,p)=>(o[p.type]=p.value,o),{});
const parisDate=now=>{const p=parisParts(now);return `${p.year}-${p.month}-${p.day}`;};
const endOfBooking=r=>{const a=scheduleTimeMinutes(r.start_time);return a===null?null:a+Number(r.duration_minutes||60);};
function covers(rows,b){const day=new Date(`${b.session_date}T12:00:00Z`).getUTCDay()||7,a=scheduleTimeMinutes(b.start_time),z=endOfBooking(b);return a!==null&&z!==null&&rows.some(r=>r.active!==false&&Number(r.weekday)===day&&scheduleTimeMinutes(r.start_time)<=a&&scheduleTimeMinutes(r.end_time)>=z&&(r.court_number==null||Number(r.court_number)===Number(b.court_number)));}
export function validateWeeklyAvailabilityChange({coachId,candidate=null,editingId=null,existingAvailability=[],bookingRequests=[],now=new Date()}={}){
 const errors=[],current=editingId?existingAvailability.find(r=>r.id===editingId):null;
 if(!coachId)errors.push('Compte coach introuvable.');
 if(editingId&&(!current||current.coach_id!==coachId))errors.push('Ce créneau est introuvable ou ne t’appartient pas.');
 if(candidate){const day=Number(candidate.weekday),a=scheduleTimeMinutes(candidate.start_time),b=scheduleTimeMinutes(candidate.end_time);
  if(!Number.isInteger(day)||day<1||day>7)errors.push('Les disponibilités récurrentes sont autorisées du lundi au dimanche.');
  const latestEnd=(day===6||day===7)?1200:1320;
  if(a===null||b===null||b<=a)errors.push('La plage horaire est invalide.');else if(a<480||b>latestEnd||a%30||b%30)errors.push((day===6||day===7)?'Le samedi et le dimanche, les horaires doivent être compris entre 8 h et 20 h, par pas de 30 minutes.':'Du lundi au vendredi, les horaires doivent être compris entre 8 h et 22 h, par pas de 30 minutes.');
  if(candidate.court_number!=null&&(!Number.isInteger(Number(candidate.court_number))||Number(candidate.court_number)<1||Number(candidate.court_number)>4))errors.push('Choisis un terrain compris entre 1 et 4, ou tous les terrains.');
  if(a!==null&&b!==null&&b>a){const c=existingAvailability.find(r=>r.coach_id===coachId&&r.id!==editingId&&r.active!==false&&Number(r.weekday)===day&&(candidate.court_number==null||r.court_number==null||Number(candidate.court_number)===Number(r.court_number))&&a<scheduleTimeMinutes(r.end_time)&&b>scheduleTimeMinutes(r.start_time));if(c)errors.push('Cette plage chevauche déjà une disponibilité publiée sur un terrain commun.');}
 }
 const resulting=existingAvailability.filter(r=>r.coach_id===coachId&&r.id!==editingId);if(candidate)resulting.push({...candidate,coach_id:coachId,active:true,id:editingId||'__new__'});
 const stranded=bookingRequests.filter(r=>r.coach_id===coachId&&r.session_date>=parisDate(now)&&ACTIVE.has(String(r.status||'').toLowerCase())&&!covers(resulting,r));
 if(stranded.length)errors.push(`${stranded.length} demande(s) ou réservation(s) active(s) ne seraient plus couvertes. Traite-les avant de modifier ce créneau.`);
 return {valid:errors.length===0,errors,resultingAvailability:resulting,affectedBookings:stranded};
}
export function validateOneOffCoachBlock({coachId,date,start_time,end_time,bookingRequests=[],trainingSessions=[],groupSessions=[],unavailability=[],now=new Date()}={}){
 const errors=[],conflicts=[],a=scheduleTimeMinutes(start_time),b=scheduleTimeMinutes(end_time),parsed=new Date(`${date}T12:00:00Z`);
 if(!coachId)errors.push('Compte coach introuvable.');
 if(!/^\d{4}-\d{2}-\d{2}$/.test(String(date||''))||!Number.isFinite(parsed.getTime())||parsed.toISOString().slice(0,10)!==date)errors.push('Choisis une date valide.');
 if(a===null||b===null||b<=a)errors.push('La plage horaire est invalide.');else if(a<480||b>1320||a%30||b%30)errors.push('Les blocages doivent être compris entre 8 h et 22 h, par pas de 30 minutes.');
 if(errors.length)return {valid:false,errors,conflicts};
 const p=parisParts(now),today=`${p.year}-${p.month}-${p.day}`,minute=Number(p.hour)*60+Number(p.minute);
 if(date<today||(date===today&&a<=minute))errors.push('Impossible de bloquer un créneau déjà commencé ou passé.');
 for(const r of bookingRequests){if(r.coach_id!==coachId||r.session_date!==date||!ACTIVE.has(String(r.status||'').toLowerCase()))continue;const x=scheduleTimeMinutes(r.start_time),y=endOfBooking(r);if(x!==null&&y!==null&&overlap(a,b,x,y))conflicts.push('une demande ou réservation de cours particulier');}
 for(const r of trainingSessions){if(r.created_by!==coachId||r.session_date!==date||INACTIVE.has(String(r.status||'').toLowerCase()))continue;const x=scheduleTimeMinutes(r.session_time||r.start_time),y=x===null?null:x+Number(r.duration_minutes||60);if(x!==null&&y!==null&&overlap(a,b,x,y))conflicts.push('un cours particulier déjà planifié');}
 for(const r of groupSessions){if(r.coach_id!==coachId||r.session_date!==date||INACTIVE.has(String(r.status||'').toLowerCase()))continue;const x=scheduleTimeMinutes(r.start_time),y=scheduleTimeMinutes(r.end_time);if(x!==null&&y!==null&&overlap(a,b,x,y))conflicts.push('un cours collectif déjà programmé');}
 for(const r of unavailability){if(r.coach_id!==coachId)continue;const x=new Date(r.starts_at),y=new Date(r.ends_at);if(!Number.isFinite(x.getTime())||!Number.isFinite(y.getTime()))continue;const parts=d=>new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Paris',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(d).reduce((o,v)=>(o[v.type]=v.value,o),{});const q=parts(x),z=parts(y);if(`${q.year}-${q.month}-${q.day}`===date&&`${z.year}-${z.month}-${z.day}`===date&&overlap(a,b,Number(q.hour)*60+Number(q.minute),Number(z.hour)*60+Number(z.minute)))conflicts.push('un autre blocage déjà enregistré');}
 if(conflicts.length)errors.push(`Blocage refusé : conflit avec ${[...new Set(conflicts)].join(', ')}. Le planning existant est conservé.`);
 return {valid:errors.length===0,errors,conflicts:[...new Set(conflicts)]};
}
