const AXES = Object.freeze([["TECHNIQUE","technical_score"],["TACTIQUE","tactical_score"],["PHYSIQUE","physical_score"],["MENTAL","mental_score"]]);
const TIERS = Object.freeze([
  {id:"bronze",name:"Bronze",next:"Argent",min:0,max:55,mark:"I"},
  {id:"silver",name:"Argent",next:"Or",min:55,max:70,mark:"II"},
  {id:"gold",name:"Or",next:"Platine",min:70,max:85,mark:"III"},
  {id:"platinum",name:"Platine",next:null,min:85,max:100,mark:"IV"}
]);

function validScore(value,max=20){
  if(value===null||value===undefined||value==="")return null;
  const n=Number(value);
  return Number.isFinite(n)&&n>=0&&n<=max?n:null;
}
function reportTimestamp(report){
  const value=report?.evaluated_at||report?.created_at||report?.observation_date||report?.session_date||"";
  const stamp=Date.parse(value);
  return Number.isFinite(stamp)?stamp:0;
}
function latestReport(reports=[]){
  return [...(reports||[])].filter(Boolean).sort((a,b)=>reportTimestamp(b)-reportTimestamp(a))[0]||null;
}
function tierForOverall(overall){
  if(overall<55)return TIERS[0];
  if(overall<70)return TIERS[1];
  if(overall<85)return TIERS[2];
  return TIERS[3];
}

/**
 * La carte est strictement pilotée par le dernier bilan enregistré.
 * Les anciens réglages manuels sont volontairement ignorés : ils ne doivent
 * plus figer une note, un palier ou une statistique après un nouveau bilan.
 * Une donnée absente reste absente et n'est jamais transformée en zéro.
 */
export function resolvePlayerCard(reports=[]){
  const latest=latestReport(reports);
  const values=AXES.map(([label,key])=>{
    const score=validScore(latest?.[key]);
    return {label,value:score===null?null:Math.round(score*5)};
  });
  const available=values.map(item=>item.value).filter(value=>value!==null);
  const overall=available.length?Math.round(available.reduce((sum,value)=>sum+value,0)/available.length):null;
  const tier=overall===null?TIERS[0]:tierForOverall(overall);
  const progress=overall===null?0:tier.next?Math.max(0,Math.min(100,(overall-tier.min)/(tier.max-tier.min)*100)):100;
  return {overall,tier,stats:values,progress,latestReport:latest};
}
export const PLAYER_CARD_TIERS=TIERS.map(({id,name,min,max})=>({id,name,min,max}));
