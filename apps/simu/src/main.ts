import './style.css'
import { JayeoneSimulator } from './simulation-engine'
import { validateSeedData } from './seed-validator'
import { supabase } from './lib/supabase'

const gatewayUrl = import.meta.env.VITE_GATEWAY_URL || 'http://localhost:3000'

document.querySelector<HTMLDivElement>('#app')!.innerHTML = `
  <div style="background: #000; color: #fff; min-height: 100vh; padding: 2rem; font-family: 'Inter', sans-serif;">
    <header style="border-bottom: 1px solid #333; padding-bottom: 1rem; margin-bottom: 2rem;">
      <h1 style="font-weight: 900; letter-spacing: -0.05em; color: #10b981; margin: 0;">🛡️ Jayeone Sim2Real</h1>
      <p style="color: #666; margin: 0.5rem 0 0 0; font-size: 0.8rem; text-transform: uppercase; tracking: 0.1em;">Ecosystem stress test & validation</p>
    </header>
    
    <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 1.5rem;">
      <div id="status-card" style="background: #111; padding: 1.5rem; border-radius: 1rem; border: 1px solid #333;">
        <p style="text-transform: uppercase; font-size: 0.6rem; font-weight: 900; color: #666; margin-bottom: 0.5rem;">Engine Status</p>
        <h2 id="status-text" style="margin: 0; font-size: 1.5rem; color: #10b981;">IDLE</h2>
        <p id="last-tick" style="font-size: 0.7rem; color: #444; margin-top: 0.5rem;">Last sync: Never</p>
      </div>

      <div style="background: #111; padding: 1.5rem; border-radius: 1rem; border: 1px solid #333;">
        <p style="text-transform: uppercase; font-size: 0.6rem; font-weight: 900; color: #666; margin-bottom: 0.5rem;">Avg Trust Score</p>
        <h2 id="trust-score" style="margin: 0; font-size: 1.5rem;">0.00</h2>
      </div>
    </div>

    <div style="margin-top: 1.5rem; display: grid; grid-template-columns: repeat(3, 1fr); gap: 1rem;">
      <div style="background: #111; padding: 1rem; border-radius: 0.8rem; border: 1px solid #222;">
        <p style="font-size: 0.6rem; color: #666; margin-bottom: 0.2rem;">ACTIVE FARMERS</p>
        <p id="farmers-count" style="font-size: 1.2rem; font-weight: 900; margin: 0;">0</p>
      </div>
      <div style="background: #111; padding: 1rem; border-radius: 0.8rem; border: 1px solid #222;">
        <p style="font-size: 0.6rem; color: #666; margin-bottom: 0.2rem;">PENDING REVIEWS</p>
        <p id="reviews-count" style="font-size: 1.2rem; font-weight: 900; margin: 0;">0</p>
      </div>
      <div style="background: #111; padding: 1rem; border-radius: 0.8rem; border: 1px solid #222;">
        <p style="font-size: 0.6rem; color: #666; margin-bottom: 0.2rem;">OPEN DISPUTES</p>
        <p id="disputes-count" style="font-size: 1.2rem; font-weight: 900; margin: 0;">0</p>
      </div>
    </div>

    <div style="margin-top: 2rem;">
      <button id="tick-btn" style="width: 100%; padding: 1.2rem; border-radius: 1rem; border: none; background: #10b981; color: #000; font-weight: 900; cursor: pointer; text-transform: uppercase; letter-spacing: 0.05em; transition: all 0.2s;">
        RUN ECOSYSTEM TICK
      </button>
      <p style="text-align: center; color: #444; font-size: 0.7rem; margin-top: 1rem;">Simulates farmer scan → AI evaluation → Real DB update</p>
    </div>

    <div id="log-console" style="margin-top: 2rem; background: #080808; border: 1px solid #1a1a1a; padding: 1rem; border-radius: 0.5rem; height: 150px; overflow-y: auto; font-family: monospace; font-size: 0.8rem; color: #0f0;">
      <div style="color: #666;">> System Ready.</div>
    </div>
  </div>
`

const sim = new JayeoneSimulator();
const logEl = document.querySelector('#log-console')!;

function escapeHtml(str: string): string {
  const el = document.createElement('span');
  el.textContent = str;
  return el.innerHTML;
}

function addLog(msg: string) {
  const div = document.createElement('div');
  div.innerHTML = `<span style="color: #444;">[${new Date().toLocaleTimeString()}]</span> ${escapeHtml(msg)}`;
  logEl.prepend(div);
}

// Initial Sync
(async () => {
  addLog('Initializing Sim2Real Sync...');
  const isSeedValid = await validateSeedData(supabase);
  if (isSeedValid) addLog('✅ Seed data validated.');
  else addLog('⚠️ Warning: Seed data inconsistency detected.');
  
  const state = await sim.refreshState(supabase);
  updateUI(state);
})();

function updateUI(state: any) {
  document.querySelector('#status-text')!.textContent = state.status;
  document.querySelector('#status-text')!.setAttribute('style', `margin: 0; font-size: 1.5rem; color: ${state.status === 'RUNNING' ? '#10b981' : '#f59e0b'};`);
  document.querySelector('#farmers-count')!.textContent = state.activeFarmers;
  document.querySelector('#reviews-count')!.textContent = state.pendingReviews;
  document.querySelector('#disputes-count')!.textContent = state.disputesOpen;
  document.querySelector('#trust-score')!.textContent = state.trustScoreAverage.toFixed(2);
  document.querySelector('#last-tick')!.textContent = `Last sync: ${new Date(state.lastTick).toLocaleTimeString()}`;
}

document.querySelector('#tick-btn')?.addEventListener('click', async () => {
  const btn = document.querySelector('#tick-btn') as HTMLButtonElement;
  btn.disabled = true;
  btn.style.opacity = '0.5';
  
  addLog('Triggering ecosystem tick...');
  const state = await sim.runTick(supabase, gatewayUrl);
  updateUI(state);
  addLog('✅ Tick complete. State synchronized.');
  
  btn.disabled = false;
  btn.style.opacity = '1';
});
