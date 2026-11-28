'use strict';
/* Browser-only research harness. NEVER upload frames/descriptors.
 * This uses face-api.js models independent from Hamyar's server-side Edge.
 * Two-person distances are exploratory; NOT certified identity recognition. */
const $ = id => document.getElementById(id);
const FACE_MODEL_BASE = 'https://cdn.jsdelivr.net/gh/justadudewhohacks/face-api.js-models@master';
const MIN_SAMPLES = 3;
const EXPERIMENTAL_THRESHOLD = 0.50;
const MIN_MARGIN = 0.05;
const state = {
  loaded: false, stream: null, busy: false,
  records: { A: [], B: [] }, trials: [], lastCapture: { A: 0, B: 0 },
};
const video = $('camera');
function say(message, error=false) {
  $('status').textContent = message;
  $('status').classList.toggle('error', !!error);
}
function filled(who) { return state.records[who].length >= MIN_SAMPLES; }
function canTest() { return filled('A') && filled('B') && state.stream && !state.busy; }
function consent(who) { return $('consent'+who).checked; }
function d(x,y) { return faceapi.euclideanDistance(x,y); }
function referenceAudit() {
  const within = {};
  for (const who of ['A','B']) {
    const records=state.records[who], distances=[];
    for (let i=0;i<records.length;i++) for (let j=i+1;j<records.length;j++)
      distances.push(d(records[i],records[j]));
    within[who]=distances.length ? Math.max(...distances) : null;
  }
  const between = state.records.A.length && state.records.B.length
    ? d(average(state.records.A),average(state.records.B)) : null;
  return { maxIntraA:within.A, maxIntraB:within.B, referenceSeparation:between,
    warning: within.A!==null && within.A>0.52 || within.B!==null && within.B>0.52 ||
      between!==null && between<0.42 };
}
function updateAudit() {
  const info=referenceAudit(), parts=[];
  if(info.maxIntraA!==null) parts.push('بیشینه فاصله نمونه‌های A: '+info.maxIntraA.toFixed(3));
  if(info.maxIntraB!==null) parts.push('بیشینه فاصله نمونه‌های B: '+info.maxIntraB.toFixed(3));
  if(info.referenceSeparation!==null) parts.push('فاصله دو مرجع: '+info.referenceSeparation.toFixed(3));
  $('referenceAudit').className='result'+(info.warning?' bad':'');
  $('referenceAudit').textContent=parts.length ? parts.join(' | ')+(info.warning?' — هشدار سازگاری مرجع؛ نمونه‌ها را بازبینی یا از نو ثبت کن.':' — بررسی تشخیصی، نه تضمین هویت.') :
    'بعد از ثبت دو نفر، سازگاری نمونه‌ها نشان داده می‌شود.';
}

