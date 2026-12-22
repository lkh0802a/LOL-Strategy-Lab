import {reviewIngameActions} from './ingame-actions.mjs';

// Qualitative hypotheses for offline match preparation and review, not a live assistant.
// Each fact is local to a declared situation (e.g. bot_wave:push_safe).
const t=(kind,purposes,theories,requires,stopIf,call,followup)=>({kind,purposes,theories,requires,stopIf,call,followup});
const templates={
 lane:{
  fast_push:t('wave',['create'],['turn','initiative'],['push_safe','useful_next_turn'],['enemy_threat','wave_plan_changed'],'밀고 다음 턴 사용','귀환 또는 합류'),
  freeze:t('wave',['deny','preserve'],['turn','investment'],['freeze_possible','hold_safe'],['enemy_crash','urgent_team_duty'],'프리징 유지','상대 대응 확인'),
  dive:t('dive',['use','convert'],['allocation','chain'],['crash_ready','local_power_ahead','exit_available'],['enemy_reinforcement','key_spell_failed'],'웨이브 맞춰 다이브','타워 또는 정비'),
  reset:t('recall',['preserve','create'],['turn','priority'],['reset_window','return_plan'],['immediate_team_duty'],'귀환 후 다음 턴 맞추기','웨이브 회수')
 },
 jungle:{
  invade:t('invade',['deny','use'],['initiative','information'],['access_safe','lane_support','camp_available'],['enemy_reinforcement','lane_support_lost'],'지원 가능한 쪽 침투','캠프 확보 후 이탈'),
  gank:t('gank',['create','use'],['allocation','investment'],['target_access','ally_followup','exit_available'],['enemy_reinforcement','key_spell_failed'],'갱 각 확인 후 진입','웨이브 또는 정비'),
  countergank:t('countergank',['reverse'],['information','allocation'],['enemy_commit_expected','ally_survival','arrival_in_time'],['enemy_numbers_exceed','ally_unable_to_fight'],'상대 투자 받아치기','후속 자원 확인'),
  safe_farm:t('farm',['preserve'],['risk','investment'],['safe_camps','no_urgent_duty'],['enemy_invade_threat'],'안전 캠프부터 회수','다음 동선 재설계')
 },
 objective:{
  secure:t('objective_take',['use','convert'],['risk','chain'],['objective_available','secure_method','access_safe','team_ready'],['enemy_contest_unmanageable','health_critical'],'확보 조건 갖추고 오브젝트','정비 및 다음 압박'),
  pressure:t('objective_pressure',['create','deny'],['forcing','initiative'],['credible_threat','team_ready','exit_available'],['enemy_engage_unmanageable','threat_lost'],'오브젝트로 상대 움직임 강제','상대 반응에 따라 획득 또는 교전'),
  turn:t('engage',['reverse','use'],['allocation','forcing'],['enemy_approaching','local_power_ahead','ally_followup'],['key_spell_failed','enemy_reinforcement'],'오브젝트 중단하고 진입 상대 공략','확보 여부 재검토'),
  exchange:t('crossmap',['preserve','convert'],['investment','priority'],['alternate_resource','alternate_access_safe','concession_acceptable'],['critical_base_threat','alternate_access_lost'],'오브젝트 주고 반대편 교환','추가 손실 차단'),
  delay:t('delay',['preserve','create'],['turn','risk'],['delay_possible','future_condition_improves','exit_available'],['enemy_engage_unmanageable','delay_deadline_passed'],'합류나 쿨까지 시간 벌기','조건 충족 시 재판단')
 },
 side:{
  pressure:t('side',['create','deny'],['allocation','forcing'],['credible_threat','side_safe','team_can_hold'],['enemy_collapse','team_cannot_hold'],'사이드로 상대 고정','상대 대응에 맞춰 이탈 또는 압박'),
  group:t('group',['create'],['allocation','turn'],['arrival_in_time','group_value','route_safe'],['side_loss_unacceptable'],'합류해서 실효전력 확보','교전 구도 형성'),
  isolate:t('ambush',['reverse','use'],['information','allocation'],['enemy_isolated','local_power_ahead','route_safe'],['enemy_reinforcement','target_lost'],'고립된 전력 집중 공략','확보 가능한 자원 전환')
 },
 fight:{
  engage:t('engage',['use'],['allocation','risk'],['local_power_ahead','ally_followup','target_access'],['key_spell_failed','enemy_reinforcement'],'유리한 각에 진입','교전 지속 여부 재평가'),
  peel:t('preserve',['deny','preserve'],['allocation','risk'],['carry_threatened','peel_available'],['carry_unreachable'],'핵심 딜러 보호','위협 제거 후 역습 검토'),
  counter:t('engage',['reverse'],['forcing','allocation'],['enemy_committed','counter_engage_ready','ally_followup'],['key_spell_failed','enemy_reinforcement'],'상대 진입 받아치기','이득 확정 또는 철수'),
  exit:t('disengage',['preserve'],['risk','reversibility'],['exit_available'],['exit_route_lost'],'추가 교전 중단','생존 및 정비')
 }
};
const wait=t('wait',['preserve'],['risk','priority'],['wait_safe'],['urgent_loss'],'대기하며 조건 확인','기회 소멸 및 비용 재평가');
export const SITUATION_AREAS=Object.freeze(Object.keys(templates));
export function generateSituationActions({state,situations}){
 if(state?.status!=='decision_state_only'||!Array.isArray(situations)||situations.length<1||situations.length>10)throw Error('invalid situations');
 const ids=new Set();
 const own=new Set(state.growth.current.roleDifferences.map(r=>state.side==='B'?r.blue:r.red));
 const entries=situations.flatMap(s=>{
  if(!s||typeof s.id!=='string'||! /^[a-zA-Z0-9_-]+$/.test(s.id)||ids.has(s.id)||!Object.hasOwn(templates,s.area)||!Array.isArray(s.actors)||!s.actors.length||new Set(s.actors).size!==s.actors.length||s.actors.some(a=>!own.has(a)))throw Error('invalid situation');
  ids.add(s.id);
  const scope=k=>s.id+':'+k;
  return Object.entries({...templates[s.area],wait}).map(([key,v])=>({
   id:s.id+'/'+key,kind:v.kind,purposes:[...v.purposes],theories:[...v.theories],actors:key==='wait'?[]:[...s.actors],
   requires:v.requires.map(scope),stopIf:v.stopIf.map(scope),paths:[],followup:v.followup,
   situationId:s.id,area:s.area,call:v.call
  }));
 });
 const review=reviewIngameActions({state,actions:entries});
 const byId=new Map(entries.map(a=>[a.id,a]));
 return {...review,rows:review.rows.map(r=>{
  const a=byId.get(r.id);
  return {...r,situationId:a.situationId,area:a.area,call:a.call};
 }),regime:state.regime,notes:[...review.notes,'Situation facts are scoped to a declared target, location and decision time. Actors are declared, not inferred. Templates are qualitative hypotheses; no ranking or live recommendation.']};
}
