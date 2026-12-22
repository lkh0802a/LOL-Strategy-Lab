// Narrow, conditional functions reviewed against stored 16.24.1 English Riot spell descriptions.
// Hash is the snapshot source digest; this is not an empirical performance classifier.
// Missing functions are unknown, not absent.
const reviewed = {
  "12": {
    "sha": "a19f9dde3255cedbbbf98c9ceae2926982d50732d66b9c28cad5706fac0ae3a2",
    "caps": [
      [
        "airborne",
        "Q",
        "근접 범위 적을 공중에 띄움",
        [
          "Q_ready",
          "Q_hits"
        ]
      ],
      [
        "displacement",
        "W",
        "대상을 밀어냄",
        [
          "W_ready",
          "W_hits"
        ]
      ]
    ]
  },
  "22": {
    "sha": "ed96a5b99ae8790efec20e3ae0ed6825e8e5532e17f19bafdeae71f501aec124",
    "caps": [
      [
        "vision_control",
        "E",
        "정찰용 매를 보내 지정 경로를 확인",
        [
          "E_ready",
          "E_scans_relevant_area"
        ]
      ],
      [
        "pick",
        "R",
        "적 챔피언 적중 시 기절로 고립된 대상 포착 가능",
        [
          "R_ready",
          "R_hits",
          "target_isolated",
          "followup_available"
        ]
      ]
    ]
  },
  "32": {
    "sha": "7f42ca9314b7b8aa468ed29d8b1b608116c8716f5e55af1fce1fd4626783283f",
    "caps": [
      [
        "engage",
        "Q",
        "붕대 적중 시 대상에게 이동하고 기절시킴",
        [
          "Q_ready",
          "Q_hits",
          "followup_available"
        ]
      ]
    ]
  },
  "40": {
    "sha": "af56852ff17353d562411297529335f20d255f309ece1fe238c478d9ef100759",
    "caps": [
      [
        "protection",
        "E",
        "아군 챔피언에게 보호막 제공",
        [
          "E_ready",
          "E_ally_in_range"
        ]
      ],
      [
        "disengage",
        "R",
        "주변 적을 밀어내 이탈 공간을 만들 수 있음",
        [
          "R_ready",
          "R_hits",
          "escape_route_available"
        ]
      ]
    ]
  },
  "57": {
    "sha": "6175aeceb81ffd0bddfec2a9c49c3c3129ee6c7dcd871e18114bcddeebc2b62e",
    "caps": [
      [
        "engage",
        "W",
        "대상에게 돌진하여 속박",
        [
          "W_ready",
          "W_target_in_range",
          "followup_available"
        ]
      ],
      [
        "space_control",
        "R",
        "전진하는 가시 벽으로 경로에 있는 적을 속박",
        [
          "R_ready",
          "R_covers_relevant_area"
        ]
      ]
    ]
  },
  "59": {
    "sha": "bf39f0fe7686c4918e9e75c15e2c818fca11188c7afc7ca1ff976f7c360649c8",
    "caps": [
      [
        "airborne",
        "Q",
        "깃발 방향 Q 이동 경로의 적을 공중에 띄움",
        [
          "Q_ready",
          "flag_placed",
          "EQ_hits"
        ]
      ],
      [
        "space_control",
        "R",
        "대상 주변에 지형을 생성",
        [
          "R_ready",
          "R_target_in_range",
          "arena_restricts_target"
        ]
      ]
    ]
  },
  "62": {
    "sha": "b6606e781d31ee078f6c0b28e6f06f242b28c207a8a81425a60cbe3e3252d632",
    "caps": [
      [
        "airborne",
        "R",
        "회전 공격 적중 시 공중에 띄움",
        [
          "R_ready",
          "R_hits"
        ]
      ],
      [
        "mobility",
        "W",
        "지정 방향으로 이동하고 은신",
        [
          "W_ready",
          "W_route_available"
        ]
      ]
    ]
  },
  "78": {
    "sha": "17c6a110d23ec8717e3aff3b69e03a3d8a415811dd9f330e5aac400c4629857e",
    "caps": [
      [
        "counter_engage",
        "W",
        "주변 적의 차단 가능한 돌진을 저지",
        [
          "W_ready",
          "enemy_interruptible_dash_in_zone"
        ]
      ],
      [
        "displacement",
        "E",
        "대상에게 돌진하여 밀어냄",
        [
          "E_ready",
          "E_target_in_range"
        ]
      ],
      [
        "disengage",
        "R",
        "적을 멀리 밀어내 이탈 가능",
        [
          "R_ready",
          "R_hits",
          "escape_route_available"
        ]
      ]
    ]
  },
  "79": {
    "sha": "f657d979847a8a1a049a4c57da23daf24675fd7284420c52cf29dd5c52fe6dae",
    "caps": [
      [
        "displacement",
        "R",
        "폭발 범위 적을 밀어냄",
        [
          "R_ready",
          "R_hits"
        ]
      ],
      [
        "engage",
        "E",
        "충돌한 적과 주변 적을 기절시킴",
        [
          "E_ready",
          "E_hits",
          "followup_available"
        ]
      ]
    ]
  },
  "89": {
    "sha": "9fb6ee5d5f0114101b25f1f91f319ee5edae806ed481f98a9fac03eb900a7e96",
    "caps": [
      [
        "engage",
        "E",
        "마지막 적중 챔피언에게 이동하며 이동 불가 부여",
        [
          "E_ready",
          "E_hits_champion",
          "followup_available"
        ]
      ],
      [
        "pick",
        "R",
        "중앙에 적중한 적 기절",
        [
          "R_ready",
          "R_center_hits",
          "target_isolated",
          "followup_available"
        ]
      ]
    ]
  },
  "111": {
    "sha": "87331ecc7fe30503066ede3531a9f894a88cd61cd9b4e18d2c8a3517893fb9f7",
    "caps": [
      [
        "airborne",
        "R",
        "대상을 추적하는 충격파로 공중에 띄움",
        [
          "R_ready",
          "R_target_in_range",
          "R_resolves"
        ]
      ],
      [
        "engage",
        "Q",
        "적과 자신을 서로 끌어당김",
        [
          "Q_ready",
          "Q_hits_enemy",
          "followup_available"
        ]
      ]
    ]
  },
  "113": {
    "sha": "f46dbeca3126626113a65f14e1e1b343f1b977e7515768f5669a6f81955f4383",
    "caps": [
      [
        "airborne",
        "Q",
        "돌진 경로 적을 공중에 띄움",
        [
          "Q_ready",
          "Q_hits"
        ]
      ],
      [
        "engage",
        "R",
        "첫 적중 챔피언을 기절시킴",
        [
          "R_ready",
          "R_hits_champion",
          "followup_available"
        ]
      ]
    ]
  },
  "117": {
    "sha": "39222dec61f6f031c7c9a5e7c68da595b682e41a82cebaace3d2a5319c7b665a",
    "caps": [
      [
        "protection",
        "E",
        "아군에게 보호막 제공",
        [
          "E_ready",
          "E_ally_in_range"
        ]
      ],
      [
        "airborne",
        "R",
        "대상 아군 주변 적을 공중에 띄움",
        [
          "R_ready",
          "R_ally_in_range",
          "R_hits"
        ]
      ]
    ]
  },
  "201": {
    "sha": "ae4f2ea2f934b389eaa87a65a750513a3edc2be296d77bbda1e23ef96be62ad8",
    "caps": [
      [
        "protection",
        "E",
        "방향을 정해 투사체를 가로막음",
        [
          "E_ready",
          "E_intercepts_projectile"
        ]
      ],
      [
        "airborne",
        "R",
        "근처 및 직선 경로 적을 공중에 띄움",
        [
          "R_ready",
          "R_hits"
        ]
      ]
    ]
  },
  "254": {
    "sha": "ec9c6bdb01cf51f83c04457dd55e4688c494c62bfc2c1fcde9cee1f333328310",
    "caps": [
      [
        "airborne",
        "R",
        "대상에 접근하여 공중에 띄움",
        [
          "R_ready",
          "R_target_in_range",
          "R_resolves"
        ]
      ],
      [
        "engage",
        "R",
        "적 대상에게 접근하고 공중에 띄워 교전 시작 가능",
        [
          "R_ready",
          "R_target_in_range",
          "R_resolves",
          "followup_available"
        ]
      ]
    ]
  },
  "412": {
    "sha": "4f4169237a6e408330f2fccd2a7f242243c7636ecf240e2884bb58c637e3ff57",
    "caps": [
      [
        "displacement",
        "E",
        "적중한 적을 지정 방향으로 이동시킴",
        [
          "E_ready",
          "E_hits"
        ]
      ],
      [
        "protection",
        "W",
        "랜턴으로 아군 보호막 및 이동 수단 제공",
        [
          "W_ready",
          "W_ally_in_range"
        ]
      ],
      [
        "pick",
        "Q",
        "적을 속박하고 당겨 포착 가능",
        [
          "Q_ready",
          "Q_hits",
          "target_isolated",
          "followup_available"
        ]
      ]
    ]
  },
  "497": {
    "sha": "9bffbdab2b23342e5b92944aad61bf6c0c7cd93aa1d909fbf8c94b2169b03ae0",
    "caps": [
      [
        "airborne",
        "W",
        "이동한 위치 주변 적을 공중에 띄움",
        [
          "W_ready",
          "W_hits"
        ]
      ],
      [
        "engage",
        "R",
        "접촉한 적을 매혹하여 교전 개시 가능",
        [
          "R_ready",
          "R_touches_enemy",
          "followup_available"
        ]
      ],
      [
        "protection",
        "E",
        "아군에게 이동해 보호막 제공",
        [
          "E_ready",
          "E_ally_in_range"
        ]
      ]
    ]
  },
  "516": {
    "sha": "cfde2f890db3f49ce24842929fafa4aaea2a52e2bdf64abab91830b8aca0a9ad",
    "caps": [
      [
        "airborne",
        "R",
        "정령 방향을 전환하여 적을 공중에 띄움",
        [
          "R_ready",
          "R_recast_hits_elemental",
          "R_redirect_hits"
        ]
      ],
      [
        "engage",
        "R",
        "정령 재시전으로 교전 개시 가능",
        [
          "R_ready",
          "R_recast_hits_elemental",
          "R_redirect_hits",
          "followup_available"
        ]
      ]
    ]
  },
  "526": {
    "sha": "a4f9a07858b1b7cd41a16b627c58afc644e8c9a1dd82b63a2311e80c8eed2ec1",
    "caps": [
      [
        "airborne",
        "W",
        "탑승 상태에서 하강하여 적을 공중에 띄움",
        [
          "W_ready",
          "mounted",
          "W_hits"
        ]
      ],
      [
        "displacement",
        "R",
        "주변 적을 자신 방향으로 당김",
        [
          "R_ready",
          "R_hits"
        ]
      ]
    ]
  },
  "888": {
    "sha": "2c209ef205474101e8b16c803d2fce14d3578715c87a02bfdb147a193c2b9781",
    "caps": [
      [
        "protection",
        "E",
        "미사일이 적중하는 아군에게 보호막 제공",
        [
          "E_ready",
          "E_hits_ally"
        ]
      ],
      [
        "displacement",
        "Q",
        "속박한 대상을 재시전으로 던짐",
        [
          "Q_ready",
          "Q_hits",
          "Q_recast_available"
        ]
      ]
    ]
  }
};
export function additionalReviewedProfile(record){
 const entry=Object.hasOwn(reviewed,record.champion)?reviewed[record.champion]:null;
 if(record.version!=='16.24.1'||!entry||record.languages?.en_US?.sha256!==entry.sha)return null;
 return {champion:record.champion,version:record.version,scope:'patch_reviewed',reviewedBy:'official stored description inspection',reviewedAt:'2026-12-22',capabilities:entry.caps.map(([fn,slot,explanation,conditions])=>({function:fn,state:'supported',slot,conditions:conditions.map(c=>'$provider.'+c),sources:[record.languages.en_US.source],explanation}))};
}
