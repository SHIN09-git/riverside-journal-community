export const propKinds = [
  'pine','oak','entry-grove','shelter-grove','roadside-grove','cottage','lodge','stall','well','fence',
  'rock','barrel','crate','dock','garden','log','ruin','boat','lantern',
  'waypost','bench','verge','broken-banner','sparring-post','wall-fragment'
] as const;
export type PropKind = (typeof propKinds)[number];

export const siteSoundscapes = ['quiet-field','roadside-inn','ruined-post','intentionally-quiet',
  'tidal-quay','working-mill','deep-wood','hollow-quarry','desert-wind'] as const;
export type SiteSoundscape = (typeof siteSoundscapes)[number];

type SceneRecipe = {
  use:string;
  palette:string;
  local:string;
  atmosphere:string;
  soundscape:SiteSoundscape;
  props:readonly (readonly [kind:PropKind, x:number, y:number])[];
};

// Positions are fractions of the site's width and height. The composer can omit
// a piece when its feet, canopy or interaction clearance would overlap the map.
export const siteRecipes = {
  'recipe/village-arrival-v1':{
    use:'村庄或驿站入口',palette:'暖土路、橡树、旧木',
    local:'先铺两格净宽的进场路。已有过水路用 b 桥格。',
    atmosphere:'轻微风声',soundscape:'quiet-field',
    props:[['entry-grove',.23,.29],['waypost',.68,.60],['verge',.36,.71],['verge',.70,.78]]
  },
  'recipe/ivy-waystation-v1':{
    use:'向导或接待点',palette:'青绿橡树、浅木和旧布',
    local:'接待人使用本地已有人物，周围留一格。路牌为布景。',
    atmosphere:'安静的接待点',soundscape:'intentionally-quiet',
    props:[['shelter-grove',.24,.31],['waypost',.73,.53],['bench',.76,.65],['verge',.37,.64],['verge',.77,.36]]
  },
  'recipe/inn-courtyard-v1':{
    use:'旅店、商队落脚点或庭院演出',palette:'木、暖灯、草边',
    local:'保留门前和人群的空间。粮架 grain-sacks 或舞台 music-stage 另放。',
    atmosphere:'微风和炉火声。演出可选 market-reel。',soundscape:'roadside-inn',
    props:[['lodge',.24,.32],['lantern',.30,.55],['bench',.73,.48],['barrel',.81,.30],['verge',.74,.72]]
  },
  'recipe/guard-training-v1':{
    use:'训练空地、守卫哨点或决斗场',palette:'旧木、青灰低石',
    local:'训练桩为布景。可执行的练习用当地交谈和合法遭遇，周围留退路。',
    atmosphere:'轻微风声',soundscape:'quiet-field',
    props:[['fence',.20,.31],['sparring-post',.75,.40],['rock',.26,.59],['verge',.74,.72]]
  },
  'recipe/banner-pass-v1':{
    use:'关隘、废堡或山口',palette:'青灰砌石、收暗的旧旗',
    local:'战场与通行缺口留净空。可开启的门另放 barred-door。',
    atmosphere:'风声和旧旗摆动声',soundscape:'ruined-post',
    props:[['wall-fragment',.22,.32],['broken-banner',.75,.39],['wall-fragment',.75,.61],['verge',.26,.73]]
  },
  'recipe/roadside-clue-v1':{
    use:'路边线索、失物或追踪的起点',palette:'浅土、低草、小橡树',
    local:'另放可以查看的当地线索。箱子与草丛用来框出位置。',
    atmosphere:'轻微风声',soundscape:'quiet-field',
    props:[['roadside-grove',.23,.31],['crate',.75,.45],['log',.23,.64],['verge',.75,.70]]
  }
} as const satisfies Record<string,SceneRecipe>;

export type SiteRecipeId = keyof typeof siteRecipes;
export const siteRecipeIds = Object.keys(siteRecipes) as SiteRecipeId[];
