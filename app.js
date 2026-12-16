import { initializeApp } from "https://www.gstatic.com/firebasejs/12.7.0/firebase-app.js";
import { getAuth, signInAnonymously } from "https://www.gstatic.com/firebasejs/12.7.0/firebase-auth.js";
import { getDatabase, ref, onValue, set, get } from "https://www.gstatic.com/firebasejs/12.7.0/firebase-database.js";

const firebaseConfig = {
  apiKey: "AIzaSyB9-FYcrAgyAPitLZrJpxyMZs27TEtc9AQ",
  authDomain: "arnold-28517.firebaseapp.com",
  databaseURL: "https://arnold-28517-default-rtdb.europe-west1.firebasedatabase.app",
  projectId: "arnold-28517",
  storageBucket: "arnold-28517.firebasestorage.app",
  messagingSenderId: "443115176489",
  appId: "1:443115176489:web:844e596c22d9e63acb5238",
  measurementId: "G-LG8ZRN9EWD"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getDatabase(app);

const $ = id => document.getElementById(id);
let sensorRecords = [];
let chart;

function setConnection(message, good=false) {
  $("connectionText").textContent = message;
  document.querySelector(".tiny-dot").style.background = good ? "#22c55e" : "#f59e0b";
}

function updateClock() {
  const now = new Date();
  $("clock").textContent = now.toLocaleTimeString("en-PH", {hour12:false});
  $("today").textContent = now.toLocaleDateString("en-PH", {year:"numeric",month:"short",day:"2-digit"});
}
setInterval(updateClock, 1000); updateClock();

function flattenSensorData(data) {
  const rows = [];
  if (!data || typeof data !== "object") return rows;
  for (const [date, times] of Object.entries(data)) {
    if (!times || typeof times !== "object") continue;
    for (const [time, values] of Object.entries(times)) {
      if (!values || typeof values !== "object") continue;
      const temperature = Number(values.temperature ?? values.temp);
      const humidity = Number(values.humidity);
      if (Number.isFinite(temperature) && Number.isFinite(humidity)) {
        rows.push({date, time, temperature, humidity});
      }
    }
  }
  return rows.sort((a,b) => (a.date+a.time).localeCompare(b.date+b.time));
}

function renderChart(rows) {
  const selectedDate = $("dateFilter").value || new Date().toISOString().slice(0,10);
  const selected = rows.filter(r => r.date === selectedDate);
  const ctx = $("sensorChart");
  if (chart) chart.destroy();
  chart = new Chart(ctx, {
    type:"line",
    data:{
      labels:selected.map(r => r.time.replaceAll("-",":")),
      datasets:[
        {label:"Temperature °C",data:selected.map(r=>r.temperature),borderColor:"#fb7185",backgroundColor:"rgba(251,113,133,.10)",tension:.3,pointRadius:2,yAxisID:"y"},
        {label:"Humidity %",data:selected.map(r=>r.humidity),borderColor:"#22d3ee",backgroundColor:"rgba(34,211,238,.08)",tension:.3,pointRadius:2,yAxisID:"y1"}
      ]
    },
    options:{responsive:true,maintainAspectRatio:false,interaction:{mode:"index",intersect:false},
      plugins:{legend:{display:false}},
      scales:{x:{ticks:{color:"#8294a8",maxTicksLimit:8},grid:{color:"rgba(130,148,168,.10)"}},
        y:{position:"left",ticks:{color:"#fb9aaa"},grid:{color:"rgba(130,148,168,.10)"}},
        y1:{position:"right",ticks:{color:"#67e8f9"},grid:{drawOnChartArea:false}}}}
  });
}

function renderHistory(rows) {
  const selectedDate = $("dateFilter").value || new Date().toISOString().slice(0,10);
  const selected = rows.filter(r=>r.date===selectedDate).slice().reverse();
  $("recordCount").textContent = `${selected.length} RECORDS`;
  $("historyBody").innerHTML = selected.length ? selected.map(r =>
    `<tr><td>${r.time.replaceAll("-",":")}</td><td>${r.temperature.toFixed(1)} °C</td><td>${r.humidity.toFixed(1)} %</td></tr>`
  ).join("") : `<tr><td colspan="3" class="empty">No records for this date.</td></tr>`;
}

function renderLatest(rows) {
  if (!rows.length) return;
  const r = rows[rows.length-1];
  $("temperatureValue").textContent = r.temperature.toFixed(1);
  $("humidityValue").textContent = r.humidity.toFixed(1);
  $("temperatureState").textContent = `Latest: ${r.time.replaceAll("-",":")}`;
  $("humidityState").textContent = `Latest: ${r.time.replaceAll("-",":")}`;
}

function renderLeds(status) {
  const led1 = !!(status && status.LED1);
  const led2 = !!(status && status.LED2);
  for (const [n,on] of [[1,led1],[2,led2]]) {
    $(`led${n}Dot`).classList.toggle("on",on);
    $(`led${n}Status`).textContent = on ? "ON" : "OFF";
    $(`led${n}Status`).classList.toggle("on",on);
    $(`led${n}Button`).textContent = on ? "TURN OFF MANUAL" : "TURN ON MANUAL";
  }
}

function readSettings(settings={}) {
  $("emailEnabled").checked = settings.emailEnabled ?? true;
  $("motionAlertEnabled").checked = settings.motionAlertEnabled ?? true;
  $("recipientEmail").value = settings.recipientEmail ?? "";
  $("temperatureLow").value = settings.temperatureLow ?? 20;
  $("temperatureHigh").value = settings.temperatureHigh ?? 30;
  $("humidityLow").value = settings.humidityLow ?? 40;
  $("humidityHigh").value = settings.humidityHigh ?? 80;
}

async function saveSettings() {
  const settings = {
    emailEnabled: $("emailEnabled").checked,
    motionAlertEnabled: $("motionAlertEnabled").checked,
    recipientEmail: $("recipientEmail").value.trim(),
    temperatureLow: Number($("temperatureLow").value),
    temperatureHigh: Number($("temperatureHigh").value),
    humidityLow: Number($("humidityLow").value),
    humidityHigh: Number($("humidityHigh").value)
  };
  if (!settings.recipientEmail || !settings.recipientEmail.includes("@")) {
    $("saveMessage").textContent = "Enter a valid recipient email.";
    return;
  }
  if (settings.temperatureLow >= settings.temperatureHigh || settings.humidityLow >= settings.humidityHigh) {
    $("saveMessage").textContent = "Check your low and high threshold values.";
    return;
  }
  try {
    await set(ref(db,"emailSettings"),settings);
    $("saveMessage").textContent = "Settings saved to Firebase. ESP32 will read them.";
  } catch (e) {
    $("saveMessage").textContent = "Save failed: " + e.message;
  }
}

async function toggleManualLed(number) {
  try {
    const controlRef = ref(db,`LED_Control/LED${number}`);
    const snap = await get(controlRef);
    const current = snap.exists() ? !!snap.val() : false;
    await set(controlRef,!current);
  } catch(e) {
    alert("LED command failed: " + e.message);
  }
}

$("dateFilter").value = new Date().toISOString().slice(0,10);
$("dateFilter").addEventListener("change",()=>{renderChart(sensorRecords);renderHistory(sensorRecords);});
$("saveEmailSettings").addEventListener("click",saveSettings);
$("led1Button").addEventListener("click",()=>toggleManualLed(1));
$("led2Button").addEventListener("click",()=>toggleManualLed(2));

onValue(ref(db,"ESP32_Data"), snap => {
  sensorRecords = flattenSensorData(snap.val());
  renderLatest(sensorRecords);
  renderChart(sensorRecords);
  renderHistory(sensorRecords);
}, error => setConnection("Sensor read error: "+error.message));

onValue(ref(db,"LED_Status"), snap => renderLeds(snap.val() || {}));
onValue(ref(db,"Motion_Status/detected"), snap => {
  const detected = !!snap.val();
  $("motionStatus").textContent = detected ? "MOTION DETECTED" : "NO MOTION";
  $("motionStatus").style.color = detected ? "#fbbf24" : "#a7b5c5";
  $("motionDescription").textContent = detected ? "Automatic LED priority active" : "Monitoring movement";
  $("motionDot").style.background = detected ? "#f59e0b" : "#64748b";
  $("motionDot").style.boxShadow = detected ? "0 0 10px #f59e0b" : "none";
});
onValue(ref(db,"emailSettings"), snap => readSettings(snap.val() || {}));

signInAnonymously(auth).then(() => setConnection("Connected to Firebase Realtime Database",true))
  .catch(error => setConnection("Firebase authentication failed: "+error.message));
