// One or more narrow positive functions for the remaining 150 champions.
// Reviewed against the repository's 16.24.1 English spell descriptions.
// Exact description anchors fail closed. Conditions are scenario requirements,
// not claims of role proficiency or learned effectiveness.
const data = `1|protection|E|or an ally a shield|아군 보호막|E_ready,E_ally_in_range
1|damage_delivery|R|dealing damage to units in the area|티버 소환 지점 범위 피해|R_ready,R_hits
2|damage_delivery|E|deals true damage|대상 고정 피해|E_ready,E_target_in_range
2|mobility|R|immune to disables|군중제어 면역 상태 이동|R_ready,R_active,route_available
3|airborne|E|knocking up the first enemy champion|돌진 적중 에어본|E_ready,E_hits_champion
3|protection|R|granting all allies in the area a magic shield|착지 구역 아군 마법 보호막|R_ready,R_ally_target,R_allies_in_area
4|vision_control|R|revealing all enemy champions|적 챔피언 위치 공개|R_ready,R_reveal_relevant
4|mobility|R|teleports Twisted Fate|궁극기 순간이동|R_ready,Gate_destination_available,Gate_channel_completes
5|airborne|Q|third attack knocking an opponent into the air|세 번째 공격 에어본|Q_ready,Q_third_attack_hits
5|displacement|R|knocks non-challenged targets back|도전 대상 이외 적 밀어냄|R_ready,R_nonchallenged_hits
6|displacement|E|hurl them out of his way|돌진 적중 대상 강제 이동|E_ready,E_hits_champion
6|damage_delivery|R|falls below a health threshold|체력 기준 충족 대상 처형|R_ready,R_hits,R_execution_threshold
7|mobility|W|return LeBlanc to her starting location|돌진 및 원위치 복귀|W_ready,W_route_available
7|pick|E|remains shackled for 1.5 seconds|사슬 유지 속박으로 고립 대상 포착|E_ready,E_hits,E_tether_maintained,target_isolated,followup_available
8|damage_delivery|R|Affected enemies take increased damage|피해 증폭 및 지연 범위 피해|R_ready,R_hits,followup_damage_available
8|disengage|W|becoming untargetable for 2 seconds|대상 지정 불가 상태 이탈|W_ready,escape_route_available
9|pick|Q|causing it to flee in terror|공포로 고립 대상 포착|Q_ready,Q_target_in_range,target_isolated,followup_available
9|damage_delivery|R|dealing damage per second|범위 지속 피해|R_ready,R_enemies_in_area
10|protection|R|makes an ally invulnerable|아군 무적 부여|R_ready,R_ally_in_range
10|damage_delivery|E|bonus damage proportionate to their missing health|잃은 체력 비례 추가 공격 피해|E_ready,E_attack_hits
11|damage_delivery|E|bonus true damage on basic attacks|기본 공격 고정 피해|E_ready,E_attacks_connect
11|mobility|Q|teleports across the battlefield|대상 기반 이동|Q_ready,Q_valid_target
13|mobility|R|allies standing near the portal are teleported|아군 집단 순간이동|R_ready,R_portal_destination,R_allies_board
13|pick|W|If the target has Flux on it|전이 표식 대상 속박 포착|W_ready,target_flux,W_target_in_range,target_isolated,followup_available
14|airborne|Q|knocked up and stunned|충분히 충전한 Q 에어본|Q_ready,Q_charge_sufficient,Q_hits
14|scaling|W|passively gains maximum Health|처치에 따른 최대 체력 누적|W_learned,units_killed
15|mobility|R|granting them a surge of Move Speed|아군 이동 속도 증가|R_ready,allies_in_effect
15|waveclear|W|bounce to nearby targets|튕기는 공격으로 다수 미니언 피해|W_ready,W_attacks_connect,minions_in_bounce_range,damage_sufficient
16|protection|R|restoring health to herself and all allied champions|전역 아군 회복|R_ready,ally_healing_relevant
16|space_control|E|silences all enemies inside|침묵 및 지연 속박 구역|E_ready,E_covers_relevant_area
17|space_control|R|If an enemy steps on the trap|버섯 함정으로 경로 위협|R_charge_available,trap_armed,trap_covers_route
17|mobility|W|sprint to gain bonus Move Speed|이동 속도 증가|W_ready,route_available
18|mobility|W|propel her to a distant location|도약 이동|W_ready,W_route_available
18|displacement|R|knocks the target back|대상 밀어냄|R_ready,R_target_in_range
19|engage|R|suppressing the first champion he collides with|도약 적중 제압으로 교전 개시|R_ready,R_hits_champion,followup_available
19|counter_engage|E|causing nearby enemies to flee|근접 공포로 진입 대응|E_ready,E_enemies_in_area,enemy_engaging
20|airborne|W|knocks up enemies|눈덩이 충돌 에어본|W_ready,W_hits
20|damage_delivery|R|deals massive damage at the end|정해진 범위 지연 피해|R_ready,R_channel_completes,R_enemies_in_area
21|damage_delivery|R|channels a barrage of bullets|부채꼴 채널링 피해|R_ready,R_channel_maintained,R_enemies_in_area
21|space_control|E|dealing waves of damage to opponents and slowing them|범위 지속 피해 및 둔화|E_ready,E_covers_relevant_area
23|mobility|E|slices toward a target unit|회전 이동|E_ready,E_route_available
23|damage_delivery|R|unable to die|죽음 방지 중 공격 지속 가능|R_ready,R_active,attacks_connect
24|counter_engage|E|dodge all incoming attacks|공격 회피 후 근접 기절|E_ready,enemy_attacking,E_stun_hits
24|mobility|Q|leaps toward a unit|대상 도약|Q_ready,Q_valid_target
25|protection|E|absorbs magical damage and disabling effects|마법 피해와 군중제어 방어|E_ready,E_ally_in_range,shield_intact
25|pick|Q|binds an enemy in place|속박으로 고립 대상 포착|Q_ready,Q_hits,target_isolated,followup_available
26|protection|R|if they take lethal damage|치명 피해 시 아군 되살림|R_ready,R_ally_in_range,lethal_damage_during_effect
26|mobility|E|increasing an ally's Move Speed|아군 이동 속도 증가|E_ready,E_ally_in_range
27|space_control|W|slowing and grounding enemies|둔화 및 이동기 봉쇄 구역|W_ready,W_covers_relevant_area
27|displacement|E|flings them into the air behind Singed|대상을 뒤로 던짐|E_ready,E_target_in_range
28|pick|W|after a delay to charm her target|지연 매혹을 통한 고립 대상 포착|W_ready,W_delay_elapsed,marked_target_hit,target_isolated,followup_available
28|disengage|R|warping backwards a long distance|대상 지정 불가 및 후방 이동|R_ready,R_escape_route
29|damage_delivery|R|pierce all enemies caught in their path|관통 공격 피해|R_ready,R_attacks_connect
29|mobility|Q|Camouflaged for a short duration and gains Move Speed|위장 및 이동 속도 증가|Q_ready,route_available
30|damage_delivery|R|deals damage to all enemy champions|채널링 후 전역 피해|R_ready,R_channel_completes
30|space_control|W|Move Speed and Magic Resist reduced|통과하는 적 둔화 및 저항 감소|W_ready,W_covers_relevant_route
31|airborne|Q|popping enemy units into the air|지정 범위 에어본|Q_ready,Q_hits
31|scaling|R|gaining maximum Health|궁극기 처치 최대 체력 누적|R_ready,R_kills_target
33|engage|E|taunts an enemy champion|대상 도발로 교전 개시|E_ready,E_target_in_range,followup_available
33|airborne|R|If cast while Rammus is in Powerball|Q 중 궁극기 중심부 에어본|R_ready,Q_active,R_center_hits
34|space_control|W|an impassable wall of ice|이동 차단 지형 생성|W_ready,W_blocks_relevant_route
34|waveclear|R|damage her enemies and slow their advance|지속 범위 피해로 웨이브 처리|R_ready,minions_in_area,mana_available,damage_sufficient
35|mobility|Q|teleports to target location|은신 순간이동|Q_ready,Q_destination_available
35|space_control|W|fear and attack nearby enemies|설치형 공포 구역|W_ready,box_armed,box_covers_route
36|poke|Q|dealing damage to the first enemy hit based on their current health|원거리 첫 적중 대상 피해|Q_ready,Q_hits,safe_distance
36|damage_delivery|E|dealing additional damage based on his missing Health|잃은 체력 비례 공격 피해|E_ready,E_attack_hits
37|protection|W|temporary shield|회복 및 아군 보호막|W_ready,allies_in_aura
37|engage|R|stunning enemy champions|범위 기절로 교전 개시|R_ready,R_hits,followup_available
38|mobility|R|teleports to a nearby location|근거리 순간이동|R_ready,mana_available,R_destination_available
38|damage_delivery|R|also deal additional damage|연속 궁극기 사용 추가 피해|R_ready,R_stacks,mana_available,R_hits
39|mobility|Q|its cooldown refreshes|표식 또는 처치 조건 돌진 재사용|Q_ready,Q_valid_target
39|engage|E|stunned and Marked|두 칼날 사이 대상 기절|E_ready,E_hits,followup_available
41|scaling|Q|plundering Gold for each enemy unit killed|Q 처치 추가 골드|Q_ready,Q_kills_unit
41|space_control|R|bombard an area|범위 포격 둔화|R_ready,R_covers_relevant_area
42|poke|R|fires a missile toward his target location|미사일 견제|R_ammo_available,R_hits,safe_distance
42|vision_control|Q|reveals units in the area|지정 범위 유닛 공개|Q_ready,Q_reveals_relevant_units
43|protection|E|shield that absorbs incoming damage|아군 보호막|E_ready,E_ally_in_range
43|mobility|E|increases the Move Speed of the protected ally|보호 대상 이동 속도 증가|E_ready,E_ally_in_range
44|protection|R|making them invulnerable|지연 아군 무적|R_ready,R_delay_elapsed,allies_in_area
44|engage|E|stuns enemies|지연 기절 연계|E_ready,E_hits,followup_available
45|scaling|Q|ability power permanently|처치 주문력 영구 증가|Q_ready,Q_kills_units
45|space_control|E|creating a cage that Stuns enemies that pass through|통과 적 기절 경계|E_ready,E_covers_relevant_route
48|space_control|E|becoming impassable terrain|통행 차단 기둥|E_ready,E_blocks_relevant_route
48|damage_delivery|R|steals a percent of his target's Health|체력 및 방어 능력치 탈취|R_ready,R_target_in_range,followup_damage_available
50|displacement|E|pull all rooted champions closer|속박 챔피언 당김|E_ready,E_roots_champion,E_recast_available
50|vision_control|W|Champions hit are revealed|적중 챔피언 공개|W_ready,W_hits_champion
51|space_control|W|reveals and immobilizes the enemy champion|설치형 이동 불가 함정|W_charge_available,trap_armed,trap_covers_route
51|poke|Q|penetrating shot that deals physical damage|관통 투사체 견제|Q_ready,Q_hits,safe_distance
53|displacement|Q|dragging it back to them|적중 대상 당김|Q_ready,Q_hits
53|airborne|E|pop their target up in the air|강화 공격 에어본|E_ready,E_attack_hits
55|mobility|E|blinks to the target|대상 순간이동|E_ready,E_valid_target
55|damage_delivery|R|while she channels to the 3 nearest enemy champions|근처 챔피언 채널링 피해|R_ready,R_channel_maintained,R_enemies_in_area
56|vision_control|R|removes their ally vision|적 시야 제한|R_ready,R_vision_denial_relevant
56|engage|R|launch himself at a nearby enemy champion|궁극기 대상 진입|R_ready,R_target_in_range,followup_available
58|pick|W|stuns them for 0.75 seconds|공격 기절로 고립 대상 포착|W_ready,W_attack_hits,target_isolated,followup_available
58|mobility|E|Renekton dashes|돌진 이동|E_ready,E_route_available
60|pick|E|Stuns the first enemy unit hit|인간형 투사체 기절|human_form,E_ready,E_hits_champion,target_isolated,followup_available
60|mobility|E|descend upon target enemy|거미형 대상 접근|spider_form,E_ready,E_valid_target
63|damage_delivery|R|bounces up to 5 times|튕기는 범위 피해|R_ready,R_valid_targets
63|pick|Q|If the target is ablaze|불타는 적 기절|Q_ready,Q_hits,target_ablaze,target_isolated,followup_available
64|displacement|R|launching his target back|대상 발차기 강제 이동|R_ready,R_target_in_range
64|protection|W|If the ally is a champion, they are also shielded|아군 챔피언 보호막|W_ready,W_ally_in_range
67|damage_delivery|W|third consecutive attack or ability|동일 대상 세 번째 적중 최대 체력 비례 고정 피해|W_learned,third_consecutive_hit
67|displacement|E|knocking them back|대상 밀어냄|E_ready,E_target_in_range
68|space_control|R|wall of flames that damages and slows enemies|지속 피해 둔화 구역|R_ready,R_covers_relevant_area
68|damage_delivery|Q|dealing magic damage in a cone|전방 지속 피해|Q_ready,Q_enemies_in_area
69|counter_engage|W|Grounded enemies cannot use Movement abilities|이동기 사용 봉쇄 구역|W_ready,enemy_in_zone,enemy_engaging
69|damage_delivery|E|increased damage to Poisoned targets|중독 대상 추가 피해|E_ready,target_poisoned,E_target_in_range
72|displacement|R|victims will be dragged along|제압 후 대상 강제 이동|R_ready,R_hits
72|engage|E|slam them into the next wall|돌진 충돌 후 벽 기절|E_ready,E_hits_champion,E_wall_collision,followup_available
74|space_control|Q|lays down a rapid-fire cannon turret|설치 포탑으로 경로 압박|Q_charge_available,turret_covers_relevant_area
74|poke|W|fires long-range rockets|원거리 로켓 견제|W_ready,W_hits,safe_distance
75|scaling|Q|increasing the power of his future Siphoning Strikes|Q 처치 영구 피해 누적|Q_ready,Q_kills_unit
75|counter_engage|W|decelerating their Move Speed and Attack Speed|적 이동 및 공격 속도 감소|W_ready,W_target_in_range,enemy_engaging
76|poke|Q|gains damage as it flies|인간형 창 거리 비례 피해|human_form,Q_ready,Q_hits,safe_distance
76|protection|E|heal her allies|인간형 아군 회복|human_form,E_ready,E_ally_in_range
77|engage|E|first attack against each target will Stun|이동 후 공격 기절|E_ready,E_attack_hits,followup_available
77|space_control|R|damaging and slowing nearby enemies|범위 지속 둔화 피해|R_ready,R_covers_relevant_area
80|pick|W|dashes to a target, damaging and stunning|대상 돌진 기절|W_ready,W_target_in_range,target_isolated,followup_available
80|mobility|R|landing at a chosen location|지정 위치 장거리 이동|R_ready,R_destination_available,R_channel_completes
81|mobility|E|teleports to a target nearby location|근거리 순간이동|E_ready,E_destination_available
81|poke|Q|fires a damaging bolt of energy|투사체 견제|Q_ready,Q_hits,safe_distance
82|displacement|E|pulls all enemies in an area|범위 적 당김|E_ready,E_hits
82|pick|R|drags his victim to a different dimension|대상 격리|R_ready,R_target_in_range,R_resolves
83|space_control|W|destructible wall at target location|파괴 가능한 이동 차단 지형|W_ready,W_blocks_relevant_route
83|side_pressure|R|automatically raise Walkers from dead enemies|소환수로 사이드 웨이브 압박|R_ready,maiden_active,side_wave_available,pressure_safe
84|mobility|E|dash to the marked target|표식 대상 재진입|E_ready,E_marked_target,E_recast_available
84|disengage|W|becomes invisible and unable to be selected|연막 은신으로 이탈|W_ready,escape_route_available
85|mobility|E|gains Move Speed when entering this form|이동 속도 증가|E_ready,route_available
85|damage_delivery|R|strikes at nearby enemy champions|근접 범위 마법 피해|R_ready,R_enemies_in_area
86|waveclear|E|dealing physical damage to nearby enemies|회전 범위 웨이브 피해|E_ready,minions_in_area,damage_sufficient
86|scaling|W|increases his Armor and Magic Resist by killing enemies|처치 방어 능력치 누적|W_learned,units_killed
90|waveclear|E|they pass on to a nearby enemy unit|처치 시 피해 전이 웨이브 처리|E_ready,minions_in_transfer_range,damage_sufficient
90|pick|R|suppress an enemy champion|대상 제압으로 포착|R_ready,R_target_in_range,R_channel_maintained,followup_available
91|mobility|E|vaults over any terrain or structure|지형 넘기|E_ready,terrain_available
91|waveclear|W|return back to him|왕복 범위 피해로 웨이브 처리|W_ready,W_hits_minions,damage_sufficient
92|mobility|E|steps forward a short distance|짧은 이동|E_ready,E_route_available
92|engage|W|stunning nearby enemies|근접 범위 기절|W_ready,W_hits,followup_available
96|damage_delivery|W|percent of the target's maximum health|최대 체력 비례 공격 피해|W_ready,W_attacks_connect
96|poke|R|artillery shell at a great distance|원거리 포격 견제|R_ready,R_hits,mana_available,safe_distance
98|protection|R|shields target allied champion|아군 보호막 및 이동|R_ready,R_ally_target,R_channel_completes
98|engage|E|taunting enemies in his path|돌진 경로 도발|E_ready,E_hits,followup_available
99|protection|W|protecting them from enemy damage|아군 보호막|W_ready,W_hits_ally
99|pick|Q|binds and deals damage to up to two|투사체 속박|Q_ready,Q_hits,target_isolated,followup_available
101|poke|Q|long-range beam of energy|장거리 빔 견제|Q_ready,Q_hits,safe_distance
101|damage_delivery|R|numerous long-range barrages|장거리 연속 포격|R_ready,R_hits,cast_position_safe
102|engage|R|causing enemies along her path to flee|용 형태 도약 공포|R_ready,R_hits,followup_available
102|waveclear|Q|strikes both the target and the surrounding area|공격 주변 피해로 웨이브 처리|Q_ready,Q_hits_minions,damage_sufficient
103|pick|E|damages and charms an enemy it encounters|매혹 고립 대상 포착|E_ready,E_hits,target_isolated,followup_available
103|mobility|R|dashes forward|연속 돌진 이동|R_charge_available,R_route_available
104|vision_control|W|reduces sight range|연막으로 적 시야 제한|W_ready,W_enemies_in_smoke
104|mobility|E|dashes forward|돌진 이동|E_ready,E_route_available
105|airborne|R|knocking up the target|물고기 적중 후 에어본|R_ready,R_hits,R_delay_elapsed
105|mobility|E|becoming untargetable|도약 중 대상 지정 불가 이동|E_ready,E_route_available
106|engage|Q|damaging the first one he Attacks|이동 속도 증가 후 공격 기절|Q_ready,Q_attack_hits,followup_available
106|side_pressure|R|Enemy towers near his landing location become temporarily disabled|포탑 일시 비활성화 통한 압박|R_ready,R_tower_in_area,side_wave_available,pressure_safe
107|vision_control|R|revealing the nearest enemy champion|가장 가까운 적 챔피언 위치 공개|R_ready,R_reveal_relevant
107|pick|E|Ferocity effect: roots the target|강화 올가미 속박|E_ready,ferocity_full,E_hits,target_isolated,followup_available
110|poke|Q|extra range and damage the longer|충전 화살 장거리 피해|Q_ready,Q_charge_sufficient,Q_hits,safe_distance
110|engage|R|immobilizes the first enemy champion hit|첫 챔피언 속박 및 전이|R_ready,R_hits_champion,followup_available
112|space_control|W|Enemies who stay in the field for too long become stunned|둔화 및 지연 기절 구역|W_ready,W_covers_relevant_area
112|waveclear|E|all enemies in its path|직선 피해 웨이브 처리|E_ready,E_hits_minions,damage_sufficient
114|counter_engage|W|stuns them if Fiora blocked an immobilizing effect|이동 불가 효과 막고 반격 기절|W_ready,W_blocks_immobilize,W_hits_champion,enemy_engaging
114|mobility|Q|lunges in a direction|짧은 돌진 이동|Q_ready,Q_route_available
115|side_pressure|W|hexplode vulnerable enemy turrets|체력 조건 충족 포탑 파괴|W_ready,turret_vulnerable,pressure_safe
115|poke|Q|throws a bouncing bomb|튕기는 폭탄 견제|Q_ready,Q_hits,safe_distance
119|damage_delivery|Q|If Draven catches it|회전 도끼 회수 조건 공격 강화|Q_ready,Q_attacks_connect,axe_caught
119|displacement|E|knocking them aside|경로 적 밀어냄|E_ready,E_hits
120|engage|R|causing nearby enemies to flee in terror|돌진 후 범위 공포|R_ready,R_hits,followup_available
120|displacement|E|next attack knocks the target back|이동 후 강화 공격 밀어냄|E_ready,E_attack_hits
121|damage_delivery|Q|Damage increased on|고립 대상 추가 피해|Q_ready,Q_target_in_range,target_isolated
121|mobility|E|leaps to an area|지정 범위 도약|E_ready,E_route_available
122|displacement|E|pulls them to him|범위 적 당김|E_ready,E_hits
122|damage_delivery|R|increased for each stack of Hemorrhage|출혈 중첩 비례 고정 피해|R_ready,R_target_in_range,hemorrhage_stacks
126|poke|E|missile speed, range, and damage will increase|캐논 Q를 관문에 통과시켜 견제|cannon_form,E_ready,Q_ready,Q_through_gate,Q_hits,safe_distance
126|displacement|E|knocks them back a short distance|해머 대상 밀어냄|hammer_form,E_ready,E_target_in_range
127|pick|R|the target is frozen solid, stunning it|대상 지정 기절 포착|R_ready,R_enemy_in_range,target_isolated,followup_available
127|mobility|E|transports Lissandra to the claw's current location|얼음 갈퀴 위치 이동|E_ready,E_recast_available
131|displacement|R|draws in all nearby enemies|주변 적 당김|R_ready,R_hits
131|mobility|E|dashing to an enemy|대상 돌진|E_ready,E_target_in_range
133|vision_control|W|reveal a large area nearby|주변 넓은 지역 공개|W_ready,W_reveal_relevant
133|mobility|R|fly around at great speed|빠른 이동|R_ready,R_active,route_available
134|displacement|E|knocks enemies and Dark Spheres back|적과 구체 밀어냄|E_ready,E_hits
134|pick|E|Enemies hit by Dark Spheres become stunned|구체 연계 기절|E_ready,sphere_positioned,E_sphere_hits,target_isolated,followup_available
136|scaling|E|Stardust increases Singularity's area|별가루에 따른 기능 강화|E_learned,stardust_collected
136|mobility|W|flies over terrain|지형 통과 비행|W_ready,W_route_available
141|mobility|E|walk through terrain|지형 통과 이동|E_ready,E_route_available
141|damage_delivery|Q|dashes, then slashes. Both deal damage|돌진과 회전 피해|Q_ready,Q_hits
142|poke|Q|Deals more damage the longer it flies|투사체 비행 거리 비례 피해|Q_ready,Q_hits,safe_distance
142|pick|E|then fall asleep|수면 고립 대상 포착|E_ready,E_hits,sleep_applied,target_isolated,followup_available
143|airborne|R|knocking them airborne|지연 범위 에어본|R_ready,R_hits
143|space_control|E|rooting enemies they come across|경로 속박 및 식물 둔화|E_ready,E_covers_relevant_route
145|mobility|R|dashes near an enemy champion|적 챔피언 주변 돌진|R_ready,R_valid_target,R_destination_available
145|poke|W|shoots a long range missile|원거리 미사일 견제|W_ready,W_hits,safe_distance
147|protection|W|Shields and Hastes nearby allies|주변 아군 보호막|W_ready,allies_in_area
147|engage|R|charms enemies hit, refreshing the range|적중 매혹 및 사거리 연장|R_ready,R_hits,followup_available
150|displacement|R|throws everything around him in a chosen direction|메가 나르 범위 강제 이동|mega_form,R_ready,R_hits
150|mobility|E|leaps to a location|도약 이동|E_ready,E_route_available
154|airborne|R|knocking up enemies hit|연속 범위 에어본|R_ready,R_hits
154|mobility|E|launching himself forward|장거리 도약 이동|E_ready,E_route_available
161|airborne|E|knocking up enemies|범위 에어본|E_ready,E_hits
161|damage_delivery|R|channelled beam that follows the cursor|채널링 빔 피해|R_ready,R_channel_maintained,R_hits
163|displacement|W|throws enemies within it in a direction|범위 강제 이동|W_ready,W_hits
163|counter_engage|E|If enemies dash through it or are knocked through it|이동 경로 지뢰 기절|E_ready,enemy_dash_or_displacement_through_mines,enemy_engaging
164|airborne|E|knocking up enemy champions upon landing|벽 도약 에어본|E_ready,wall_available,E_hits_champion
164|pick|R|anchoring them to the area|대상 격리 구역|R_ready,R_target_in_range,target_isolated,followup_available
166|mobility|E|swings around it|지형 갈고리 이동|E_ready,terrain_available,E_route_available
166|damage_delivery|R|dealing damage based on missing health|잃은 체력 비례 연속 투사체 피해|R_ready,R_hits_target
200|airborne|W|damaging, knocking up, and slowing|범위 에어본|W_ready,W_hits
200|side_pressure|R|summon Void remora|공허 에픽 몬스터 산호 조건 소환수 압박|void_epic_coral_consumed,true_form_active,side_wave_available,pressure_safe
202|pick|W|they are rooted|선행 피해 대상 속박|W_ready,W_hits_champion,target_recently_damaged,target_isolated,followup_available
202|poke|R|fire 4 super shots at extreme range|초장거리 사격 견제|R_ready,R_hits,safe_distance
203|protection|R|nothing can die|구역 내 죽음 방지|R_ready,ally_in_zone,death_prevention_relevant
203|mobility|Q|tumbles and shoots|짧은 이동|Q_ready,Q_route_available
221|mobility|E|vault and grind over any terrain|지형 통과 이동|E_ready,E_route_available
221|damage_delivery|R|chains lightning between enemies|과충전 연쇄 공격 피해|R_ready,R_active,attacks_connect
222|waveclear|Q|attacks with Fishbones deal area of effect damage|로켓 범위 공격 웨이브 처리|rocket_form,minions_in_area,mana_available,damage_sufficient
222|space_control|E|rooting them in place|설치형 속박 구역|E_ready,E_armed,E_covers_relevant_route
223|airborne|W|knocking up all enemies in an area|지정 범위 에어본|W_ready,W_hits
223|protection|R|shielding them if they are an ally|아군 삼키기 및 보호막|R_ready,R_ally_in_range
233|engage|R|fearing other surrounding enemies|적중 대상 추격과 주변 공포|R_ready,R_hits,followup_available
233|displacement|E|fully charged scream knocks foes back|완전 충전 밀어냄|E_ready,E_fully_charged,E_hits
234|pick|W|stuns the first enemy hit|돌진 투사체 기절|W_ready,W_hits,target_isolated,followup_available
234|mobility|R|teleports to a nearby location|근거리 순간이동|R_ready,R_destination_available
235|protection|R|global beam that shields allies|전역 빔 아군 보호막|R_ready,R_hits_ally
235|pick|W|rooting them and everything nearby|지연 범위 속박|W_ready,W_hits,target_isolated,followup_available
236|mobility|E|quickly dashes a short distance|짧은 돌진|E_ready,E_route_available
236|damage_delivery|R|unleashes a torrent of shots|연속 사격 피해|R_ready,R_hits
238|mobility|W|switch positions with this shadow|그림자 위치 교환|W_ready,shadow_active,W_recast_available
238|damage_delivery|R|repeating a portion of all the damage|표식 기간 피해 일부 재현|R_ready,R_target_in_range,followup_damage_available
240|engage|R|locks onto and rams the first enemy champion encountered|돌격 충돌 교전 개시|mounted,R_ready,R_hits_champion,followup_available
240|displacement|Q|yanked toward Kled|사슬 유지 후 당김|mounted,Q_ready,Q_hits,Q_tether_maintained
245|space_control|W|If Ekko enters the anomaly|지연 구역 진입 기절|W_ready,W_zone_formed,Ekko_enters_zone,enemies_in_zone
245|disengage|R|returns to whenever he was a few seconds ago|과거 위치로 복귀|R_ready,return_position_safe
246|engage|R|stunning and damaging nearby enemies|지형 원소 폭발 기절|R_ready,R_hits_element,R_hits_enemies,followup_available
246|mobility|W|dashes to a location|지정 위치 이동|W_ready,W_route_available
266|displacement|W|dragged to the center|충격 구역 이탈 실패 대상 당김|W_ready,W_hits,target_remains_in_area
266|mobility|E|he dashes in a direction|짧은 돌진 이동|E_ready,E_route_available
267|airborne|R|knocks up, slows, and damages enemies|파도 경로 에어본|R_ready,R_hits
267|protection|W|healing allies and damaging enemies|아군 회복|W_ready,W_hits_ally
268|displacement|R|knocking back and damaging enemies|병사 벽으로 밀어냄|R_ready,R_hits
268|damage_delivery|W|attacks deal magic damage to enemies in a line|병사 사거리 내 직선 공격 피해|soldiers_active,targets_in_soldier_range,attacks_connect
350|protection|E|she passes it to her ally instead|부착 아군 보호막|E_ready,attached_to_ally
350|mobility|W|dashes to a target ally|아군 대상 부착 이동|W_ready,W_ally_in_range
360|counter_engage|W|destroying enemy missiles|적 투사체 제거로 진입 대응|W_ready,interceptable_missile_in_area,enemy_engaging
360|damage_delivery|R|shooting all enemies surrounding her|근접 범위 연속 사격|R_ready,R_cast_requirement_met,R_enemies_in_area
420|damage_delivery|E|echo a percentage of the damage|영혼 피해 일부 본체 전달|E_ready,E_hits,spirit_damage_available
420|space_control|R|A Tentacle spawns for each enemy champion hit|적중 범위 촉수 생성 위협|R_ready,R_hits_champions,tentacles_cover_area
421|airborne|W|Unburrow to knock up|잠복 해제 에어본|burrowed,W_ready,W_hits
421|mobility|E|creates a re-usable, long lasting tunnel|잠복 터널 이동|burrowed,E_ready,tunnel_route_available
427|protection|E|places a shield on an ally|아군 보호막|E_ready,E_ally_in_range
427|engage|Q|allies can dash to the rooted target|속박 대상 아군 접근 지원|Q_ready,Q_hits,ally_dash_available,followup_available
429|vision_control|W|revealing the area in front of it|정찰 경로 공개|W_ready,W_scouts_relevant_area
429|displacement|R|knocking enemy champions back|계약 아군 이동 후 적 밀어냄|R_ready,oathsworn_in_range,ally_dash_hits
432|mobility|E|Allies and enemies alike can take a one-way trip|지형 통과 통로|E_ready,terrain_available,portal_route_safe
432|space_control|R|putting all champions, minions, monsters, and turrets hit into stasis|지정 범위 정지 효과|R_ready,R_hits_relevant_units
498|damage_delivery|E|calls back all her dropped Feathers|깃털 회수 경로 피해|E_ready,feathers_positioned,E_hits
498|disengage|R|becoming untargetable|대상 지정 불가 중 이탈|R_ready,escape_route_available
517|mobility|E|pulling himself to an enemy he hits|돌진 및 사슬 적중 접근|E_ready,E_route_available
517|damage_delivery|Q|magical energy explodes from the intersection point|교차점 지연 폭발 피해|Q_ready,Q_explosion_hits
518|airborne|R|knocking up all nearby enemies|준비 후 근접 범위 에어본|R_ready,R_hits
518|pick|E|roots everything it passes through|경로 속박으로 고립 대상 포착|E_ready,E_hits,target_isolated,followup_available
523|poke|Q|Calibrum (Rifle): Long range shot|칼리브럼 장거리 사격|calibrum_main,Q_ready,Q_hits,safe_distance
523|pick|Q|Root all enemies slowed by this weapon|중력포 둔화 대상 속박|gravitum_main,Q_ready,target_gravitum_slowed,target_isolated,followup_available
555|displacement|Q|pulls an enemy towards him|대상 당김|Q_ready,Q_pull_hits
555|mobility|E|dashes and leaves behind a phantom|돌진 이동|E_ready,E_route_available
711|mobility|R|Recast to dash to them|표식 대상 재시전 이동|R_ready,R_hits,R_recast_available
711|space_control|E|damaging and slowing zone|둔화 피해 구역|E_ready,E_covers_relevant_area
777|airborne|Q|At 2 stacks|두 중첩 돌진 에어본|Q_ready,Q_two_stacks,Q_hits
777|displacement|R|pulls all enemies hit towards him|경로 적 당김|R_ready,R_hits
799|engage|R|suppresses them upon her arrival|원거리 대상 진입 제압|R_ready,R_hits_champion,followup_available
799|damage_delivery|Q|dealing bonus damage to the first enemy hit|재시전 첫 적중 대상 추가 피해|Q_ready,Q_recast_available,Q_hits
800|protection|W|shields and grants move speed to Mel and her allies|아군 보호막|W_ready,allies_in_area
800|space_control|E|rooting those at its center|중심 속박 및 주변 둔화|E_ready,E_covers_relevant_area
804|damage_delivery|Q|her Attacks spread to nearby enemies|공격 확산 피해|Q_ready,Q_attacks_connect
804|mobility|E|she instead dashes in a direction|일반 이동 속도 또는 초월 상태 돌진|E_ready,E_route_available
805|mobility|E|teleports to a location before dashing|순간이동 후 돌진 공격|E_ready,E_destination_available
805|scaling|R|gains additional power for sealing away enemy champions|적 챔피언 봉인에 따른 강화|R_ready,R_seals_champion
875|displacement|R|carries an enemy champion through the air|적 챔피언 이동 후 내려찍기|R_ready,R_target_in_range
875|engage|E|stunning them|양쪽 적 당김 기절|E_ready,enemies_on_both_sides,E_hits,followup_available
876|engage|R|with Dream Dust on them|표식 대상 지연 수면|R_ready,dream_dust_on_targets,sleep_applied,followup_available
876|mobility|Q|stacking Move Speed|적중 누적 이동 속도|Q_learned,move_speed_stacks,route_available
887|mobility|E|dashes a short distance|짧은 돌진|E_ready,E_route_available
887|damage_delivery|Q|true damage to units in the center|중심 범위 고정 피해|Q_ready,Q_center_hits
893|mobility|W|leaps in a direction of her choosing|도약 이동|W_ready,W_route_available
893|space_control|R|creates an area that slows enemies within it|범위 둔화 구역|R_ready,R_covers_relevant_area
895|protection|W|Any allies she touches|접촉 아군 공격 회피 부여|W_ready,W_touches_ally
895|displacement|R|pulling them closer|주변 적 당김|R_ready,R_hits
897|protection|E|both gain a shield|아군 대상 돌진 보호막|E_ready,E_ally_in_range
897|displacement|R|launching them through any wall|대상 벽 통과 강제 이동|R_ready,R_target_in_range
901|scaling|Q|As he gains more stacks, this ability becomes more powerful|중첩에 따른 Q 강화|Q_learned,stacks_collected
901|mobility|E|takes flight ignoring terrain|지형 통과 비행|E_ready,E_route_available
902|protection|R|heal and remove crowd control effects|범위 아군 회복 군중제어 해제|R_ready,allies_in_range
902|displacement|Q|knocks back an enemy|투사체 적 밀어냄|Q_ready,Q_hits
904|airborne|Q|knock up his target|재시전 강화 공격 에어본|Q_ready,Q_recast_available,Q_attack_hits
904|displacement|W|pulls them toward him|범위 적 당김|W_ready,W_hits
910|space_control|R|expanding painting that slows and damages nearby enemies|적 중심 확장 둔화 구역|R_ready,R_hits_champion,R_covers_relevant_area
910|damage_delivery|R|vision explodes after reaching its maximum size|확장 완료 또는 대상 사망 시 폭발|R_ready,R_hits_champion,R_explodes_on_targets
950|mobility|E|dashes and damages enemies|돌진 이동|E_ready,E_route_available
950|damage_delivery|Q|bonus damage if the target is already bleeding|출혈 대상 추가 피해|Q_ready,Q_hits,target_bleeding`;
const registry=new Map();
for(const line of data.split('\n')){
 const [id,fn,slot,anchor,explanation,conditions]=line.split('|');
 if(!registry.has(id))registry.set(id,[]);
 registry.get(id).push({fn,slot,anchor,explanation,conditions:conditions.split(',')});
}
export function broadReviewedProfile(record){
 if(record.version!=='16.24.1')return null;
 const rows=registry.get(record.champion),source=record.languages?.en_US;
 if(!rows||!source?.sha256||!source?.source)return null;
 const spells=source.data?.spells;
 if(!Array.isArray(spells)||spells.length!==4)return null;
 const capabilities=rows.filter(r=>String(spells['QWER'.indexOf(r.slot)]?.description??'').includes(r.anchor)).map(r=>({
  function:r.fn,state:'supported',slot:r.slot,conditions:r.conditions.map(c=>'$provider.'+c),
  sources:[source.source],sourceDigest:source.sha256,evidenceAnchor:r.anchor,explanation:r.explanation
 }));
 return capabilities.length?{champion:record.champion,version:record.version,scope:'patch_reviewed',reviewedBy:'stored official description inspection',reviewedAt:'2026-12-22',capabilities}:null;
}
export function broadReviewCoverage(){return [...registry].map(([champion,rows])=>({champion,expected:rows.length}));}
