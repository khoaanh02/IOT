// =========================================================================
//  0. MENU SIDEBAR & FULLSCREEN MAP
// =========================================================================
function toggleMenu() {
    document.getElementById('sidebar-menu').classList.toggle('open');
    document.getElementById('sidebar-overlay').classList.toggle('open');
}

function openFullscreenMap() {
    toggleMenu();
    document.getElementById('fullscreen-map-modal').classList.add('open');
    setTimeout(() => { trafficMap.invalidateSize(); }, 300);
}

function closeFullscreenMap() {
    document.getElementById('fullscreen-map-modal').classList.remove('open');
}

function closePanels() {
    activeRoad = null;
    document.getElementById('left-stats-panel').classList.add('hidden');
    document.getElementById('right-panel').classList.add('hidden');
    document.getElementById('smart-alert-popup').classList.add('hidden');
    hideTooltip();
}

// =========================================================================
//  1. CẤU HÌNH MQTT CHUẨN ĐẾN HIVEMQ CLOUD
// =========================================================================
const broker = "c5cb9cf4315742d39f8a7ad68da336d4.s1.eu.hivemq.cloud";
const port = 8884;
const topicCmd = "vuminhkhoa/traffic_light/cmd";
const topicStatus = "vuminhkhoa/traffic_light/status";

const clientId = "WebClient-" + Math.floor(Math.random() * 100000);
const client = new Paho.MQTT.Client(broker, port, "/mqtt", clientId);

let mcuConnected = false;
let currentCameraLightKey = 'RED'; 

client.onConnectionLost = onConnectionLost;
client.onMessageArrived = onMessageArrived;

connectMQTT();

function connectMQTT() {
    mcuLogMsg("Đang thử kết nối tới MQTT Broker...", "info");
    document.getElementById("mcu-status").innerHTML = 'MQTT: <span style="color:var(--yellow)">● Đang kết nối...</span>';
    
    // Kết nối với Tài khoản của bạn
    client.connect({
        userName: "VuMinhKhoa",
        password: "A23102020a@",
        useSSL: true,
        onSuccess: onConnect,
        onFailure: onFailure
    });
}
function onConnect() {
    mcuConnected = true;
    mcuLogMsg("Đã kết nối tới MQTT Broker thành công!", "ok");
    document.getElementById("mcu-status").innerHTML = 'MQTT: <span style="color:var(--green)">● Đã kết nối</span>';
    client.subscribe(topicStatus);
}
function onFailure(responseObject) {
    mcuConnected = false;
    mcuLogMsg("Kết nối thất bại: " + responseObject.errorMessage, "err");
    document.getElementById("mcu-status").innerHTML = 'MQTT: <span style="color:var(--red)">● Thất bại</span>';
}
function onConnectionLost(responseObject) {
    mcuConnected = false;
    if (responseObject.errorCode !== 0) {
        mcuLogMsg("Mất kết nối MQTT: " + responseObject.errorMessage, "err");
        document.getElementById("mcu-status").innerHTML = 'MQTT: <span style="color:var(--red)">● Mất kết nối</span>';
    }
}
function mcuWrite(str) {
    if (client.isConnected()) {
        const message = new Paho.MQTT.Message(str);
        message.destinationName = topicCmd;
        message.qos = 1; 
        message.retained = true; 
        client.send(message);
        mcuLogMsg("TX → " + str.trim(), "tx");
    } else {
        showToast("Lỗi MQTT", "Chưa kết nối đến Broker.");
    }
}
function onMessageArrived(message) {
    if (message.destinationName === topicStatus) parseRxLine(message.payloadString);
}
function mcuLogMsg(msg, type = 'info') {
    const log = document.getElementById('mcu-log');
    const line = document.createElement('div');
    const time = new Date().toLocaleTimeString('vi-VN');
    const colors = { tx:'#00aaff', rx:'#00e676', ok:'#00e676', err:'#ff8888', info:'#8899bb' };
    line.style.color = colors[type] || colors.info;
    line.textContent = `[${time}] ${msg}`;
    log.appendChild(line);
    log.scrollTop = log.scrollHeight;
    while (log.children.length > 60) log.removeChild(log.firstChild);
}

// =========================================================================
//  2. MÔ PHỎNG ĐÈN GIAO THÔNG CỦA WEB
// =========================================================================
const TrafficState = {
  RED:    { label: 'ĐỎ',   color: '#ff2d2d', minDur: 15, maxDur: 60 },
  YELLOW: { label: 'VÀNG', color: '#ffd700', minDur: 5,  maxDur: 5  },
  GREEN:  { label: 'XANH', color: '#00e676', minDur: 10, maxDur: 60 },
};
const STATE_ORDER = ['RED', 'GREEN', 'YELLOW'];
let currentStateKey = 'RED', timeRemaining = 30, density = 30;
let timerInterval = null, running = false;

function calcDuration(key) {
  const s = TrafficState[key];
  if (key === 'GREEN') return s.minDur + Math.round((s.maxDur - s.minDur) * density / 100);
  if (key === 'RED')   return s.maxDur - Math.round((s.maxDur - s.minDur) * density / 100);
  return 5;
}
function nextState(key) { return STATE_ORDER[(STATE_ORDER.indexOf(key)+1) % STATE_ORDER.length]; }

