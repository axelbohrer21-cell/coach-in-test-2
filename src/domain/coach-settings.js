export function normalizeCoachTimeZone(value) {
  const timeZone = String(value || '').trim();
  if (!timeZone) throw new Error('Choisis un fuseau horaire.');
  try {
    new Intl.DateTimeFormat('fr-FR', { timeZone }).format(new Date(0));
  } catch {
    throw new Error('Ce fuseau horaire n’est pas reconnu.');
  }
  return timeZone;
}

export function formatCoachDate(value, timeZone, options = { day: '2-digit', month: 'short', year: 'numeric' }) {
  if (!value) return '—';
  const date = new Date(`${String(value).slice(0, 10)}T12:00:00Z`);
  if (Number.isNaN(date.getTime())) return '—';
  const safeTimeZone = normalizeCoachTimeZone(timeZone);
  return new Intl.DateTimeFormat('fr-FR', { ...options, timeZone: safeTimeZone }).format(date);
}

export function normalizeCoachProfileName({ firstName, lastName } = {}) {
  const normalizedFirstName = String(firstName || '').trim();
  const normalizedLastName = String(lastName || '').trim();
  if (!normalizedFirstName || normalizedFirstName.length > 80) {
    throw new Error('Le prénom doit contenir entre 1 et 80 caractères.');
  }
  if (!normalizedLastName || normalizedLastName.length > 80) {
    throw new Error('Le nom doit contenir entre 1 et 80 caractères.');
  }
  return { firstName: normalizedFirstName, lastName: normalizedLastName };
}

export function normalizeCoachProfileDetails({ phone, professionalTitle, bio } = {}) {
  const normalizedPhone = String(phone || '').trim();
  const normalizedTitle = String(professionalTitle || '').trim();
  const normalizedBio = String(bio || '').trim();
  if (normalizedPhone.length > 40) throw new Error('Le téléphone est limité à 40 caractères.');
  if (normalizedTitle.length > 100) throw new Error('La présentation professionnelle est limitée à 100 caractères.');
  if (normalizedBio.length > 1000) throw new Error('La biographie est limitée à 1 000 caractères.');
  return {
    phone: normalizedPhone || null,
    professionalTitle: normalizedTitle || null,
    bio: normalizedBio || null
  };
}

const HOME = new Set(['dashboard','planning','players','sessions','notifications']);
const AGES = new Set(['4-6','7-10','11-14','15-17','adult']);
const LEVELS = new Set(['debutant','intermediaire','competition']);
const GEAR = new Set(['basic','club','minimal']);
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
function dateList(value) {
 const rows=Array.isArray(value)?value:String(value||'').split(/[\n,;]+/);
 return [...new Set(rows.map(x=>String(x).trim()).filter(x=>DATE_RE.test(x)))].sort();
}
export function normalizeCoachAppPreferences(v = {}) {
 const x=v&&typeof v==='object'&&!Array.isArray(v)?v:{};
 const validTime=value=>/^([01]\d|2[0-3]):[0-5]\d$/.test(String(value||''));
 const validDate=value=>DATE_RE.test(String(value||''));
 const number=(value,fallback,min,max)=>{const n=Number(value);return Number.isInteger(n)&&n>=min&&n<=max?n:fallback;};
 const color=value=>/^#[0-9a-f]{6}$/i.test(String(value||''))?String(value):null;
 const equipment=Array.isArray(x.equipment)?x.equipment.filter(v=>['plots','échelle de coordination','haies','cordes à sauter','élastiques','haltères','médecine-ball','balles'].includes(v)):[];
 const themes=Array.isArray(x.favorite_themes)?x.favorite_themes:String(x.favorite_themes||'').split(/[\n,;]+/);
 const recurring=Array.isArray(x.counter_recurring_slots)?x.counter_recurring_slots:String(x.counter_recurring_slots||'').split(/[\n;]+/).map(line=>{const [weekday,start,end,audience]=line.split(/[|,]/).map(value=>String(value||'').trim());return {weekday:Number(weekday),start,end,audience};});
 const recurringSlots=recurring.filter(row=>row&&Number.isInteger(Number(row.weekday))&&Number(row.weekday)>=1&&Number(row.weekday)<=6&&validTime(row.start)&&validTime(row.end)&&row.end>row.start&&['adultes','enfants'].includes(row.audience)).map(row=>({weekday:Number(row.weekday),start:row.start,end:row.end,audience:row.audience})).filter((row,index,rows)=>rows.findIndex(other=>other.weekday===row.weekday&&other.start===row.start&&other.end===row.end&&other.audience===row.audience)===index);
 return {
  home_page:HOME.has(x.home_page)?x.home_page:'dashboard',
  physical_age_group:AGES.has(x.physical_age_group)?x.physical_age_group:'11-14',
  physical_level:LEVELS.has(x.physical_level)?x.physical_level:'intermediaire',
  physical_equipment:GEAR.has(x.physical_equipment)?x.physical_equipment:'basic',
  planning_start:validTime(x.planning_start)?x.planning_start:'08:00',
  planning_end:validTime(x.planning_end)?x.planning_end:'22:00',
  season_start:validDate(x.season_start)?x.season_start:'2026-09-14',
  season_end:validDate(x.season_end)?x.season_end:'2027-06-20',
  slot_activation:x.slot_activation==='manual'?'manual':'season',
  block_display:x.block_display==='compact'?'compact':'visible',
  counter_start:validDate(x.counter_start)?x.counter_start:'2026-09-14',
  counter_end:validDate(x.counter_end)?x.counter_end:'2027-06-20',
  children_goal:number(x.children_goal,30,0,500),
  adult_goal:number(x.adult_goal,28,0,500),
  counter_include_dates:dateList(x.counter_include_dates),
  counter_exclude_dates:dateList(x.counter_exclude_dates),
  counter_recurring_slots:recurringSlots,
  default_session_profile:['child','teen','adult'].includes(x.default_session_profile)?x.default_session_profile:'teen',
  default_session_level:['beginner','intermediate','competition'].includes(x.default_session_level)?x.default_session_level:'intermediate',
  session_balance:['balanced','technique','tactical','physical'].includes(x.session_balance)?x.session_balance:'balanced',
  session_duration:['60','90','120'].includes(String(x.session_duration))?String(x.session_duration):'60',
  equipment,
  favorite_themes:themes.map(v=>String(v).trim()).filter(Boolean).slice(0,30),
  color_pending:color(x.color_pending)||'#e5a23b',
  color_confirmed:color(x.color_confirmed)||'#2f9e72',
  color_cancelled:color(x.color_cancelled)||'#9b5962',
  color_blocked:color(x.color_blocked)||'#65758b'
 };
}
