const DAY_MS=86400000;
const iso=d=>d.toISOString().slice(0,10);
function parse(value){const d=new Date(String(value)+'T00:00:00.000Z');if(Number.isNaN(d.getTime())||iso(d)!==value)throw new Error('Date de répétition invalide.');return d;}
export function buildPrivateSessionOccurrences({startDate,endDate,frequency='weekly'}={}){if(!['weekly','biweekly'].includes(frequency))throw new Error('Fréquence de répétition invalide.');const start=parse(startDate),end=parse(endDate);if(end<start)throw new Error('La date de fin doit être postérieure à la date de début.');const dates=[];for(let d=new Date(start);d<=end;d=new Date(d.getTime()+DAY_MS*(frequency==='weekly'?7:14)))dates.push(iso(d));return dates;}
