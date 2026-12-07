const AXES = Object.freeze([["TEC","technical_score"],["TAC","tactical_score"],["PHY","physical_score"],["MEN","mental_score"]]);
const TIERS = Object.freeze([
  {id:"bronze",name:"Bronze",next:"Argent",min:0,max:55,mark:"I"},
  {id:"silver",name:"Argent",next:"Or",min:55,max:70,mark:"II"},
  {id:"gold",name:"Or",next:"Platine",min:70,max:85,mark:"III"},
  {id:"platinum",name:"Platine",next:null,min:85,max:100,mark:"IV"}
]);
function validScore(value,max=20){if(value===null||value===undefined||value==="")return null;const n=Number(value);return Number.isFinite(n)&&n>=0&&n<=max?n:null;}
function reportAverage(report){const values=AXES.map(([,key])=>validScore(report?.[key])).filter(v=>v!==null);if(values.length)return values.reduce((a,b)=>a+b,0)/values.length;return validScore(report?.score);}
export function resolvePlayerCard(reports=[]){
  const latest=[...(reports||[])].sort((a,b)=>String(b.evaluated_at||b.created_at||"").localeCompare(String(a.evaluated_at||a.created_at||"")))[0]||null;
  const average=latest?reportAverage(latest):null;
  const overall=average===null?null:Math.round(average*5);
  const tier=overall===null||overall<55?TIERS[0]:overall<70?TIERS[1]:overall<85?TIERS[2]:TIERS[3];
  const stats=AXES.map(([label,key])=>{const value=validScore(latest?.[key]);return {label,value:value===null?null:Math.round(value*5)};});
  const progress=tier.next?Math.max(0,Math.min(100,((overall??tier.min)-tier.min)/(tier.max-tier.min)*100)):100;
  return {overall,tier,stats,progress,isTierManual:false,isOverallManual:false};
}
export const PLAYER_CARD_TIERS=TIERS.map(({id,name})=>({id,name}));