function startTraffic() {
  if (running) return; running = true;
  timeRemaining = calcDuration(currentStateKey); updateLightUI();
  timerInterval = setInterval(tick, 1000);
  document.getElementById('btn-start').disabled = true;
  document.getElementById('btn-stop') .disabled = false;
}
function stopTraffic() {
  running = false; clearInterval(timerInterval);
  document.getElementById('btn-start').disabled = false;
  document.getElementById('btn-stop') .disabled = true;
}
function tick() {
  timeRemaining--; document.getElementById('timer-display').textContent = timeRemaining;
  if (timeRemaining <= 0) advanceState();
}
function advanceState() {
  currentStateKey = nextState(currentStateKey); timeRemaining = calcDuration(currentStateKey);
  updateLightUI(); if (window.detectionPipeline) window.detectionPipeline.setLight(currentStateKey);
}
function updateLightUI() {
  const s = TrafficState[currentStateKey];
  const lbl = document.getElementById('state-label');
  const tmr = document.getElementById('timer-display');
  if (lbl) { lbl.textContent = s.label; lbl.style.color = s.color; }
  if (tmr) tmr.textContent = timeRemaining;
  ['RED','YELLOW','GREEN'].forEach(k => {
    document.getElementById('light-'+k.toLowerCase()).className = 'light' + (k===currentStateKey ? ' active-'+k.toLowerCase() : '');
  });
  currentCameraLightKey = currentStateKey;
}

// =========================================================================
//  3. GHI ĐÈ THỦ CÔNG (OVERRIDE MODAL)
// =========================================================================
let pendingOverrideKey=null;
const QUICK_PRESETS={RED:[15,30,45,60],GREEN:[10,20,30,45]};

function openOverrideModal(sk){
  pendingOverrideKey=sk;
  const isRed=sk==='RED';
  const title=document.getElementById('modal-title'),confirm=document.getElementById('modal-btn-confirm');
  if(isRed){title.textContent='⚡ ĐÈN ĐỎ – NHẬP THỜI GIAN';title.style.color='var(--red)';confirm.style.background='#7a0000';confirm.style.color='#ff9999';}
  else{title.textContent='⚡ ĐÈN XANH – NHẬP THỜI GIAN';title.style.color='var(--green)';confirm.style.background='#005a28';confirm.style.color='#99ffcc';}
  const inp=document.getElementById('override-time-input'); inp.value=isRed?30:20;
  const cont=document.getElementById('modal-quick-btns'); cont.innerHTML='';
  QUICK_PRESETS[sk].forEach(s=>{const b=document.createElement('button');b.className='modal-quick-btn';b.textContent=s+'s';b.addEventListener('click',()=>{inp.value=s;inp.focus();});cont.appendChild(b);});
  document.getElementById('override-modal-backdrop').classList.add('open');
  setTimeout(()=>inp.select(),100);
}
function closeOverrideModal(){document.getElementById('override-modal-backdrop').classList.remove('open');pendingOverrideKey=null;}
function confirmOverride(){
  let s=parseInt(document.getElementById('override-time-input').value);
  if(isNaN(s)||s<1) s=1; if(s>300) s=300;
  const sk=pendingOverrideKey; closeOverrideModal(); manualOverride(sk,s);
}
function manualOverride(sk,customSec){
  const dur=customSec!==undefined?customSec:calcDuration(sk);
  if(!running){
    currentStateKey=sk;timeRemaining=dur;updateLightUI();running=true;clearInterval(timerInterval);timerInterval=setInterval(tick,1000);
    document.getElementById('btn-start').disabled=true;document.getElementById('btn-stop').disabled=false;
  } else {clearInterval(timerInterval);currentStateKey=sk;timeRemaining=dur;updateLightUI();timerInterval=setInterval(tick,1000);}
  if(window.detectionPipeline) window.detectionPipeline.setLight(sk);
  const names={RED:'ĐỎ',YELLOW:'VÀNG',GREEN:'XANH'};
  showToast('⚡ ĐIỀU HƯỚNG ƯU TIÊN',`Chuyển sang đèn ${names[sk]}\n⏱ Thời gian: ${dur}s`);
}

document.getElementById('btn-force-red')?.addEventListener('click',()=>openOverrideModal('RED'));
document.getElementById('btn-force-green')?.addEventListener('click',()=>openOverrideModal('GREEN'));
document.getElementById('btn-force-yellow')?.addEventListener('click',()=>manualOverride('YELLOW'));
document.getElementById('modal-btn-confirm').addEventListener('click',confirmOverride);
document.getElementById('modal-btn-cancel').addEventListener('click',closeOverrideModal);
document.getElementById('override-time-input').addEventListener('keydown',e=>{if(e.key==='Enter')confirmOverride();if(e.key==='Escape')closeOverrideModal();});
document.getElementById('btn-start').addEventListener('click',startTraffic);
document.getElementById('btn-stop').addEventListener('click',stopTraffic);

// =========================================================================
//  4. BÓC TÁCH DỮ LIỆU ĐÈN TỪ ESP32
// =========================================================================
const LIGHT_COLORS = { do1:'#ff2d2d', do2:'#ff2d2d', xanh1:'#00e676', xanh2:'#00e676', vang1:'#ffd700', vang2:'#ffd700' };
const LIGHT_LABELS = { do1:'🔴 ĐỎ', do2:'🔴 ĐỎ', xanh1:'🟢 XANH', xanh2:'🟢 XANH', vang1:'🟡 VÀNG', vang2:'🟡 VÀNG' };
const KEY_TO_LIGHT = { do1: 'red', do2: 'red', xanh1: 'green', xanh2: 'green', vang1: 'yellow', vang2: 'yellow' };

