(() => {
  'use strict';

  function arc(canvas, ratio) {
    const ctx = canvas.getContext('2d');
    const { width: w, height: h } = canvas;
    ctx.clearRect(0, 0, w, h);
    const start = w * 0.08;
    const span = w * 0.84;
    const curve = (x) => h * (0.70 - 0.34 * Math.sin(x * Math.PI));
    const t = Math.max(0, Math.min(1, ratio));
    const gradient = ctx.createLinearGradient(start, 0, start + span, 0);
    gradient.addColorStop(0, '#1d7356');
    gradient.addColorStop(.4, '#54ca77');
    gradient.addColorStop(.4, '#c8d85a');
    gradient.addColorStop(.75, '#ead05b');
    gradient.addColorStop(.75, '#efad55');
    gradient.addColorStop(.90, '#e98d48');
    gradient.addColorStop(.90, '#db5a49');
    gradient.addColorStop(1, '#b93d3e');
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let i = 0; i <= 76; i += 1) {
      const x = i / 76;
      ctx.lineTo(start + span * x, curve(x));
    }
    ctx.shadowColor = '#22e5a1';
    ctx.shadowBlur = 13;
    ctx.strokeStyle = '#3db68c'; ctx.lineWidth = 24; ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = '#123f33'; ctx.lineWidth = 20; ctx.stroke();
    ctx.strokeStyle = gradient; ctx.lineWidth = 14; ctx.stroke();
    const x = start + span * t;
    const y = curve(t);
    ctx.beginPath(); ctx.moveTo(x, y - 14); ctx.lineTo(x, y + 14);
    ctx.strokeStyle = '#ffffe8'; ctx.lineWidth = 3.5; ctx.shadowBlur = 12; ctx.shadowColor = t >= .90 ? '#ffd29e' : '#79ffc6'; ctx.stroke();
    ctx.beginPath(); ctx.arc(x, y - 13, 4, 0, Math.PI * 2); ctx.fillStyle = '#effff5'; ctx.fill();
    ctx.shadowBlur = 0;
  }

  function depth(canvas, map) {
    const ctx = canvas.getContext('2d');
    const { width: w, height: h } = canvas;
    ctx.clearRect(0, 0, w, h);
    const curves = { creek: [18, 32, 24, 59, 43, 66, 69], pond: [18,28,29,41,62,74,77], lake: [16,23,35,42,67,82,91], sea: [18,34,25,59,79,89,95] };
    const sample = curves[map.id] ?? curves.pond;
    const path = new Path2D();
    path.moveTo(1, sample[0]);
    for (let i = 1; i < sample.length; i += 1) {
      const x = i * w / (sample.length - 1);
      const previousX = (i - 1) * w / (sample.length - 1);
      path.bezierCurveTo((x + previousX) / 2, sample[i - 1], (x + previousX) / 2, sample[i], x, sample[i]);
    }
    const fill = new Path2D(path); fill.lineTo(w, h); fill.lineTo(0, h); fill.closePath();
    const gradient = ctx.createLinearGradient(0, 0, 0, h);
    gradient.addColorStop(0, '#78d2a8'); gradient.addColorStop(1, '#234d4b');
    ctx.fillStyle = '#142d31'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = gradient; ctx.fill(fill);
    ctx.strokeStyle = '#8dfac8'; ctx.lineWidth = 2; ctx.stroke(path);
    [2,3,4,5].forEach(i => {ctx.beginPath();ctx.arc(i * w / 6, sample[i], 3.5, 0, Math.PI*2);ctx.fillStyle='#8dfac8';ctx.fill();});
  }

  function trace(canvas, points) {
    const ctx = canvas.getContext('2d');
    const { width: w, height: h } = canvas;
    const left = 57, top = 22, right = w - 33, bottom = h - 35;
    ctx.fillStyle = '#081019'; ctx.fillRect(0, 0, w, h);
    const peak = points.reduce((max, point) => Math.max(max, point.tension), 1.25);
    const upper = Math.ceil(peak * 4) / 4;
    const valueY = (value) => bottom - value * (bottom - top) / upper;
    ctx.font = '13px Consolas, monospace';
    for (let level = 0; level <= upper; level += 0.25) {
      const y = valueY(level); ctx.beginPath(); ctx.moveTo(left,y); ctx.lineTo(right,y);
      ctx.strokeStyle = '#44676357'; ctx.lineWidth = 1; ctx.stroke();
      ctx.fillStyle = '#91aaa8';ctx.fillText(String(Math.round(level*100)),13,y+3);
    }
    for (const [level,color,label] of [[1,'#ed7765','线组上限'],[.15,'#cfad54','松线预警']]) {
      const y = valueY(level); ctx.beginPath();ctx.moveTo(left,y);ctx.lineTo(right,y);
      ctx.setLineDash([7,5]); ctx.strokeStyle=color;ctx.stroke();ctx.setLineDash([]);
      ctx.fillStyle=color;ctx.fillText(label,right-75,y-6);
    }
    if (points.length < 2) {
      ctx.fillStyle='#a0beba';ctx.fillText('抛竿中鱼后开始采样',left+26,top+46); return;
    }
    const from=points[0].time, span=Math.max(0.2,points.at(-1).time-from);
    ctx.beginPath();
    points.forEach((point,index) => {
      const x=left+(point.time-from)/span*(right-left),y=valueY(point.tension);
      if(index===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);
    });
    ctx.lineJoin='round';ctx.strokeStyle='#76f4bd';ctx.lineWidth=2.6;ctx.shadowBlur=10;ctx.shadowColor='#42f3a9';ctx.stroke();ctx.shadowBlur=0;
    for(let i=0;i<=5;i+=1){ctx.fillStyle='#9cb9b2';ctx.fillText((from+span*i/5).toFixed(1)+'s',left+(right-left)*i/5-5,bottom+21);}
  }

  globalThis.FishingReadouts = { arc, depth, trace };
})();
