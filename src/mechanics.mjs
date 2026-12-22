import {broadReviewedProfile} from './reviewed-mechanics-broad.mjs';
import {additionalReviewedProfile} from './reviewed-mechanics.mjs';
// Literal source evidence, not a validated strategic-function classifier.
const patterns={
 airborne:/knock(?:s|ing|ed)?\s+(?:\w+\s+){0,3}(?:up|into the air)|knocks?\s+airborne/i,
 stun:/\bstun(?:s|ned|ning)?\b/i, root:/\broot(?:s|ed|ing)?\b/i,
 slow:/\bslow(?:s|ed|ing)?\b/i, silence:/\bsilenc(?:e|es|ed|ing)\b/i,
 displacement:/\b(?:pulls?|pushes?|knocks?)\b.{0,55}\b(?:towards?|away|back)\b/i,
 shield:/\bshield(?:s|ed|ing)?\b/i, heal:/\bheal(?:s|ed|ing)?\b/i,
 mobility:/\b(?:dash(?:es|ing)?|blink(?:s|ing)?|teleport(?:s|ing)?)\b/i,
 projectileBlock:/\bblock(?:s|ing)?\b.{0,60}\bprojectiles?\b/i,
 stealth:/\b(?:invisible|invisibility|stealth|camouflage|camouflaged)\b/i,
 reveal:/\breveal(?:s|ed|ing)?\b/i, damage:/\b(?:physical|magic|true)\s+damage\b/i,
 attackSpeed:/\battack speed\b/i, moveSpeed:/\bmove(?:ment)? speed\b/i,
 stacking:/\bstack(?:s|ing|ed)?\b/i
};
const plain=x=>String(x??'').replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim();
export function mechanismEvidence(record){
 const d=record.languages.en_US.data;
 return [d.passive,...d.spells].flatMap((s,i)=>{
  const slot=['P','Q','W','E','R'][i],description=plain(s.description);
  const sentences=description.split(/(?<=[.!?])\s+/);
  return Object.entries(patterns).flatMap(([mechanism,re])=>{
   const evidence=sentences.find(t=>re.test(t));
   return evidence?[{slot,spell:s.name,mechanism,evidence,status:'candidate_only'}]:[];
  });
 });
}
// Explicitly inspected the three champions' official 16.24.1 skill files.
// Only narrowly defined mechanical functions are registered. No absent labels.
const reviewed={
 '54':[
  ['airborne','R','궁극기 적중 시 적을 공중에 띄움.',['$provider.R_ready','$provider.R_hits']],
  ['engage','R','궁극기로 지정 위치에 돌진하며 적중한 적을 공중에 띄워 교전을 개시할 수 있음.',['$provider.R_ready','$provider.R_hits']]
 ],
 '157':[
  ['airborne','Q','Q 적중으로 2중첩을 확보한 뒤 회오리를 적중시켜 공중에 띄움.',['$provider.Q_two_stacks','$provider.Q_hits']],
  ['protection','W','바람 장막은 적 투사체를 차단함. 투사체와 장막의 위치 관계에 의존.',['$provider.W_ready','$provider.W_intercepts_projectile']]
 ],
 '61':[
  ['protection','E','구체를 아군에게 부착하여 보호막과 방어 능력치를 제공.',['$provider.E_ready','$provider.E_ally_in_range']],
  ['displacement','R','구체 주변 적을 구체 방향으로 이동시킴.',['$provider.R_ready','$provider.R_hits']]
 ]
};
export function reviewedProfile(record){
 if(record.version!=='16.24.1'||!Object.hasOwn(reviewed,record.champion))return additionalReviewedProfile(record)??broadReviewedProfile(record);
 return {champion:record.champion,version:record.version,scope:'patch_reviewed',reviewedBy:'official description inspection',reviewedAt:'2026-12-20',capabilities:reviewed[record.champion].map(([fn,slot,explanation,conditions])=>({function:fn,state:'supported',conditions,sources:[record.languages.en_US.source],explanation,slot}))};
}
