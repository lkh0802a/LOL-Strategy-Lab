export function preparationGuide({state,ownSide,readiness,notes}){
 if(!['B','R'].includes(ownSide))throw Error('Invalid side');
 const enemy=ownSide==='B'?'R':'B', step=state.used.length;
 const phase=step===20?'완료':step<6?'1차 밴':step<12?'1차 픽':step<16?'2차 밴':'2차 픽';
 const prompts=step===20?['양 팀이 어떻게 이기는지 비교하세요.','선수별 숙련도와 역할 배치를 확인하세요.','유리할 때, 불리할 때, 플랜을 바꿀 조건을 정하세요.']:
 step<6?['우리의 강점을 살릴 카드와 상대에게 주기 어려운 카드를 구분하세요.','밴 대신 픽하거나 대응할 수 있는 카드도 생각하세요.']:
 step<12?['우리 팀이 잘 쓰는 강한 카드부터 살펴보세요.','후속 픽과 실제 가능한 스왑을 남겨 두세요.']:
 step<16?['상대의 남은 역할과 우리 플랜을 막는 카드를 확인하세요.','아군의 남은 포지션에 선택지가 있는지 확인하세요.']:
 ['승리 플랜에 꼭 필요한 기능과 남은 역할을 확인하세요.','상대 대응과 선수 숙련도를 함께 확인하세요.'];
 const readinessLabels={ready:'현재 배치의 숙련도 확인',conditional:'숙련도 또는 역할 일부 미확인',excluded:'수행 불가 입력 포함 — 배치 재검토',blocked:'역할 제약 위반 — 배치 재검토',invalid:'선수·배치 입력 확인 필요',incomplete:'픽 또는 역할 배치 미완료'};
 const fields=['bluePath','redPath','planAhead','planBehind','planSwitch'];
 const filled=fields.filter(k=>typeof notes[k]==='string'&&notes[k].trim()).length;
 return {phase,prompts,ownPicks:[...state.picks[ownSide]],enemyPicks:[...state.picks[enemy]],readiness:readinessLabels[readiness]??'숙련도 미확인',filled,total:fields.length};
}