function parseRxLine(line) {
    line = line.trim();
    if (!line) return;
    const regex = /(\w+)\s*=\s*(\d+)/g;
    let m, pairs = {};
    while ((m = regex.exec(line)) !== null) pairs[m[1]] = parseInt(m[2]);
    if (!Object.keys(pairs).length) return;

    updateRxDisplay(line, pairs);
    for (const [key, val] of Object.entries(pairs)) updatePicStateCard(key, val);
    mcuLogMsg('RX ← ' + line, 'rx');
}
function updateRxDisplay(rawLine, pairs) {
    const div = document.getElementById('uart-rx-display');
    div.innerHTML = '';
    for (const [key, val] of Object.entries(pairs)) {
        const el = document.createElement('div');
        el.style.cssText = `color:${LIGHT_COLORS[key]||'#aaa'};font-size:13px;`;
        el.innerHTML = `<span style="opacity:.6;">${key}</span> = <strong>${val}s</strong> <span style="opacity:.5;font-size:10px;">${LIGHT_LABELS[key]||key}</span>`;
        div.appendChild(el);
    }
}
function updatePicStateCard(key, val) {
    const lightKey = KEY_TO_LIGHT[key];
    if (key.endsWith('1')) { updateNg1LightFromUart(lightKey, val); } else { updateNg2Light(lightKey, val); }
}
function updateNg1LightFromUart(lightKey, timerVal) {
    const labelMap = { red: 'ĐỎ', yellow: 'VÀNG', green: 'XANH' };
    const colorMap = { red: '#ff2d2d', yellow: '#ffd700', green: '#00e676' };
    const stateMap = { red: 'RED', yellow: 'YELLOW', green: 'GREEN' }; 

    document.getElementById('state-label').textContent = labelMap[lightKey] || '–';
    document.getElementById('state-label').style.color = colorMap[lightKey] || '#aaa';
    document.getElementById('timer-display').textContent = timerVal;
    ['red','yellow','green'].forEach(c => { document.getElementById('light-' + c).className = 'light' + (c === lightKey ? ' active-' + c : ''); });

    const newKey = stateMap[lightKey];
    if (newKey && newKey !== currentCameraLightKey) {
        currentCameraLightKey = newKey;
        if (window.detectionPipeline) window.detectionPipeline.setLight(newKey);
    }
}
function updateNg2Light(lightKey, timerVal) {
    const labelMap = { red: 'ĐỎ', yellow: 'VÀNG', green: 'XANH' };
    const colorMap = { red: '#ff2d2d', yellow: '#ffd700', green: '#00e676' };
    document.getElementById('ng2-state-label').textContent = labelMap[lightKey] || '–';
    document.getElementById('ng2-state-label').style.color = colorMap[lightKey] || '#aaa';
    document.getElementById('ng2-timer-display').textContent = timerVal;
    document.getElementById('ng2-timer-display').style.color = colorMap[lightKey] || '#fff';
    ['red','yellow','green'].forEach(c => { document.getElementById('ng2-light-' + c).className = 'light' + (c === lightKey ? ' active-' + c : ''); });
}

function clamp(val, min, max, def) { const n = parseInt(val); return isNaN(n) ? def : Math.max(min, Math.min(max, n)); }
function sendConfigNg1() {
    const d1=clamp(document.getElementById('cfg-do1').value,1,99,33), x1=clamp(document.getElementById('cfg-xanh1').value,1,99,30), v1=clamp(document.getElementById('cfg-vang1').value,1,10,3);
    const cmd = `do1=${d1},xanh1=${x1},vang1=${v1}\n`; mcuWrite(cmd); showToast('📤 Gửi NGÃ 1', 'Thành công qua MQTT');
}
function sendConfigNg2() {
    const d2=clamp(document.getElementById('cfg-do2').value,1,99,30), x2=clamp(document.getElementById('cfg-xanh2').value,1,99,33), v2=clamp(document.getElementById('cfg-vang2').value,1,10,3);
    const cmd = `xanh2=${x2},vang2=${v2},do2=${d2}\n`; mcuWrite(cmd); showToast('📤 Gửi NGÃ 2', 'Thành công qua MQTT');
}
document.getElementById('btn-send-ng1').addEventListener('click', sendConfigNg1);
document.getElementById('btn-send-ng2').addEventListener('click', sendConfigNg2);
document.getElementById('btn-send-all').addEventListener('click', () => { sendConfigNg1(); setTimeout(()=>sendConfigNg2(), 300); });

// =========================================================================
//  5. CAMERA, ZONE, VÀ PHÁT HIỆN CHUYỂN ĐỘNG
// =========================================================================
const video = document.getElementById('camera-video');
const canvas = document.getElementById('camera-canvas');
const ctx = canvas.getContext('2d');
let videoStream = null, detectionLoop = null, prevFrameData = null;

