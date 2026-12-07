const AXES = Object.freeze([["TECHNIQUE","technical_score"],["TACTIQUE","tactical_score"],["PHYSIQUE","physical_score"],["MENTAL","mental_score"]]);
const TIERS = Object.freeze([
  {id:"bronze",name:"Bronze",next:"Argent",min:0,max:55,mark:"I"},
  {id:"silver",name:"Argent",next:"Or",min:55,max:70,mark:"II"},
  {id:"gold",name:"Or",next:"Platine",min:70,max:85,mark:"III"},
  {id:"platinum",name:"Platine",next:null,min:85,max:100,mark:"IV"}
]);
const validScore=value=>{
  if(value===null||value===undefined||value==="")return null;
  const n=Number(value);
  return Number.isFinite(n)&&n>=0&&n<=20?n:null;
};
function reportTimestamp(report){
  for(const key of ["evaluated_at","created_at","observation_date","session_date"]){
    const stamp=Date.parse(report?.[key]||"");
    if(Number.isFinite(stamp)&&stamp>0)return stamp;
  }
  return 0;
}
function tierForOverall(overall){
  if(overall<55)return TIERS[0];
  if(overall<70)return TIERS[1];
  if(overall<85)return TIERS[2];
  return TIERS[3];
}

/**
 * Carte calculée sur les trois bilans les plus récents.
 * Chaque axe est la moyenne des notes renseignées sur cette fenêtre.
 * Les champs absents ne sont jamais transformés en zéro.
 */
export function resolvePlayerCard(reports=[]){
  const recent=[...(reports||[])].filter(Boolean).sort((a,b)=>reportTimestamp(b)-reportTimestamp(a)).slice(0,3);
  const stats=AXES.map(([label,key])=>{
    const scores=recent.map(report=>validScore(report?.[key])).filter(value=>value!==null);
    const average=scores.length?scores.reduce((sum,value)=>sum+value,0)/scores.length:null;
    return {label,value:average===null?null:Math.round(average*5),sourceCount:scores.length};
  });
  const available=stats.map(item=>item.value).filter(value=>value!==null);
  const overall=available.length?Math.round(available.reduce((sum,value)=>sum+value,0)/available.length):null;
  const tier=overall===null?TIERS[0]:tierForOverall(overall);
  const progress=overall===null?0:tier.next?Math.max(0,Math.min(100,(overall-tier.min)/(tier.max-tier.min)*100)):100;
  return {overall,tier,stats,progress,recentReports:recent,reportCount:recent.length,windowSize:3};
}
export const PLAYER_CARD_TIERS=TIERS.map(({id,name,min,max})=>({id,name,min,max}));
