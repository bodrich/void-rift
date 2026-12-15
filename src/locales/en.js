export default {
  locale:'en-US',decimalPoint:'.',second:'s',meter:'m',speedUnit:'m/s',
  title:'VOID RIFT — Blue Orbit',mainMenu:'Main menu',radar:'Radar',
  heading:'Heading',boost:'Boost',shield:'Shield',hull:'Hull',bossHull:'Boss hull',bossShield:'Boss shield',
  pause:'Pause',close:'Close',level:'Level',xp:'XP',energy:'Energy',
  wave:'Wave',boss:'Boss',superboss:'Superboss',items:'3–7 items',toHangar:'Go to hangar',
  vector:'VX-07 Vector',space:'Space',leftClick:'LMB',
  waveOf:(wave,total)=>`Wave ${wave} of ${total}`,
  bossName:(type,name)=>`${type} · ${name}`,
  waveCleared:n=>`Wave ${n} cleared`,
  menu:{
    bay:'Hangar',hold:'Cargo hold',fleet:'Fleet',journal:'Logbook',map:'Chapters',radio:'Comms',
    profile:'Profiles',controls:'Controls',settings:'Settings',cash:'Credits',full:'Fullscreen',
    sound:'Sound',campaign:'Campaign',arena:'Training',pilot:'Pilot',slot:'Profile',modes:'Game modes',
    openHangar:'Open hangar',inHold:'Equipment in cargo hold',briefings:'Station B2 briefings',
    chapters:'Chapters cleared',kills:'Total kills',balance:'Balance',
    credits:'Earn credits for each wave you clear. Spend them on upgrades in the hangar.'
  },
  power:{
    title:'Power',help:'How ship power is calculated',
    training:'This is your training ship. Your regular loadout is still in the hangar.',
    factors:'Power depends on your hull, equipped gear and upgrades. Cargo and perks don’t count.',
    recommended:(boss,value)=>`We recommend ${value} power to take on ${boss}.`,
    minimum:'You can start a chapter at any power level.'
  },
  charge:{
    cost:n=>`Energy cost — ${n}`,help:'Energy for campaign runs',next:'+1 in',empty:'Out of energy',
    available:'Available',
    flight:n=>`A campaign run costs ${n} energy. If you leave a chapter, your next run starts at wave 1.`,
    refill:n=>`You recover 1 energy every ${n} minutes, even while the game is closed.`,
    free:'Training costs no energy.'
  },
  campaign:{
    chapter:'Chapter',chapterOf:(i,total)=>`Chapter ${i} of ${total}`,locked:'Locked',
    select:'Select chapter',carousel:'Carousel',prev:'Previous chapter',next:'Next chapter',
    bosses:'Boss waves',best:'Best',route:'Bosses by wave',reward:'Reward',
    bossWave:n=>`Wave ${n} boss`,bounty:(wave,boss,prize)=>`Wave ${wave}. ${boss}. Reward — ${prize}`,
    unavailable:'Chapter locked',replay:'Replay chapter',launch:'Start run',
    prerequisite:name=>`Clear ${name} first`,waves:n=>`${n} waves in one run`,
    recommended:'Recommended',rating:'Recommended power',ratingTip:'Recommended power for the final boss',
    enemies:'Enemies and rewards',intel:'Intel'
  },
  run:{
    earned:'Earned',collected:'Items collected',resume:'Resume',end:'End run',exit:'Back to menu',
    keep:'You keep your credits, loot and best score. Your next run starts at wave 1 with no perks.',
    clear:'Chapter complete',lost:'Ship lost',victory:'Victory',defeat:'Defeat',
    unlocked:name=>`${name} unlocked.`,all:'You’ve cleared every chapter. You can now replay any of them.',
    loot:'Your loot is in the cargo hold. Equip it in the hangar.',
    turret:n=>`Clear wave ${n} to earn a turret.`,
    kills:'Ships destroyed',waves:'Waves cleared',received:'Earned',retry:'Try again'
  },
  hangar:{
    title:'Loadout',installed:'Equipped',remove:'Remove',install:'Equip',spare:'Spare',
    empty:'Empty',vacant:'Empty slot',inHold:'In cargo hold',where:'Where to find it',toHold:'To cargo hold',
    rotate:'Drag to rotate the ship',view:'Drag to rotate · Scroll to zoom',reset:'Reset view',
    hp:'Hull',find:n=>`Defeat the boss on wave ${n} of any chapter.`,
    engine:'You may get a new engine for completing a chapter.',
    emptyHold:'Cargo hold empty',bossLoot:'Every boss drops gear. Your loot stays in the hold even if you lose your ship.',
    extra:'3–7 extra items',turrets:'Turrets',stock:n=>`Items in hold — ${n}. Choose a category to open in the hangar.`,
    merge:'Merge',mergeTo:'Merge to tier',maxTier:'Max tier',max:'Max',
    rank:(level,max)=>`Tier ${level} of ${max}`,copies:'You need three items of the same model and tier.',
    upgrades:'Upgrades',upTo:n=>`up to level ${n}`,shared:'Applies to all copies of this model.',
    warning:name=>`The ${name.toLowerCase()} slot will be empty.`,fitted:'Stays equipped',power:'Ship power',
    combine:'Merge items',cancel:'Cancel'
  },
  stats:{
    turret:(damage,interval)=>`${damage} damage every ${interval} s`,
    gun:factor=>`Damage ×${factor} · Automatic fire`,
    shield:(capacity,regen)=>`Shield ${capacity} · Recharge ${regen}/s`,
    repair:(regen,delay)=>`Repair ${regen}/s · Delay ${delay} s`,
    engine:(thrust,speed,handling)=>`Thrust ×${thrust} · Speed ×${speed} · Handling ×${handling}`,
    damage:'Damage',rate:'Fire rate',regen:'Recharge rate',delay:'Repair delay',
    module:{engine:'Performance',shield:'Capacity',repair:'Repair rate'}
  },
  training:{
    hint:'Set enemies to 0 for free flight.',free:'Free flight with no enemies. Press Esc to pause.',
    waves:(n,size)=>`${n} waves with up to ${size} enemies each.`,single:'All enemies will appear in a single wave.',
    tooMany:'Too many enemies',invalid:'Enter a whole number of 0 or more',
    enemies:'Enemy count',remove:'Remove one enemy',add:'Add one enemy',auto:'Auto',classic:'Three waves',
    launch:'Start',all:'All models available',model:'Model',level:'Item tier',pickLevel:'Choose an item tier',
    choose:'Choose a model. All upgrades are available in training.',copy:'Copy hangar loadout'
  },

  settings:{
    language:'Language',section:'Settings section',graphics:'Graphics',audio:'Audio',styles:'Effect presets',
    presets:{standard:'Standard',cinema:'Cinema',retro:'Retro',off:'Off'},
    effects:{
      grain:'Film grain',blur:'Background blur',motionBlur:'Motion blur',bloom:'Bloom',
      vignette:'Vignette',aberration:'Chromatic aberration',scanlines:'CRT scanlines'
    },
    hints:{
      grain:'Adds fine grain like the texture of film.',
      blur:'Softens the background and keeps your ship in focus.',
      motionBlur:'Streaks the background along your flight path at high speed.',
      bloom:'Adds halos around engines, lights and flashes.',
      vignette:'Darkens the edges of the screen.',
      aberration:'Separates red and blue outlines near the edges of the screen.',
      scanlines:'Adds horizontal lines like those on a CRT monitor.'
    },
    camera:{shake:'Camera shake',tracing:'Ray tracing'},
    reduced:'Reduced motion is enabled on your device. Film grain stays still. Camera shake and motion blur are off.',
    sound:{enabled:'Sound',music:'Music',sfx:'Sound effects',ambient:'Ambient sound'},
    claim:'Claim equipment'
  },
  controls:{
    flight:'Flight',thrust:'Forward / reverse',turn:'Turn',strafe:'Strafe',brake:'Brake',
    fire:'Weapons',aim:'Aim turrets',mouse:'Mouse',turrets:'Fire turrets',
    menu:'Menu',chapter:'Switch chapter',perk:'Choose a perk',
    aimHint:'Turrets track your crosshair within their firing arcs. The forward gun fires straight ahead. You can hold the left mouse button and Space together.',
    perkHint:'You can also use the arrow keys to choose a perk. Press Enter to confirm.'
  },
  offer:{
    title:'Choose a perk',bonus:boss=>`Boss bonus · ${boss}`,duration:'Perks last until the end of this run',
    leave:'Leave with loot',repeat:'Stackable',taken:n=>`Picked ×${n} · stackable`,picked:'Your perks'
  },
  intel:{
    fleet:'Fleet roster',enemies:'Enemies',bosses:'Bosses',model:'Ship model',from:'From wave',
    zoom:'Drag to rotate · Scroll to zoom',reset:'Double-click to reset zoom',
    rotate:name=>`Rotate the ${name} model`
  },
  hud:{
    flight:'W / S · Thrust　 A / D · Turn',strafe:'Q / E · Strafe',turret:'LMB · Turret',
    turrets:'LMB · Turrets',gun:'Space · Forward gun',armed:'LMB fires turrets, Space fires the forward gun',
    aim:'Aim and hold the left mouse button',enter:'Fly through the warp gate',gate:'Warp gate',next:'Up next · Wave',
    clear:'Wave cleared',nextWave:'Next wave',support:'Enemy reinforcements have arrived',
    barrier:name=>`${name} is recharging its shield`,surge:name=>`${name} is preparing another volley`,
    max:'Max level',perk:'Perk after combat',free:'Free flight',targets:'Targets',thrust:'Thrust',handling:'Handling',
    overheat:'Overheated',heat:'Heat',charge:'Charge',lock:'Lock',ready:'Ready',left:'L',right:'R',none:'No gun',
    boundary:'SECTOR BOUNDARY',part:{turret:'TURRET',engine:'ENGINE',rcs:'THRUSTER'},
    hazard:{rim:'Rim',stern:'Stern',bow:'Bow',side:'Side'},emp:'EMP',
    passage:'PASSAGE',aid:'SUPPORT',retreat:'RETREATING',rally:'›‹ RALLY',
    active:'Active',used:'Used',available:'Ready'
  },
  errors:{
    load:'Couldn’t load the save. Using a temporary profile.',
    save:'Your browser blocked saving. Keep the game open to retain your progress.',
    full:'Your browser blocked fullscreen mode.',
    start:'Unable to start the game. WebGL 2 with hardware acceleration is required.',
    perk:'Choose a perk first',count:'Invalid enemy count'
  },
  slots:{
    port:'Port turret',starboard:'Starboard turret',aft:'Aft turret',gun:'Forward gun',
    shield:'Shield generator',engine:'Engine',repair:'Auto-repair'
  },
  equipment:{
    laser:'Laser turret',bullet:'Machine gun turret',missile:'Missile turret',gatling:'Autocannon',
    aegis:'Aegis',quad:'Circuit',nano:'Nanoswarm',empty:'Not equipped'
  },
  descriptions:{
    laser:'Rapid pulses strip shields and pinpoint exposed systems.',
    bullet:'Fires short bursts at enemy armor and automatically leads moving targets.',
    missile:'Missiles track the enemy under your crosshair or the nearest enemy. Tracking weakens near and beyond the edge of the screen.',
    gatling:'Long bursts overheat the barrels. Lead your target and let the gun cool between bursts.',
    aegis:delay=>`Your shield starts recharging ${delay} s after the last hit.`,
    nano:'Nanoswarm repairs the hull and damaged systems. Each hit resets the repair timer.'
  },
  loot:{turret:'Turret',shield:'Aegis shield',gun:'Autocannon',repair:'Nanoswarm auto-repair'},
  classes:{scout:'Scout',frigate:'Frigate',corvette:'Corvette',cruiser:'Cruiser',destroyer:'Destroyer'},
  hardware:{
    gatling:'autocannon',pulse:'pulse gun',cutter:'cutter',flak:'flak',beam:'beam',
    plasma:'plasma',laser:'laser',bullet:'machine gun',missile:'missiles'
  },
  roles:{
    recon:'Scout',courier:'Courier',guard:'Guard',escort:'Escort',hauler:'Transport',
    collector:'Collector',observer:'Observer',interceptor:'Interceptor',flank:'Sentry',flagship:'Flagship'
  },
  commands:{
    brace:{name:'Brace',order:'Close ranks',hint:'Transfer up to 20 shield points'},
    relay:{name:'Semaphore',order:'Switch places',hint:'Swap positions near the transport'},
    pole:{name:'Pole',order:'Regroup',hint:'Rally at the flagship'}
  },

  rarity:{common:'Common',rare:'Rare',epic:'Epic',legendary:'Legendary'},
  perks:{
    reflect:{name:'Deflector',description:'Turret shots bounce off an asteroid once and retain 70% of their damage.'},
    charge:{name:'Damage +5%',description:'Increases the damage of all your frigate’s attacks.'},
    hull:{name:'HP +5%',description:'Increases maximum hull integrity.'},
    speed:{name:'Speed +5%',description:'Increases flight, strafing and boost speed.'},
    twin:{name:'Twin shot',description:'The forward gun fires two parallel shots, each dealing 65% damage.'},
    ricochet:{name:'Ricochet',description:'Turrets deal 50% damage to a second target within 180 m. Against a lone target, they deal +15% shield damage.'},
    heavy:{name:'Heavy pulse',description:'Forward shots are 40% wider and knock back light targets. Damage +25%, fire rate −12%.'},
    split:{name:'Splitter',description:'On a hull hit, a turret shot splits into 3 fragments that deal 20% damage each.'},
    thermal:{name:'Incendiary rounds',description:'Hull hits set the target on fire for 3 s, dealing 5 damage per second.'},
    chain:{name:'Chain lightning',description:'Shield hits deal 16 extra damage to a nearby target or the shield itself. Cooldown 0.7 s.'},
    cryo:{name:'Cryo rounds',description:'Forward shots slow enemies by 35% and bosses by 20% for 2 s. Cooldown per target 5 s.'},
    focus:{name:'Long-range focus',description:'Forward gun damage increases with distance, reaching +35% at 440 m or at maximum range.'},
    rush:{name:'Afterburner',description:'Boost for at least 0.5 s to gain +20% turret damage for 3 s. Cooldown 6 s.'},
    fan:{name:'Fan shot',description:'The forward gun fires two extra pulses at ±22°, each dealing 12 damage. Cooldown 0.8 s.'},
    belt:{name:'Rapid feed',description:'Turrets fire 40% faster but deal 15% less damage per hit. Increases spread.'},
    wings:{name:'Wings of light',description:'Every fifth forward volley releases two arcs of light and deals 60% more damage.'},
    field:{name:'Slow field',description:radius=>`Within ${radius} m, enemy projectiles slow by 30% and enemy ships by 15%. Beams are unaffected.`},
    multi:{name:'Multishot',description:'After 0.18 s, the forward gun repeats its volley in the same direction for 50% damage.'},
    doubleDamage:{name:'Damage +100%',description:'Doubles the damage of all attacks, including damage from other perks.'},
    doubleHull:{name:'HP +100%',description:'Doubles current and maximum hull integrity.'}
  },
  chapters:{
    atlas:{
      name:'Atlas Rift',
      message:'Dock B2 sent a distress call. Clear the patrols from the corridor and break through the Gatekeeper’s blockade.',
      warning:'The Gatekeeper calls in escorts and blocks the passage with parallel volleys.'
    },
    solveig:{
      name:'Rings of Solveig',
      message:'A communications squadron has vanished in the ice rings. Break through the interceptors and shut down White Shadow’s relay.',
      warning:'White Shadow restores its barrier twice. Slip through the gaps between the beams.'
    },
    cinnabar:{
      name:'Heart of Cinnabar',
      message:'Cinnabar’s cruisers have sealed the last crossing. Disable Red Dwarf and open the way home.',
      warning:'Red Dwarf calls in two groups of escorts. Take cover behind asteroids in the final phase.'
    }
  },
  ships:{
    SA1:{name:'Tug',note:'Flies in a zigzag. Catch it on a turn.'},
    SA2:{name:'Spline',note:'Skims along your flank. Your aft turret can still reach it as it flies past.'},
    SA3:{name:'Grapple',note:'Its cutter reaches across the arena. Strafe and aim at the base of the fork.'},
    FA4:{name:'Wedge',note:'Screens heavier ships. Both turrets face forward, so approach from behind.'},
    FA5:{name:'Crane',note:'Fires missiles as it retreats. Approach from the side of the longer hull.'},
    CA6:{name:'Caisson',note:'Turns broadside to fire. Keep your distance from its double flak volley.'},
    CA10:{name:'Breaker',note:'Closes in when its combined hull and shield drop to half. Slip between the beams.'},
    CA20:{name:'Riveter',note:'Calls in two Tugs and fires crossing volleys. Wait them out behind an asteroid.'},
    LA30:{name:'Beacon',note:'Restores part of its shield and advances. Watch for three parallel lanes of fire.'},
    LA40:{name:'Trestle',note:'Shots pass through the open frame. Aim at the sides and watch for a ring of fire.'},
    LA50:{name:'Gatekeeper',note:'Calls in escorts, recharges its shield and puts up a wall of fire. Look for a gap near the central beam.'},
    SS1:{name:'Needle',note:'Anticipates your course and cuts you off. Reverse your strafe direction sharply.'},
    SS2:{name:'Swallow',note:'Carries a pulse gun on each wingtip. Move out of the firing line as it turns toward you.'},
    SS3:{name:'Stingray',note:'Sweeps in an arc and fires flak. Keep it away from your flank.'},
    FS4:{name:'Lens',note:'Keeps its distance. Strafe as soon as you see the beam.'},
    FS5:{name:'Shears',note:'Carries two cutters on curved bow struts. Avoid a head-on pass.'},
    CS6:{name:'Sail',note:'Moves between you and heavier targets. Strip its shield, then fire along the central deck.'},
    CS10:{name:'Frost',note:'Recharges its shield halfway through the fight and flanks you. Fly between the spreading fans of fire.'},
    CS20:{name:'Blizzard',note:'Reloads faster, then closes in with twin cutters. Save your boost for a quick escape.'},
    LS30:{name:'Resonator',note:'Calls in a Swallow and a Stingray. Recharges its shield in the final phase.'},
    LS40:{name:'Polaris',note:'Fires crossing pulses. Near the end of the fight it deploys two Needles and fires faster.'},
    LS50:{name:'White Shadow',note:'Recharges its shield twice. Finishes with a ring of fire followed by a forward fan of shots.'},
    SK1:{name:'Spark',note:'Fires flak as it flies past. At a distance it’s easier to slip between shots.'},
    SK2:{name:'Stinger',note:'Keeps its nose on the target and fires twin autocannons. Approach from the side.'},
    FK3:{name:'Borer',note:'Tries to reach your hull with its cutter. Strafe between the ship and its escorts.'},
    FK4:{name:'Torch',note:'Changes course and launches plasma bolts. Wait for it to fire, then reverse direction.'},
    CK5:{name:'Millstone',note:'Turns broadside to keep you under turret fire. Watch for missiles from the stern.'},
    CK6:{name:'Smelter',note:'Alternates between plasma and pulse fire as it retreats. Take cover behind an asteroid.'},
    CK10:{name:'Fang',note:'Moves in close, then fires a ring of shots. Reloads faster toward the end of the fight.'},
    CK20:{name:'Crucible',note:'Blocks your path with a wall of fire and calls in a Spark and a Borer. Slip through the gap in their formation.'},
    LK30:{name:'Anvil',note:'Recharges its shield and fires a spiral of shots. Heads straight for you in the final phase.'},
    LK40:{name:'Slag Hauler',note:'Calls in escorts twice. Aim for the wider port hull. Shots pass through the gap between the hulls.'},
    LK50:{name:'Red Dwarf',note:'Calls in two groups of escorts. Find cover before it fires a ring of shots with three plasma bolts.'}
  }
}