const ZONE_CONFIG = {
  stop1: { color:'rgba(255,45,45,{a})',   label:'STOP 1',  type:'stop' }, stop2: { color:'rgba(255,100,100,{a})', label:'STOP 2',  type:'stop' },
  stop3: { color:'rgba(220,30,30,{a})',   label:'STOP 3',  type:'stop' }, stop4: { color:'rgba(255,160,160,{a})', label:'STOP 4',  type:'stop' },
  lane1: { color:'rgba(255,165,0,{a})',   label:'LANE 1',  type:'lane' }, lane2: { color:'rgba(255,200,50,{a})',  label:'LANE 2',  type:'lane' },
  lane3: { color:'rgba(200,130,0,{a})',   label:'LANE 3',  type:'lane' }, lane4: { color:'rgba(255,220,120,{a})', label:'LANE 4',  type:'lane' },
};
const zones = {
  stop1: { x: 0.01, y: 0.48, w: 0.32, h: 0.20 }, lane1: { x: 0.01, y: 0.28, w: 0.32, h: 0.20 },
  stop2: { x: 0.55, y: 0.72, w: 0.20, h: 0.30 }, lane2: { x: 0.33, y: 0.72, w: 0.20, h: 0.30 },
  stop3: { x: 0.68, y: 0.28, w: 0.38, h: 0.20 }, lane3: { x: 0.68, y: 0.48, w: 0.38, h: 0.20 },
  stop4: { x: 0.55, y: 0.01, w: 0.20, h: 0.28 }, lane4: { x: 0.33, y: 0.01, w: 0.20, h: 0.28 },
};
const zoneEnabled = { stop1:true, stop2:true, stop3:true, stop4:true, lane1:true, lane2:true, lane3:true, lane4:true };

window.detectionPipeline = {
    lightKey: 'RED', 
    setLight(k) { this.lightKey = k; }, 
    lastTrigger: { stop1:0, stop2:0, stop3:0, stop4:0, lane1:0, lane2:0, lane3:0, lane4:0 }, 
    COOLDOWN: 3000,
    detect(data, w, h) {
        const now = Date.now(); const cbStop = document.getElementById('cb-redlight').checked; const cbLane = document.getElementById('cb-lane').checked;
        if (cbStop && this.lightKey === 'RED') {
            ['stop1','stop2','stop3','stop4'].forEach(zk => {
                if (!zoneEnabled[zk]) return; const z = zones[zk], sx=Math.floor(w*z.x), ex=Math.floor(w*(z.x+z.w)), sy=Math.floor(h*z.y), ey=Math.floor(h*(z.y+z.h));
                if (now - this.lastTrigger[zk] > this.COOLDOWN && calcMotion(data, prevFrameData, w, h, sx, sy, ex, ey) > 0.05) {
                    this.lastTrigger[zk] = now; recordViolation('RED_LIGHT', captureFrame('RED_LIGHT'));
                }
            });
        }
        if (cbLane) {
            ['lane1','lane2','lane3','lane4'].forEach(zk => {
                if (!zoneEnabled[zk]) return; const z = zones[zk], sx=Math.floor(w*z.x), ex=Math.floor(w*(z.x+z.w)), sy=Math.floor(h*z.y), ey=Math.floor(h*(z.y+z.h));
                if (now - this.lastTrigger[zk] > this.COOLDOWN && calcMotion(data, prevFrameData, w, h, sx, sy, ex, ey) > 0.06) {
                    this.lastTrigger[zk] = now; recordViolation('WRONG_LANE', captureFrame('WRONG_LANE'));
                }
            });
        }
    }
};

function calcMotion(curr, prev, w, h, sx, sy, ex, ey) {
    if (!prev) return 0; let changed=0, total=0;
    for (let y=sy; y<ey; y++) for (let x=sx; x<ex; x++) {
        const i=(y*w+x)*4;
        if (Math.abs(curr[i]-prev[i])+Math.abs(curr[i+1]-prev[i+1])+Math.abs(curr[i+2]-prev[i+2])>60) changed++; total++;
    } return total>0 ? changed/total : 0;
}

function captureFrame(vtype) {
    const snap = document.createElement('canvas'); snap.width = video.videoWidth || canvas.width; snap.height = video.videoHeight || canvas.height;
    const sc = snap.getContext('2d'); sc.drawImage(video,0,0); sc.drawImage(canvas,0,0);
    const now = new Date(); const lbl = `${String(now.getDate()).padStart(2,'0')}/${String(now.getMonth()+1).padStart(2,'0')}/${now.getFullYear()} ${String(now.getHours()).padStart(2,'0')}:${String(now.getMinutes()).padStart(2,'0')}:${String(now.getSeconds()).padStart(2,'0')}`;
    const tl = vtype === 'RED_LIGHT' ? '🔴 VƯỢT ĐÈN ĐỎ' : '⚠️ ĐI SAI LÀN';
    sc.fillStyle = 'rgba(0,0,0,0.55)'; sc.fillRect(0, snap.height-28, snap.width, 28); sc.fillStyle = '#00aaff'; sc.font = '13px Share Tech Mono,monospace'; sc.fillText(`${tl}  |  ${lbl}`, 8, snap.height-9);
    return snap.toDataURL('image/jpeg', 0.90);
}

function zoneColor(zk, alpha) { return ZONE_CONFIG[zk].color.replace('{a}', alpha); }

