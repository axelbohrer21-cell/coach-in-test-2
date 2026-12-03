const AXES = Object.freeze([["TEC","technical_score"],["TAC","tactical_score"],["PHY","physical_score"],["MEN","mental_score"]]);
const TIERS = Object.freeze([
  {id:"bronze",name:"Bronze",next:"Argent",min:0,max:55,mark:"I"},
  {id:"silver",name:"Argent",next:"Or",min:55,max:70,mark:"II"},
  {id:"gold",name:"Or",next:"Platine",min:70,max:85,mark:"III"},
  {id:"platinum",name:"Platine",next:null,min:85,max:100,mark:"IV"}
]);
function validScore(value,max=20){if(value===null||value===undefined||value==="")return null;const n=Number(value);return Number.isFinite(n)&&n>=0&&n<=max?n:null;}
function reportAverage(report){const values=AXES.map(([,key])=>validScore(report?.[key])).filter(v=>v!==null);if(values.length)return values.reduce((a,b)=>a+b,0)/values.length;return validScore(report?.score);}
export function resolvePlayerCard(reports=[],settings={}){
  const best=(reports||[]).map(reportAverage).filter(v=>v!==null).reduce((a,b)=>Math.max(a,b),-1);
  const localAutomatic=best<0?null:Math.round(best*5);
  const hasSharedMetrics=Object.prototype.hasOwnProperty.call(settings,'automatic_overall')||Object.prototype.hasOwnProperty.call(settings,'automatic_tier')||Object.prototype.hasOwnProperty.call(settings,'automatic_stats');
  const sharedAutomatic=validScore(settings.automatic_overall,100);
  const automatic=hasSharedMetrics?(sharedAutomatic===null?null:Math.round(sharedAutomatic)):localAutomatic;
  const manualOverall=validScore(settings.overall_override,100);
  const overall=manualOverall===null?automatic:Math.round(manualOverall);
  const manualTier=TIERS.find(t=>t.id===settings.tier);
  const sharedTier=TIERS.find(t=>t.id===settings.automatic_tier);
  const tierFromOverall=overall===null||overall<55?TIERS[0]:overall<70?TIERS[1]:overall<85?TIERS[2]:TIERS[3];
  const automaticTier=manualOverall!==null?tierFromOverall:(sharedTier||tierFromOverall);
  const tier=manualTier||automaticTier;
  const latest=[...(reports||[])].sort((a,b)=>String(b.evaluated_at||b.created_at||"").localeCompare(String(a.evaluated_at||a.created_at||"")))[0]||null;
  const overrides=settings.stats_override&&typeof settings.stats_override==="object"?settings.stats_override:{};
  const sharedStats=settings.automatic_stats&&typeof settings.automatic_stats==="object"?settings.automatic_stats:{};
  const stats=AXES.map(([label,key])=>{const manual=validScore(overrides[label.toLowerCase()],100);const shared=validScore(sharedStats[label.toLowerCase()],100);const local=validScore(latest?.[key]);const automaticValue=shared===null?(hasSharedMetrics?null:(local===null?null:Math.round(local*5))):Math.round(shared);return {label,value:manual===null?automaticValue:Math.round(manual)};});
  const progress=tier.next?Math.max(0,Math.min(100,((overall??tier.min)-tier.min)/(tier.max-tier.min)*100)):100;
  return {overall,tier,stats,progress,isTierManual:Boolean(manualTier),isOverallManual:manualOverall!==null};
}
export const PLAYER_CARD_TIERS=TIERS.map(({id,name})=>({id,name}));
