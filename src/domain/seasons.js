/** Annual Coach In season: second Monday of September through third Sunday of June. */
function isoDate(date) { return date.toISOString().slice(0,10); }
function secondMondayOfSeptember(year) {
 const first=new Date(Date.UTC(year,8,1,12));
 first.setUTCDate(first.getUTCDate()+((1-first.getUTCDay()+7)%7)+7);
 return isoDate(first);
}
function thirdSundayOfJune(year) {
 const first=new Date(Date.UTC(year,5,1,12));
 first.setUTCDate(first.getUTCDate()+((7-first.getUTCDay())%7)+14);
 return isoDate(first);
}
export function getCoachSeason(value=new Date()) {
 const date=typeof value==='string'?new Date(value+'T12:00:00Z'):new Date(value);
 if(Number.isNaN(date.getTime()))throw new TypeError('Date de saison invalide.');
 let year=date.getUTCFullYear(),start=secondMondayOfSeptember(year);
 if(isoDate(date)<start){year-=1;start=secondMondayOfSeptember(year);}
 return {start,end:thirdSundayOfJune(year+1),year,label:year+'–'+(year+1)};
}

/** True when a recurring series' date window overlaps the selected season. */
export function isCoachSeasonRangeActive(series, season) {
 const start=String(series?.season_start||season.start);
 const end=String(series?.season_end||season.end);
 return start<=season.end && end>=season.start;
}