function drawDetectionZones() {
    const w = canvas.width, h = canvas.height; ctx.clearRect(0, 0, w, h); const isRed = currentCameraLightKey === 'RED';
    Object.keys(zones).forEach(zk => {
        if (!zoneEnabled[zk]) return;
        const z = zones[zk], cfg = ZONE_CONFIG[zk], isStop = cfg.type === 'stop', active = isStop ? isRed : true;
        const zX = z.x*w, zY = z.y*h, zW = z.w*w, zH = z.h*h;
        ctx.strokeStyle = zoneColor(zk, active ? 0.85 : 0.3); ctx.lineWidth = 2; ctx.strokeRect(zX, zY, zW, zH);
        ctx.fillStyle = zoneColor(zk, active ? 0.08 : 0.02); ctx.fillRect(zX, zY, zW, zH);
        ctx.fillStyle = zoneColor(zk, active ? 0.95 : 0.45); ctx.font = 'bold 11px Share Tech Mono, monospace'; ctx.fillText(cfg.label, zX + 5, zY + 16);
    });
}

function toggleZone(zk) { zoneEnabled[zk] = !zoneEnabled[zk]; const btn = document.getElementById('zone-toggle-' + zk); if (btn) btn.style.opacity = zoneEnabled[zk] ? '1' : '0.35'; }
function resetZones() { showToast('ℹ️ Tọa độ cố định', 'Vùng phát hiện đã được fix theo bố cục thực tế.'); }

async function openCamera() {
    const idx = parseInt(document.getElementById('cam-index').value) || 0;
    try {
        const devices = await navigator.mediaDevices.enumerateDevices();
        const videoDevices = devices.filter(device => device.kind === 'videoinput');
        
        let constraints = { video: { width: { ideal: 640 }, height: { ideal: 480 } } };
        if (videoDevices.length > 0 && idx < videoDevices.length) {
            constraints.video.deviceId = { exact: videoDevices[idx].deviceId };
        }

        videoStream = await navigator.mediaDevices.getUserMedia(constraints);
        video.srcObject = videoStream; 
        video.style.display = 'block'; 
        document.getElementById('cam-placeholder').style.display = 'none';
        
        await video.play();
        canvas.width = video.videoWidth || 640; 
        canvas.height = video.videoHeight || 480;
        
        document.getElementById('cam-dot').className = 'status-dot on'; 
        document.getElementById('cam-status-text').textContent = `Camera đang chạy`; 
        document.getElementById('cam-header-status').innerHTML = 'CAM: <span style="color:var(--green)">● Đang chạy</span>';
        document.getElementById('btn-cam-open').disabled = true; 
        document.getElementById('btn-cam-close').disabled = false; 
        document.getElementById('btn-screenshot').disabled = false;
        
        detectionLoop = setInterval(() => {
            if(!video.videoWidth) return; 
            canvas.width = video.videoWidth; 
            canvas.height = video.videoHeight;
            ctx.drawImage(video,0,0); 
            const id = ctx.getImageData(0,0,canvas.width,canvas.height);
            window.detectionPipeline.detect(id.data, canvas.width, canvas.height); 
            prevFrameData = id.data.slice(); 
            drawDetectionZones();
        }, 100);
    } catch(e) { 
        showToast('Lỗi Camera', 'Yêu cầu HTTPS hoặc Localhost (Live Server).\n' + e.message); 
    }
}

function closeCamera() {
    clearInterval(detectionLoop); if(videoStream){videoStream.getTracks().forEach(t=>t.stop());videoStream=null;}
    video.style.display='none'; video.srcObject=null; document.getElementById('cam-placeholder').style.display=''; ctx.clearRect(0,0,canvas.width,canvas.height); prevFrameData=null;
    document.getElementById('cam-dot').className='status-dot off'; document.getElementById('cam-status-text').textContent='Camera đã đóng'; document.getElementById('cam-header-status').innerHTML='CAM: <span style="color:var(--muted)">● Tắt</span>';
    document.getElementById('btn-cam-open').disabled=false; document.getElementById('btn-cam-close').disabled=true; document.getElementById('btn-screenshot').disabled=true;
}
document.getElementById('btn-cam-open').addEventListener('click', openCamera); document.getElementById('btn-cam-close').addEventListener('click', closeCamera);

// =========================================================================
//  6. CHỤP ẢNH VÀ GHI NHẬN VI PHẠM (ĐÃ FIX LỖI CÚ PHÁP)
// =========================================================================
let countRed = 0, countLane = 0, violations = [], screenshots = [];

function buildSnapPath(now,index){
  const y=now.getFullYear(),mo=String(now.getMonth()+1).padStart(2,'0'),d=String(now.getDate()).padStart(2,'0');
  const h=String(now.getHours()).padStart(2,'0'),m=String(now.getMinutes()).padStart(2,'0'),s=String(now.getSeconds()).padStart(2,'0');
  const n=String(index).padStart(3,'0');
  return{folder:`screenshots/${y}/${mo}/${d}`,filename:`${h}${m}${s}_${n}.jpg`,display:`${y}/${mo}/${d}/${h}${m}${s}_${n}.jpg`,label:`${d}/${mo}/${y} ${h}:${m}:${s}`};
}

function triggerFlash() { const el=document.getElementById('snap-flash'); el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); }