function refresh() {
  $('loadBtn').disabled = state.busy || state.loaded;
  $('startBtn').disabled = state.busy || !state.loaded || !!state.stream;
  $('stopBtn').disabled = !state.stream;
  $('claimed').disabled = state.busy;
  for (const who of ['A','B']) {
    $('count'+who).textContent = state.records[who].length + ' / ' + MIN_SAMPLES;
    $('enroll'+who).disabled = state.busy || !state.stream || !consent(who) || filled(who);
  }
  $('testBtn').disabled = !canTest() || !consent('A') || !consent('B') || !$('frameConfirmed').checked;
  $('exportBtn').disabled = state.trials.length === 0;
  $('readyBadge').textContent = filled('A') && filled('B') ? 'آماده آزمون' : 'در انتظار نمونه‌ها';
  $('cameraBadge').textContent = state.stream ? 'دوربین روشن' : 'دوربین خاموش';
  $('totalTests').textContent = String(state.trials.length);
  $('correctTests').textContent = String(state.trials.filter(x=>x.correct).length);
  $('wrongTests').textContent = String(state.trials.filter(x=>!x.correct).length);
  updateAudit();
}
async function busyRun(action) {
  if (state.busy) return;
  state.busy = true;
  refresh();
  try { await action(); }
  catch (error) {
    console.error('Camera lab (no face data)', error?.name || 'Error');
    say('خطا: ' + (error?.message || 'مشکل نامشخص') , true);
  } finally { state.busy = false; refresh(); }
}
async function loadModels() {
  await busyRun(async () => {
    if (!window.faceapi) throw Error('کتابخانه پردازش تصویر بارگذاری نشده است؛ اتصال اینترنت را بررسی کن.');
    say('در حال دریافت سه مدل تشخیص، نقاط چهره و بردار تطبیق…');
    // Models are fetched from public CDN. NO images or descriptors are sent.
    await Promise.all([
      faceapi.nets.tinyFaceDetector.loadFromUri(FACE_MODEL_BASE + '/tiny_face_detector'),
      faceapi.nets.faceLandmark68TinyNet.loadFromUri(FACE_MODEL_BASE + '/face_landmark_68_tiny'),
      faceapi.nets.faceRecognitionNet.loadFromUri(FACE_MODEL_BASE + '/face_recognition'),
    ]);
    state.loaded = true;
    say('مدل‌های آزمایشی آماده شدند. حالا دوربین جلو را روشن کن.');
  });
}
async function startCamera() {
  await busyRun(async () => {
    if (!navigator.mediaDevices?.getUserMedia || !window.isSecureContext)
      throw Error('برای باز کردن دوربین، لینک HTTPS را در Chrome موبایل باز کن.');
    state.stream = await navigator.mediaDevices.getUserMedia({
      audio: false, video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } }
    });
    video.srcObject = state.stream;
    await video.play();
    $('camHint').hidden = true;
    say('دوربین فعال است. یک نفر روبه‌روی دوربین قرار بگیرد؛ سپس ثبت را لمس کن.');
  });
}
function stopCamera() {
  const stream = state.stream;
  if (stream) stream.getTracks().forEach(track => track.stop());
  state.stream = null;
  video.srcObject = null;
  $('camHint').hidden = false;
  $('camHint').textContent = 'دوربین خاموش است؛ برای ادامه دوباره آن را روشن کن.';
  $('overlay').getContext('2d')?.clearRect(0,0,$('overlay').width,$('overlay').height);
  say('دوربین خاموش شد. نمونه‌های موقت هنوز در حافظه هستند؛ برای حذف کامل، پاک‌کردن همه نمونه‌ها را بزن.');
  refresh();
}
function average(descriptors) {
  const out = new Float32Array(descriptors[0].length);
  for (const d of descriptors) for (let i=0;i<out.length;i++) out[i] += d[i] / descriptors.length;
  return out;
}
async function describeCurrentFace() {
  if (!state.stream || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA)
    throw Error('تصویر دوربین هنوز آماده نیست.');
  const started = performance.now();
  const opts = new faceapi.TinyFaceDetectorOptions({ inputSize: 416, scoreThreshold: 0.5 });
  const faces = await faceapi.detectAllFaces(video, opts).withFaceLandmarks(true).withFaceDescriptors();
  if (faces.length !== 1) throw Error(faces.length ? 'بیش از یک چهره دیده شد. فقط یک نفر در کادر باشد.' : 'چهره پیدا نشد. نور و فاصله را تنظیم کن.');
  const { box } = faces[0].detection;
  if (box.width < video.videoWidth * 0.13 || box.height < video.videoHeight * 0.13)
    throw Error('چهره کوچک است. کمی نزدیک‌تر بیا.');
  if (faces[0].detection.score < .60) throw Error('اطمینان تشخیص اولیه پایین است. نور را بیشتر کن.');
  // The raw camera frame and the descriptor are never written to disk or sent to a server.
  return { descriptor: Float32Array.from(faces[0].descriptor),
    ms: Math.round(performance.now()-started),
    detectionScore: Math.round(faces[0].detection.score*100)/100 };
}
async function enroll(who) {
  await busyRun(async () => {
    if (!consent(who)) throw Error('ابتدا رضایت داوطلب را تأیید کن.');
    if (filled(who)) throw Error('سه نمونه این داوطلب قبلاً ثبت شده است.');
    if (Date.now() - state.lastCapture[who] < 650) throw Error('بین دو تصویر کمی مکث کن.');
    say('در حال بررسی فریم داوطلب '+who+'…');
    const result = await describeCurrentFace();
    // Prevent silently mixing two different reference identities.
    const existing = state.records[who];
    if(existing.length && Math.max(...existing.map(ref=>d(ref,result.descriptor)))>0.60)
      throw Error('نمونه جدید با مرجع همین داوطلب تفاوت زیادی دارد؛ شخص حاضر و نور را بررسی کن و در صورت لزوم نمونه‌ها را از اول ثبت کن.');
    if(state.records[who==='A'?'B':'A'].length &&
        d(result.descriptor,average(state.records[who==='A'?'B':'A']))<0.30)
      throw Error('این نمونه بیش از حد به مرجع داوطلب دیگر شباهت دارد. احتمال اشتباه در انتخاب A/B؛ ثبت انجام نشد.');
    state.records[who].push(result.descriptor);
    state.lastCapture[who] = Date.now();
    say('نمونه '+state.records[who].length+' از '+MIN_SAMPLES+' برای داوطلب '+who+' در حافظه موقت ثبت شد. زمان پردازش: '+result.ms+' میلی‌ثانیه.');
  });
}
async function testFrame() {
  await busyRun(async () => {
    if (!filled('A') || !filled('B') || !consent('A') || !consent('B')) throw Error('ابتدا ثبت سه نمونه و رضایت هر دو داوطلب را کامل کن.');
    if (!$('frameConfirmed').checked) throw Error('ابتدا شخص حاضر در تصویر را به‌صورت مستقل تأیید کن.');
    // Freeze the independently witnessed expected identity before async inference.
    const claimed = $('claimed').value;
    $('frameConfirmed').checked = false;
    say('در حال تطبیق همین تصویر با دو نمونه ثبت‌شده…');
    const result = await describeCurrentFace();
    const dA = faceapi.euclideanDistance(result.descriptor, average(state.records.A));
    const dB = faceapi.euclideanDistance(result.descriptor, average(state.records.B));
    const nearest = dA < dB ? 'A' : 'B';
    const best = Math.min(dA, dB);
    const margin = Math.abs(dA - dB);
    const guess = best <= EXPERIMENTAL_THRESHOLD && margin >= MIN_MARGIN ? nearest : 'نامشخص';
    const correct = guess === claimed;
    $('scoreA').textContent = dA.toFixed(3);
    $('scoreB').textContent = dB.toFixed(3);
    $('result').className = 'result '+(correct ? 'good':'bad');
    $('result').textContent = correct
      ? '✓ تطبیق آزمایشی با داوطلب '+claimed+' هم‌خوان بود. (این نتیجه هویت‌سنجی معتبر نیست.)'
      : '✕ نتیجه با انتظار هم‌خوان نیست؛ نزدیک‌ترین نتیجه: '+guess+'. تصاویر، نور و فاصله را بررسی کن.';
    state.trials.push({
      expected: claimed, predicted: guess, correct, a: +dA.toFixed(3), b: +dB.toFixed(3),
      margin: +margin.toFixed(3), elapsedMs: result.ms,
      identityWitnessed: true, referenceAudit: {
        maxIntraA: referenceAudit().maxIntraA===null?null:+referenceAudit().maxIntraA.toFixed(3),
        maxIntraB: referenceAudit().maxIntraB===null?null:+referenceAudit().maxIntraB.toFixed(3),
        separation: referenceAudit().referenceSeparation===null?null:+referenceAudit().referenceSeparation.toFixed(3),
      },
    });
    say('آزمون '+state.trials.length+' ثبت شد. زمان محاسبه: '+result.ms+' میلی‌ثانیه.');
  });
}
function clearAll() {
  state.records.A.length = 0;
  state.records.B.length = 0;
  state.trials.length = 0;
  state.lastCapture = { A: 0, B: 0 };
  $('consentA').checked = false;
  $('consentB').checked = false;
  $('frameConfirmed').checked = false;
  $('scoreA').textContent='—';
  $('scoreB').textContent='—';
  $('result').className='result';
  $('result').textContent='نمونه‌ها پاک شدند. برای شروع، رضایت هر دو داوطلب را دوباره ثبت کن.';
  say('همه نمونه‌های چهره و نتایج در حافظه صفحه پاک شدند.');
  refresh();
}
function exportReport() {
  const report = {
    purpose: 'exploratory-two-consenting-adult-camera-smoke-test-not-identity-certification',
    engine: 'browser-face-api.js-independent-of-Hamyar-Edge',
    photosStored: false, descriptorsIncluded: false,
    thresholds: {euclidean: EXPERIMENTAL_THRESHOLD, minMargin: MIN_MARGIN},
    protocolVersion: 2, witnessConfirmationRequired: true,
    referenceIntegrity: {
      maxWithinA: referenceAudit().maxIntraA,
      maxWithinB: referenceAudit().maxIntraB,
      betweenReferences: referenceAudit().referenceSeparation,
      warning: referenceAudit().warning
    },
    sampleCounts: {A:state.records.A.length,B:state.records.B.length},
    trials: state.trials.map(x=>({...x})), total:state.trials.length,
    correct:state.trials.filter(x=>x.correct).length,
  };
  const blob = new Blob([JSON.stringify(report,null,2)],{type:'application/json'});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href=url; a.download='hamyar-two-face-local-test.json'; a.click();
  setTimeout(()=>URL.revokeObjectURL(url),4000);
}
$('loadBtn').addEventListener('click',loadModels);
$('startBtn').addEventListener('click',startCamera);
$('stopBtn').addEventListener('click',stopCamera);
$('enrollA').addEventListener('click',()=>enroll('A'));
$('enrollB').addEventListener('click',()=>enroll('B'));
$('testBtn').addEventListener('click',testFrame);
$('frameConfirmed').addEventListener('change',refresh);
$('claimed').addEventListener('change',()=>{
  $('claimedLabel').textContent='داوطلب '+$('claimed').value;
  $('frameConfirmed').checked=false;
  refresh();
});
$('exportBtn').addEventListener('click',exportReport);
$('resetBtn').addEventListener('click',clearAll);
for(const who of ['A','B']) $('consent'+who).addEventListener('change',()=>{
  if (!consent(who) && state.records[who].length) {
    state.records[who].length=0;
    state.trials.length=0;
    $('frameConfirmed').checked=false;
    $('result').textContent='با لغو رضایت، نمونه‌های آن داوطلب و نتایج قبلی پاک شد.';
    say('رضایت داوطلب '+who+' لغو شد و داده‌های مرتبط از حافظه پاک شدند.');
  }
  refresh();
});
window.addEventListener('pagehide',()=>{
  stopCamera();
  clearAll();
});
refresh();
