(() => {
  'use strict';

  function stage(state, { swimming, surveying, netReady } = {}) {
    if (surveying) return swimming ? 'swim' : 'survey';
    if (swimming) return 'swim';
    switch (state.phase) {
      case 'ready': return state.droppedRod || state.player.equipped === false ? 'gear' : state.baited ? 'aim' : 'bait';
      case 'fight': return state.netMotion || state.netFinish ? 'netting' : netReady ? 'net-ready' : 'fight';
      default: return state.phase;
    }
  }

  function shortcuts(phase, { reel, dropped, canPickUp, held, guided, gamepad, canDive = true } = {}) {
    const key = gamepad ? {
      equip: 'X', bait: '按右摇杆', map: 'View', cast: 'A', net: 'Y', reel: '方向键↑↓', drag: '方向键←→',
      move: '左摇杆', brace: '左扳机', rod: '右扳机＋右摇杆', dive: '按住左摇杆', rescue: 'B', guide: '左肩键',
    } : {
      equip: 'E', bait: 'H', map: 'M', cast: 'F', net: '右键', reel: '滚轮', drag: 'Shift＋滚轮',
      move: 'WASD', brace: '空格', rod: '拖左键', dive: 'Z', rescue: 'G', guide: '中键',
    };
    switch (phase) {
      case 'gear': return [[key.equip, dropped ? '捞回竿' : '取竿'], [key.map, '水域图']];
      case 'bait': return [[key.bait, '挂饵'], [key.map, '水域图']];
      case 'aim': return [[key.cast, '抛竿'], [key.rod, '调竿向'], ...(guided ? [[key.guide, '看落点']] : [])];
      case 'bite': return [[key.cast, '提竿']];
      case 'fight': return [[key.move, '走位'], [key.rod, '控竿'], ...(reel ? [[key.reel, '收放线'], [key.drag, '调泄力']] : [[key.brace, '顶住']])];
      case 'net-ready': return [[key.net, '抄网'], [key.rod, '稳竿']];
      case 'swim': return [[key.move, '划水'], ...(canDive ? [[key.dive, '潜水']] : []), ...(held ? [[key.rescue, '松竿']] : canPickUp ? [[key.equip, '捞回竿']] : [])];
      default: return [];
    }
  }

  function tensionBand(ratio) {
    if (ratio >= .90) return 'critical';
    if (ratio >= .75) return 'high';
    return ratio >= .40 ? 'working' : 'low';
  }

  function fightCue(state, ratio) {
    const reel = state.line.capacity > 0;
    if (state.fish?.mode === 'charge') return ['鱼在蓄势', reel ? '留出线量，准备顺冲送竿。' : '留出走位空间，冲起时顺势送竿。'];
    if (ratio >= .90) return ['线组接近极限', reel ? '压竿，放一点线。' : '压竿，朝鱼迈一步卸力。'];
    if (state.line.payingOut) return ['渔轮正在泄力', '稳住竿，让鱼带一小段线。'];
    if (state.fish?.mode === 'run') return ['鱼在冲刺', reel ? '顺势送竿，张力高时放线。' : '顺势送竿，沿岸跟一步。'];
    if (state.fish?.mode === 'return') return ['鱼在回游', reel ? '线松了就收一点，把张力带回来。' : '缓缓抬竿，把松线带住。'];
    if (state.fish?.mode === 'hold') return ['鱼在打桩', reel ? '轻抬竿，补掉松线。' : '保持竿弯，沿岸换一点角度。'];
    if (state.fish?.mode === 'tiring') return ['鱼已减速', '把鱼头带向近岸，等抄网够得着。'];
    return null;
  }

  globalThis.FishingFieldHUD = { stage, shortcuts, tensionBand, fightCue };
})();