function takeScreenshot(){
  if(!videoStream||!video.videoWidth){showToast('Chụp màn hình','Camera chưa sẵn sàng.');return;}
  const record={dataUrl: captureFrame(''), paths: buildSnapPath(new Date(), screenshots.length+1), label: buildSnapPath(new Date(),0).label}; 
  screenshots.unshift(record); triggerFlash();
  const a=document.createElement('a'); a.href=record.dataUrl; a.download=record.paths.filename; a.click();
  addSnapToGallery(record); showToast('📸 Đã chụp','Lưu: '+record.paths.display);
}

function addSnapToGallery(rec){
  const g=document.getElementById('screenshot-gallery');
  if(g.children.length===1&&g.children[0].style.textAlign==='center') g.innerHTML='';
  const item=document.createElement('div'); item.className='snap-item'; item.title='Click để tải lại';
  
  // Sửa lỗi cú pháp chuỗi HTML
  item.innerHTML = `
    <div style="color:#7ad4ff;font-weight:bold;">📸 ${rec.label}</div>
    <div class="snap-path">${rec.paths.display}</div>
    <img src="${rec.dataUrl}" alt="screenshot">
  `;
  
  item.addEventListener('click',()=>{const a=document.createElement('a');a.href=rec.dataUrl;a.download=rec.paths.filename;a.click();}); g.prepend(item);
}

document.getElementById('btn-screenshot').addEventListener('click',takeScreenshot);

document.getElementById('btn-clear-snaps').addEventListener('click',()=>{ 
    screenshots.length=0; 
    document.getElementById('screenshot-gallery').innerHTML = `<div style="color:var(--muted);font-size:12px;font-family:'Share Tech Mono',monospace;text-align:center;padding:16px 0;">Chưa có ảnh chụp nào</div>`; 
});

function recordViolation(type, imageDataUrl = null) {
  const now = new Date(), date = now.toLocaleDateString('vi-VN'), time = now.toLocaleTimeString('vi-VN');
  const label = type==='RED_LIGHT' ? '🔴 Vượt đèn đỏ' : '⚠️ Đi sai làn';
  const path_csv = imageDataUrl ? `screenshots/${now.getFullYear()}/${now.getMonth()+1}/${now.getDate()}/IMG.jpg` : 'No Image';
  const v = { type, label, date, time, imageDataUrl, path: path_csv }; violations.unshift(v);
  if (type==='RED_LIGHT') { countRed++; document.getElementById('count-red').textContent = countRed; }
  else { countLane++; document.getElementById('count-lane').textContent = countLane; }

  const list = document.getElementById('violation-list');
  if (list.children.length===1 && list.children[0].style.textAlign==='center') list.innerHTML = '';
  const item = document.createElement('div'); item.className = 'viol-item ' + (type==='RED_LIGHT' ? 'red-light' : 'wrong-lane');
  
  // Sửa lỗi cú pháp HTML
  item.innerHTML = `
    <div class="viol-type">${label}</div>
    <div class="viol-time">${time} · ${date}</div>
    <div style="font-size:10px;margin-top:3px;color:${imageDataUrl?'#00e676':'#ff8888'};">
        ${imageDataUrl ? '✅ Ảnh đã ghi nhận' : '⚠️ Không có ảnh (camera chưa bật)'}
    </div>
    ${imageDataUrl ? `<img src="${imageDataUrl}" style="width:100%;border-radius:3px;margin-top:5px;opacity:.85;cursor:pointer;">` : ''}
  `;
  list.prepend(item); showToast('⚠️ VI PHẠM', `${label}\n${time}`);
}

document.getElementById('btn-export').addEventListener('click', () => {
  if (!violations.length) { showToast('Thông báo', 'Chưa có vi phạm nào để xuất.'); return; }
  let csv = 'Thoi_gian,Ngay,Loai_vi_pham,Duong_dan_anh\n'; violations.forEach(v => { csv += `${v.time},${v.date},${v.label},${v.path}\n`; });
  const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' }); const url  = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = `log_vipham_${new Date().toISOString().slice(0,10)}.csv`; a.click(); URL.revokeObjectURL(url);
});

document.getElementById('btn-red-vio').addEventListener('click',()=>recordViolation('RED_LIGHT', (videoStream&&video.videoWidth)?captureFrame('RED_LIGHT'):null));
document.getElementById('btn-lane-vio').addEventListener('click',()=>recordViolation('WRONG_LANE', (videoStream&&video.videoWidth)?captureFrame('WRONG_LANE'):null));

document.getElementById('density-slider').addEventListener('input', e => {
  density = parseInt(e.target.value);
  const fill = document.getElementById('density-bar-fill'), val = document.getElementById('density-val');
  fill.style.width = density+'%'; val.textContent = density+'%';
  fill.style.background = density<40?'#00e676':density<70?'#ffd700':'#ff2d2d'; val.style.color = fill.style.background;
});

let toastTimeout;
function showToast(title,msg){
  document.getElementById('toast-title').textContent=title; document.getElementById('toast-body').textContent=msg;
  const t=document.getElementById('toast'); t.classList.add('show'); clearTimeout(toastTimeout); toastTimeout=setTimeout(()=>t.classList.remove('show'),4500);
}

