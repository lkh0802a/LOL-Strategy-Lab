// Narrow, directional spell interfaces. No lore, names-as-themes or pair bonuses.
const plain=s=>String(s??'').replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim();
const specs={
 '62':[['R','aoe_cc airborne',/Enemies struck take damage and are knocked up/i,'R 범위 적중'],['E','entry',/dashes to a targeted enemy/i,'E 대상 및 거리 충족']],
 '497':[['W','aoe_cc airborne aimed_cc entry',/knocking up nearby enemies on arrival/i,'W 도착 지점 적중'],['R','aoe_cc',/charming and dealing magic damage to enemies touched/i,'R 접촉'],['E','ally_access',/Flies to an allied champion granting them a shield/i,'E 아군 대상 및 거리 충족']],
 '1':[['P+R','aoe_cc area_damage aimed_cc',/next offensive spell will stun the target/i,'패시브 기절 준비 및 R 범위 적중',/dealing damage to units in the area/i],['P+W','aoe_cc area_damage aimed_cc',/next offensive spell will stun the target/i,'패시브 기절 준비 및 W 범위 적중',/damage to all enemies in the area/i]],
 '103':[['E','aimed_cc hard_cc',/damages and charms an enemy it encounters/i,'E 투사체 적중'],['R','entry',/dashes forward/i,'R 이동 및 거리 충족']],
 '254':[['R','hard_cc airborne entry',/knocks it into the air/i,'R 대상 및 사용 조건 충족'],['Q','hard_cc forced_move entry',/Enemies she hits are knocked back/i,'Q 적중 및 밀쳐내기']],
 '163':[['W','aimed_cc forced_move',/throws enemies within it in a direction/i,'W 범위 및 방향 적중'],['E','displacement_trigger',/are knocked through it/i,'E 설치 및 대상 이동 궤적 충족']],
 '54':[['R','aoe_cc airborne entry',/knocking them into the air/i,'R 범위 적중']],
 '157':[['R','airborne_requirement',/Blinks to an Airborne enemy champion/i,'R 준비 및 공중에 뜬 적 대상·거리 충족']],
 '61':[['E+R','attached_area',/attach to an allied champion/i,'E 부착 유지 및 R 범위 적중',/launching nearby enemies towards the Ball/i]],
 '111':[['R','hard_cc airborne',/knocking his target into the air and stunning them/i,'R 대상 및 도달 조건 충족']],
 '89':[['R','aoe_cc aimed_cc',/Enemies in the center of the area are stunned/i,'R 중심부 적중'],['E','entry hard_cc',/will be briefly immobilized and Leona will dash to them/i,'E 대상 적중']],
 '59':[['E+Q','airborne aoe_cc entry',/grants Attack Speed to nearby allied champions/i,'E 깃발과 Q 연계 및 적중',/knocking up enemies in his path/i]],
 '526':[['W','airborne aoe_cc entry',/Knocking enemies up and gaining a large Shield/i,'탑승 상태 W 적중']]
};
const generic=[
 ['airborne',/\b(?:knocks?|knocking|knocked)\s+(?:\w+\s+){0,3}(?:up|into the air)\b|\bknocks?\s+Airborne\b/i],
 ['forced_move',/\b(?:knocks?|knocked|knocking)\s+(?:\w+\s+){0,3}(?:back|away|aside)\b/i],
 ['airborne_requirement',/\b(?:blinks?|dashes?) to an airborne enemy\b/i],
 ['displacement_trigger',/\bare knocked through it\b/i],
 ['entry',/\b(?:dashes? to a targeted enemy|launches himself to a location|leaps into battle at a target)\b/i],
 ['ally_access',/\b(?:flies|dashes) to an allied champion\b/i]
];
export function interfaces(record){
 const d=record.languages.en_US.data,source=record.languages.en_US.source;
 const descriptions=Object.fromEntries([d.passive,...d.spells].map((s,i)=>['PQWER'[i],plain(s.description)]));
 const out=[];
 const add=(kind,slots,status,conditions)=>out.push({kind,slots,status,conditions,source,evidence:slots.map(s=>descriptions[s]).join(' / ')});
 if(record.version==='16.24.1')for(const [slot,kinds,guard,condition,second] of specs[record.champion]??[]){
  const slots=slot.split('+');
  if(!guard.test(descriptions[slots[0]])||second&&!second.test(descriptions[slots[1]]))continue;
  for(const kind of kinds.split(' '))add(kind,slots,'reviewed',[record.name+' '+condition]);
 }
 for(const [slot,desc] of Object.entries(descriptions))for(const [kind,re] of generic)
  if(re.test(desc)&&!out.some(x=>x.kind===kind&&x.slots.includes(slot)))add(kind,[slot],'candidate_only',['스킬 대상 및 실제 판정 확인 필요']);
 return out;
}
const rules=[
 ['airborne_activation','airborne','airborne_requirement','강화','공중에 뜬 적 조건 제공'],
 ['aoe_control_chain','aoe_cc','aoe_cc','강화','광역 CC 연계'],
 ['aimed_followup','hard_cc','aimed_cc','보완','선행 CC로 후속 조준형 CC 적중 지원'],
 ['aoe_aimed_followup','aoe_cc','aimed_cc','보완','광역 CC로 후속 적중 지원'],
 ['area_followup','aoe_cc','area_damage','보완','광역 CC 이후 범위 화력 연계'],
 ['displacement_minefield','forced_move','displacement_trigger','강화','강제 이동에 의한 지면 효과 발동 후보'],
 ['entry_carrier','entry','attached_area','보완','진입 챔피언을 매개로 범위 효과 전달'],
 ['entry_access','entry','ally_access','보완','진입한 아군을 활용한 후속 접근']
];
export function deriveLinks(rows){
 const out=[];
 for(const a of rows)for(const b of rows){
  if(a.key===b.key)continue;
  for(const [rule,from,to,relation,label] of rules){
   const aa=(a.interfaces??[]).filter(x=>x.kind===from),bb=(b.interfaces??[]).filter(x=>x.kind===to);
   if(!aa.length||!bb.length)continue;
   const combinations=aa.flatMap(x=>bb.map(y=>({x,y,reviewed:x.status==='reviewed'&&y.status==='reviewed'}))).sort((a,b)=>Number(b.reviewed)-Number(a.reviewed));
   const {x,y,reviewed}=combinations[0];
   out.push({id:rule+':'+a.key+':'+b.key,rule,members:[a.name,b.name],relation,axis:'교전 구도',
    description:a.name+' '+x.slots.join('+')+' → '+b.name+' '+y.slots.join('+')+' · '+label,
    conditions:[...new Set([...x.conditions,...y.conditions,'두 스킬의 대상·거리·발동 순서 및 상대 대응 확인',...(rule==='displacement_minefield'?['지면 효과 선설치 및 실제 이동 궤적 통과']:[])])],
    sources:[...new Set([x.source,y.source])],status:reviewed?'conditional':'candidate_only',
    evidence:[x.evidence,y.evidence],alternatives:combinations.slice(1).map(c=>({from:c.x.slots,to:c.y.slots}))});
  }
 }
 return out;
}