// =========================================================================
//  7. BẢN ĐỒ THẬT NGÃ TƯ MAI DỊCH (LINE CHART - TRỤC OXY)
// =========================================================================
function genCurve(base) {
    let arr = [];
    for(let i=0; i<=23; i++) {
        let val = base;
        if(i>=6 && i<=9) val += 35; // Tắc sáng
        if(i>=16 && i<=19) val += 45; // Tắc chiều tối
        if(i>=0 && i<=5) val -= 20; // Đêm vắng
        arr.push(Math.max(5, Math.min(95, val + (Math.random()*10 - 5))));
    }
    return arr;
}

const roadsData = [
    { id: 'd1', name: 'Hồ Tùng Mậu', density: 25, trend: 0, hourlyData: genCurve(30) },
    { id: 'd2', name: 'Phạm Văn Đồng', density: 40, trend: 0, hourlyData: genCurve(40) },
    { id: 'd3', name: 'Xuân Thủy', density: 65, trend: 0, hourlyData: genCurve(50) },
    { id: 'd4', name: 'Phạm Hùng', density: 85, trend: 0, hourlyData: genCurve(45) }
];

let activeRoad = null; 
const mapCenter = [21.03675, 105.78150]; 
let trafficMap = L.map('real-map-container', { zoomControl: false, scrollWheelZoom: true, dragging: true }).setView(mapCenter, 16);
L.tileLayer('https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png', { attribution: '&copy; OpenStreetMap' }).addTo(trafficMap);

function getDensityColor(dens) {
    if (dens <= 30) return '#00e676'; if (dens <= 60) return '#ffd700'; 
    if (dens <= 80) return '#ffa500'; return '#ff2d2d';                 
}

let wasJammed = false;
let alertTimeout = null;

function checkAndShowAlert(road) {
    const alertBox = document.getElementById('smart-alert-popup');
    clearTimeout(alertTimeout);

    if(road) {
        document.getElementById('alert-msg').innerHTML = `<b>${road.name}</b><br/>Mật độ: ${Math.round(road.density)}%`;
        let altRoad = roadsData.find(r => r.density < 50 && r.id !== road.id);
        document.getElementById('alert-hint').textContent = road.density >= 60 && altRoad ? `Gợi ý: Chọn ${altRoad.name}.` : "Đường lưu thông tốt.";
        alertBox.classList.remove('hidden');
        alertTimeout = setTimeout(() => alertBox.classList.add('hidden'), 5000); 
        return;
    }
    
    let worstRoad = roadsData.reduce((prev, current) => (prev.density > current.density) ? prev : current);
    if(worstRoad.density >= 80) {
        if(!wasJammed) {
            document.getElementById('alert-msg').innerHTML = `<b>${worstRoad.name}</b><br/>Phát hiện ùn tắc mới.`;
            document.getElementById('alert-hint').textContent = "Tự động phân tích từ hệ thống.";
            alertBox.classList.remove('hidden');
            wasJammed = true;
            alertTimeout = setTimeout(() => alertBox.classList.add('hidden'), 5000);
        }
    } else {
        wasJammed = false;
    }
}

const roadLines = {
    'd1': L.polyline([[21.03750, 105.77650], mapCenter], { weight: 8, opacity: 0.8 }).bindTooltip('Hồ Tùng Mậu').on('click', (e)=>{ handleRoadClick(e, roadsData[0]); }).addTo(trafficMap),
    'd2': L.polyline([[21.04200, 105.78020], mapCenter], { weight: 8, opacity: 0.8 }).bindTooltip('Phạm Văn Đồng').on('click', (e)=>{ handleRoadClick(e, roadsData[1]); }).addTo(trafficMap),
    'd3': L.polyline([mapCenter, [21.03570, 105.78650]], { weight: 8, opacity: 0.8 }).bindTooltip('Xuân Thủy').on('click', (e)=>{ handleRoadClick(e, roadsData[2]); }).addTo(trafficMap),
    'd4': L.polyline([mapCenter, [21.03150, 105.78280]], { weight: 8, opacity: 0.8 }).bindTooltip('Phạm Hùng').on('click', (e)=>{ handleRoadClick(e, roadsData[3]); }).addTo(trafficMap)
};

function handleRoadClick(e, roadData) {
    activeRoad = roadData;
    document.getElementById('left-stats-panel').classList.remove('hidden');
    document.getElementById('right-panel').classList.remove('hidden');
    document.getElementById('right-panel-title').textContent = "🛣️ " + roadData.name;
    
    document.getElementById('val-jam-km').textContent = roadData.density >= 80 ? "1.5 km" : "0.0 km";
    document.getElementById('val-clear-pct').textContent = roadData.density <= 40 ? "Tốt" : (roadData.density >= 80 ? "Kẹt xe" : "Chậm");

    checkAndShowAlert(roadData); 
    renderHourlyChart();
    L.DomEvent.stopPropagation(e); 
}

trafficMap.on('click', closePanels);

function renderTrafficMap() {
    roadsData.forEach(road => {
        if(roadLines[road.id]) roadLines[road.id].setStyle({ color: getDensityColor(road.density) });
    });
    checkAndShowAlert(); 
}

setInterval(() => {
    const currentHour = new Date().getHours();
    roadsData.forEach(road => {
        let change = (Math.random() * 30) - 15;
        road.trend = change; 
        road.density = Math.max(5, Math.min(98, road.density + change));
        road.hourlyData[currentHour] = road.density; 
    });
    renderTrafficMap(); 
    if(activeRoad) renderHourlyChart();
}, 3000);

document.getElementById('map-mode').addEventListener('change', function(e) {
    const sliderBox = document.getElementById('time-slider-container');
    if(e.target.value === 'current') {
        sliderBox.classList.add('hidden');
    } else if(e.target.value === 'custom') {
        sliderBox.classList.remove('hidden');
        document.getElementById('time-slider').dispatchEvent(new Event('input'));
    }
    if(activeRoad) renderHourlyChart();
});

document.getElementById('time-slider').addEventListener('input', function(e) {
    document.getElementById('lbl-time-filter').textContent = e.target.value + "h00";
    if(activeRoad) renderHourlyChart();
});

function renderHourlyChart() {
    if(!activeRoad) return;
    const chartArea = document.getElementById('hourly-chart');
    chartArea.innerHTML = ''; 

    const mode = document.getElementById('map-mode').value;
    const sliderHour = parseInt(document.getElementById('time-slider').value);
    const currentHour = new Date().getHours();

    const svgW = 400; const svgH = 180;
    const padL = 35; const padR = 15; const padT = 15; const padB = 25;
    const graphW = svgW - padL - padR;
    const graphH = svgH - padT - padB;
    const MAX_VEHICLES = 5000; 

    let svg = `<svg viewBox="0 0 ${svgW} ${svgH}" style="width:100%; height:100%; overflow:visible;">`;

    for(let i=0; i<=4; i++) {
        let y = padT + (i * graphH / 4);
        let val = MAX_VEHICLES - (i * MAX_VEHICLES / 4);
        svg += `<line x1="${padL}" y1="${y}" x2="${svgW - padR}" y2="${y}" stroke="#e0e0e0" stroke-width="1"/>`;
        svg += `<text x="${padL - 8}" y="${y + 4}" fill="#777" font-size="10" font-weight="bold" font-family="Inter" text-anchor="end">${val}</text>`;
    }

    for(let i=0; i<=23; i+=4) {
        let x = padL + (i * graphW / 23);
        svg += `<text x="${x}" y="${svgH - 5}" fill="#777" font-size="10" font-weight="bold" font-family="Inter" text-anchor="middle">${i}h</text>`;
    }
    let x23 = padL + graphW;
    svg += `<text x="${x23}" y="${svgH - 5}" fill="#777" font-size="10" font-weight="bold" font-family="Inter" text-anchor="middle">23h</text>`;

    let points = [];
    let circles = '';
    for(let i=0; i<=23; i++) {
        let dens = activeRoad.hourlyData[i];
        let showData = true;

        if(mode === 'current' && i > currentHour) showData = false;
        if(mode === 'custom' && i > sliderHour) showData = false;

        if(showData) {
            dens = Math.min(100, Math.max(0, dens));
            let vehCount = Math.round((dens / 100) * MAX_VEHICLES); 
            
            let x = padL + (i * graphW / 23);
            let y = padT + graphH - (dens * graphH / 100); 
            points.push(`${x},${y}`);

            let color = getDensityColor(dens);
            svg += `<rect x="${x - 4}" y="${y}" width="8" height="${padT + graphH - y}" fill="${color}" opacity="0.4" rx="2" />`;
            circles += `<circle cx="${x}" cy="${y}" r="4" fill="${color}" stroke="#fff" stroke-width="1.5" class="chart-dot" style="cursor:pointer;" onmouseover="showTooltip(evt, ${vehCount}, ${i})" onmouseout="hideTooltip()" onclick="showTooltip(evt, ${vehCount}, ${i})"/>`;
        }
    }

    if(points.length > 0) {
        svg += `<polyline points="${points.join(' ')}" fill="none" stroke="#007bff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>`;
        svg += circles;
    }

    svg += `</svg>`;
    chartArea.innerHTML = svg;
}

window.showTooltip = function(evt, val, hr) {
    const tt = document.getElementById('chart-tooltip');
    tt.innerHTML = `<span style="color:#00e676;">${hr}h00</span><br/><b style="font-size:13px;">${val} xe/h</b>`;
    
    const containerRect = document.getElementById('hourly-chart').getBoundingClientRect();
    let x = evt.clientX - containerRect.left;
    let y = evt.clientY - containerRect.top;
    
    tt.style.left = (x - 30) + 'px';
    tt.style.top = (y - 50) + 'px';
    tt.classList.remove('hidden');
}
window.hideTooltip = function() { document.getElementById('chart-tooltip').classList.add('hidden'); }

// =========================================================================
//  8. ĐỒNG HỒ TỔNG
// =========================================================================
function updateClock() {
    const timeStr = new Date().toLocaleString('vi-VN', { hour12: false });
    const mainClock = document.getElementById('clock');
    const mapClock = document.getElementById('map-live-time');
    if (mainClock) mainClock.textContent = timeStr;
    if (mapClock) mapClock.textContent = timeStr;
    
    if(activeRoad && document.getElementById('map-mode').value === 'current' && new Date().getMinutes() === 0 && new Date().getSeconds() === 0) {
        renderHourlyChart();
    }
}
updateClock(); setInterval(updateClock, 1000);
updateLightUI();
renderTrafficMap();