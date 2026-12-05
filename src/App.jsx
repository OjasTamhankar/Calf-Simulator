import { useEffect, useMemo, useState } from 'react';
import { presets } from './data/presets';
import { deviceController, STATUS } from './services/deviceController';
import { formatElapsed, useSessionTimer } from './hooks/useSessionTimer';

const tabs = [
  { id: 'control', label: 'Session control' },
  { id: 'motors', label: 'Device status' },
  { id: 'info', label: 'Device info' }
];

function App() {
  const [device, setDevice] = useState(() => deviceController.getSnapshot());
  const [activePreset, setActivePreset] = useState('recovery');
  const [busy, setBusy] = useState(false);
  const [manualDurationSeconds, setManualDurationSeconds] = useState(() => presets.find((preset) => preset.id === 'recovery').duration);
  const [sessionDuration, setSessionDuration] = useState(() => presets.find((preset) => preset.id === 'recovery').duration);
  const [activeTab, setActiveTab] = useState('control');

  const isConnected = device.connection === STATUS.CONNECTED;
  const isRunning = device.status === STATUS.RUNNING;
  const activeProgram = presets.find((preset) => preset.id === activePreset);
  const modeName = activeProgram?.label ?? 'Manual';
  const { elapsed, remaining, progress, reset } = useSessionTimer(isRunning, sessionDuration);

  const visualStyle = useMemo(() => ({
    '--wave-speed': `${Math.max(0.34, 1.75 - device.frequency / 55)}s`,
    '--ring-speed': `${Math.max(0.7, (1.75 - device.frequency / 55) * 1.65)}s`,
    '--wave-opacity': 0.34 + device.intensity / 150
  }), [device.frequency, device.intensity]);

  const updateFromController = (snapshot) => setDevice(snapshot);

  const toggleMassage = async () => {
    if (!isConnected || busy) return;
    setBusy(true);
    try {
      if (!isRunning && remaining === 0) reset();
      updateFromController(isRunning ? await deviceController.stop() : await deviceController.start());
    } finally {
      setBusy(false);
    }
  };

  const toggleConnection = async () => {
    if (busy) return;
    setBusy(true);
    try {
      updateFromController(isConnected ? await deviceController.disconnect() : await deviceController.connect());
    } finally {
      setBusy(false);
    }
  };

  const setFrequency = async (value) => {
    updateFromController(await deviceController.setFrequency(value));
    setActivePreset('manual');
  };

  const setIntensity = async (value) => {
    updateFromController(await deviceController.setIntensity(value));
    setActivePreset('manual');
  };

  const updateManualDuration = (minutes) => {
    const nextSeconds = Math.max(1, Number(minutes) || 1) * 60;
    setManualDurationSeconds(nextSeconds);
    setActivePreset('manual');
    setSessionDuration(nextSeconds);
    if (!isRunning) reset();
  };

  const applyPreset = async (preset) => {
    setActivePreset(preset.id);
    setManualDurationSeconds(preset.duration);
    setSessionDuration(preset.duration);
    reset();
    updateFromController(await deviceController.applyPreset(preset));
  };

  useEffect(() => {
    if (!isRunning || !activeProgram) return;
    const output = getProgramOutput(activeProgram.program, progress);
    void deviceController.setProgramOutput(output).then(setDevice);
  }, [activeProgram, isRunning, progress]);

  useEffect(() => {
    if (!isRunning || remaining > 0) return;
    void deviceController.stop().then(setDevice);
  }, [isRunning, remaining]);

  return (
    <main className="app-shell" id="home" style={visualStyle}>
      <Header
        connection={device.connection}
        status={device.status}
        onToggleConnection={toggleConnection}
        busy={busy}
      />

      <section className="dashboard" aria-label="Calf massager dashboard">
        <div className="dashboard-heading">
          <div>
            <p className="eyebrow">CALF MASSAGER</p>
            <h1>Session dashboard</h1>
            <p className="heading-copy">Set up and monitor your massage session.</p>
          </div>
          <span className="simulation-note"><span aria-hidden="true" /> Local simulation</span>
        </div>

        <nav className="tab-list" role="tablist" aria-label="Dashboard sections" onKeyDown={(event) => {
          const currentIndex = tabs.findIndex((tab) => tab.id === activeTab);
          const direction = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
          const targetIndex = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : (currentIndex + direction + tabs.length) % tabs.length;
          if (direction || event.key === 'Home' || event.key === 'End') {
            event.preventDefault();
            setActiveTab(tabs[targetIndex].id);
            document.getElementById(`tab-${tabs[targetIndex].id}`)?.focus();
          }
        }}>
          {tabs.map((tab) => (
            <button
              key={tab.id}
              id={`tab-${tab.id}`}
              className={`tab${activeTab === tab.id ? ' is-active' : ''}`}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              aria-controls={`panel-${tab.id}`}
              tabIndex={activeTab === tab.id ? 0 : -1}
              onClick={() => setActiveTab(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </nav>

        <div className="tab-panels">
          {tabs.map((tab) => (
            <div
              key={tab.id}
              className="tab-panel"
              id={`panel-${tab.id}`}
              role="tabpanel"
              aria-labelledby={`tab-${tab.id}`}
              tabIndex={0}
              hidden={activeTab !== tab.id}
            >
              {tab.id === 'control' && (
                <ControlView
                  device={device}
                  isConnected={isConnected}
                  isRunning={isRunning}
                  busy={busy}
                  activePreset={activePreset}
                  modeName={modeName}
                  elapsed={elapsed}
                  remaining={remaining}
                  progress={progress}
                  manualDurationSeconds={manualDurationSeconds}
                  onFrequencyChange={setFrequency}
                  onIntensityChange={setIntensity}
                  onFrequencyStep={(amount) => void setFrequency(device.frequency + amount)}
                  onDurationChange={updateManualDuration}
                  onApplyPreset={applyPreset}
                  onToggleMassage={toggleMassage}
                />
              )}
              {tab.id === 'motors' && <DeviceStatusView device={device} />}
              {tab.id === 'info' && <DeviceInfoView device={device} modeName={modeName} />}
            </div>
          ))}
        </div>
      </section>
      <footer className="page-footer">CALF//FLOW <span>·</span> Device controls prototype</footer>
    </main>
  );
}

function Header({ connection, status, onToggleConnection, busy }) {
  const connected = connection === STATUS.CONNECTED;
  return (
    <header className="topbar">
      <a className="brand" href="#home" aria-label="CALF FLOW home">
        <span className="brand-icon" aria-hidden="true">C</span>
        <span>CALF<span className="brand-slash">//</span>FLOW</span>
      </a>
      <div className="header-actions">
        <div className="device-state">
          <span className={`status-dot ${status === STATUS.RUNNING ? 'is-running' : ''}`} />
          <span className="device-state-copy"><small>DEVICE</small><strong>{statusLabel(status)}</strong></span>
        </div>
        <button
          className="connection-button"
          type="button"
          onClick={onToggleConnection}
          disabled={busy}
          aria-label={`${connected ? 'Disconnect from' : 'Connect to'} simulated ESP32`}
        >
          <span className={`connection-dot ${connected ? '' : 'is-offline'}`} />
          <span>{connected ? 'Connected' : 'Disconnected'}</span>
          <span className="connection-device">ESP32</span>
        </button>
      </div>
    </header>
  );
}

function ControlView({
  device, isConnected, isRunning, busy, activePreset, modeName, elapsed, remaining, progress,
  manualDurationSeconds, onFrequencyChange, onIntensityChange, onFrequencyStep, onDurationChange,
  onApplyPreset, onToggleMassage
}) {
  return (
    <div className="control-layout">
      <section className="visual-card card" aria-label="Current session">
        <div className="card-heading">
          <div><p className="eyebrow">YOUR SESSION</p><h2>{modeName} massage</h2></div>
          <span className={`state-badge ${isRunning ? 'is-active' : ''}`}><span />{isRunning ? 'In progress' : 'Ready'}</span>
        </div>
        <DeviceVisual isRunning={isRunning} />
        <div className="session-clock">
          <div className="timer-row">
            <span>{isRunning ? 'TIME REMAINING' : elapsed > 0 ? 'TIME ELAPSED' : 'SESSION DURATION'}</span>
            <strong>{formatElapsed(isRunning ? remaining : (elapsed || manualDurationSeconds))}</strong>
          </div>
          <div className="progress-track" role="progressbar" aria-label="Session progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.round(progress * 100)}>
            <span style={{ transform: `scaleX(${progress})` }} />
          </div>
          <div className="timer-foot"><span>{isRunning ? `${formatElapsed(elapsed)} elapsed` : 'Timer starts with your session'}</span><span>{formatElapsed(manualDurationSeconds)} total</span></div>
        </div>
        <Waveform frequency={device.frequency} intensity={device.intensity} isRunning={isRunning} />
      </section>

      <section className="settings-card card" aria-label="Massage settings">
        <div className="card-heading settings-heading"><div><p className="eyebrow">PERSONALIZE</p><h2>Session settings</h2></div></div>
        <div className="setting-control">
          <div className="setting-label"><label htmlFor="frequency">Frequency</label><strong>{device.frequency}<small>Hz</small></strong></div>
          <div className="slider-with-steps">
            <button type="button" className="step-button" onClick={() => onFrequencyStep(-1)} disabled={device.frequency <= 10} aria-label="Decrease frequency">−</button>
            <input id="frequency" type="range" min="10" max="80" step="1" value={device.frequency} onChange={(event) => onFrequencyChange(event.target.value)} aria-valuetext={`${device.frequency} hertz`} />
            <button type="button" className="step-button" onClick={() => onFrequencyStep(1)} disabled={device.frequency >= 80} aria-label="Increase frequency">+</button>
          </div>
          <div className="range-hints"><span>10 Hz</span><span>80 Hz</span></div>
        </div>

        <div className="setting-control">
          <div className="setting-label"><label htmlFor="intensity">Intensity</label><strong>{device.intensity}<small>%</small></strong></div>
          <input id="intensity" className="range-input" type="range" min="0" max="100" step="1" value={device.intensity} onChange={(event) => onIntensityChange(event.target.value)} aria-valuetext={`${device.intensity} percent`} />
          <div className="range-hints"><span>Gentle</span><span>Strong</span></div>
        </div>

        <div className="setting-control duration-control">
          <div className="setting-label"><label htmlFor="duration">Session duration</label><strong>{formatElapsed(manualDurationSeconds)}</strong></div>
          <input id="duration" className="range-input" type="range" min="1" max="90" step="1" value={Math.round(manualDurationSeconds / 60)} onChange={(event) => onDurationChange(event.target.value)} disabled={isRunning} aria-valuetext={`${Math.round(manualDurationSeconds / 60)} minutes`} />
          <div className="range-hints"><span>1 min</span><span>90 min</span></div>
        </div>

        <div className="preset-section">
          <div className="section-label"><h3>Presets</h3><span>Choose a program</span></div>
          <div className="preset-list">
            {presets.map((preset) => (
              <button key={preset.id} type="button" className={`preset-option${activePreset === preset.id ? ' is-selected' : ''}`} onClick={() => onApplyPreset(preset)} aria-pressed={activePreset === preset.id}>
                <span className="preset-check" aria-hidden="true">{activePreset === preset.id ? '✓' : ''}</span>
                <span className="preset-copy"><strong>{preset.label}</strong><small>{preset.frequency} Hz · {preset.intensity}%</small></span>
                <span className="preset-duration">{formatElapsed(preset.duration)}</span>
              </button>
            ))}
          </div>
        </div>

        <button className={`session-button${isRunning ? ' is-stop' : ''}`} type="button" onClick={onToggleMassage} disabled={busy || !isConnected}>
          <span className="button-icon" aria-hidden="true">{isRunning ? 'Ⅱ' : '▶'}</span>
          {busy ? 'Please wait…' : !isConnected ? 'Connect device to begin' : isRunning ? 'Stop session' : 'Start session'}
        </button>
        {!isConnected && <p className="connection-hint">Connect the simulator to enable session controls.</p>}
      </section>
    </div>
  );
}

function DeviceVisual({ isRunning }) {
  return (
    <div className={`device-illustration${isRunning ? ' is-running' : ''}`} role="img" aria-label={`Illustration of a calf massager, ${isRunning ? 'session active' : 'session idle'}`}>
      <div className="ambient-orbit orbit-one" /><div className="ambient-orbit orbit-two" />
      <div className="calf-shape"><span className="calf-highlight" /><span className="cuff cuff-top" /><span className="cuff cuff-bottom" /><span className="device-module"><span className="module-light" /><span className="module-button" /><span className="module-mark" /></span></div>
      <div className="illustration-caption"><span className="caption-mark" />Calf compression device</div>
    </div>
  );
}

function Waveform({ frequency, intensity, isRunning }) {
  const bars = Array.from({ length: 32 }, (_, index) => {
    const wave = Math.sin(index * 0.72 + frequency / 8);
    const height = 8 + Math.abs(wave) * 18 + intensity * 0.1;
    return <span key={index} style={{ '--bar-height': `${height}px`, '--bar-delay': `${index * 0.026}s` }} />;
  });
  return (
    <div className={`waveform${isRunning ? ' is-running' : ''}`}>
      <div className="waveform-title"><span>Vibration pattern</span><span>{isRunning ? 'Live' : 'Standby'}</span></div>
      <div className="waveform-bars" aria-hidden="true">{bars}</div>
    </div>
  );
}

function DeviceStatusView({ device }) {
  const connected = device.connection === STATUS.CONNECTED;
  const metrics = [
    { label: 'Motor state', value: statusLabel(device.motorStatus), detail: 'Simulated device state', icon: 'M' },
    { label: 'Battery', value: `${device.battery}%`, detail: 'Simulator value', icon: 'B' },
    { label: 'Frequency', value: `${device.frequency} Hz`, detail: 'Current setting', icon: 'F' },
    { label: 'Intensity', value: `${device.intensity}%`, detail: 'Current setting', icon: 'I' }
  ];
  return (
    <section className="status-view" aria-label="Simulated device status">
      <div className="view-intro"><div><p className="eyebrow">DEVICE MONITOR</p><h2>Device status</h2><p>Current values reported by the local simulator.</p></div><span className={`status-summary${connected ? '' : ' is-offline'}`}><span />{connected ? 'Simulator connected' : 'Simulator disconnected'}</span></div>
      <div className="metric-grid">
        {metrics.map((metric) => <article className="metric-card card" key={metric.label}><span className="metric-icon" aria-hidden="true">{metric.icon}</span><span className="metric-label">{metric.label}</span><strong>{metric.value}</strong><small>{metric.detail}</small></article>)}
      </div>
      <div className="notice-card"><span className="notice-icon" aria-hidden="true">i</span><p>This prototype does not read physical motor sensors. RPM, temperature, current, and voltage are not available in the simulator.</p></div>
    </section>
  );
}

function DeviceInfoView({ device, modeName }) {
  return (
    <section className="info-view" aria-label="Device information">
      <div className="view-intro"><div><p className="eyebrow">ABOUT THIS DEVICE</p><h2>Device information</h2><p>Operating details for the CALF//FLOW prototype.</p></div></div>
      <div className="info-layout">
        <article className="info-overview card"><span className="overview-icon" aria-hidden="true">C</span><p className="eyebrow">PRODUCT OVERVIEW</p><h3>CALF//FLOW</h3><p>A dashboard prototype for managing timed calf massage sessions and device settings.</p><span className="simulation-tag">Local device simulation</span></article>
        <article className="info-details card"><h3>Device details</h3><InfoRow label="Model" value="CF-1500 PRO" /><InfoRow label="Firmware" value="v1.1.1" /><InfoRow label="Connection" value={device.connection === STATUS.CONNECTED ? 'Connected · simulated' : 'Disconnected'} /><InfoRow label="Device state" value={statusLabel(device.status)} /><InfoRow label="Selected session" value={modeName} /></article>
        <article className="info-details card"><h3>Operating parameters</h3><InfoRow label="Frequency range" value="10–80 Hz" /><InfoRow label="Intensity range" value="0–100%" /><InfoRow label="Manual session" value="1–90 minutes" /><div className="info-divider" /><h3 className="modes-title">Available programs</h3><div className="mode-chips">{presets.map((preset) => <span key={preset.id}>{preset.label}</span>)}</div></article>
      </div>
      <div className="notice-card"><span className="notice-icon" aria-hidden="true">i</span><p>Connection, battery, and motor values are simulated in this prototype. It is not currently connected to physical hardware.</p></div>
    </section>
  );
}

function InfoRow({ label, value }) {
  return <div className="info-row"><span>{label}</span><strong>{value}</strong></div>;
}

function statusLabel(value = '') {
  const labels = { CONNECTED: 'Connected', DISCONNECTED: 'Disconnected', READY: 'Ready', RUNNING: 'Running', ACTIVE: 'Active', IDLE: 'Idle', OFFLINE: 'Offline' };
  return labels[value] ?? value.toLowerCase();
}

function getProgramOutput(program, progress) {
  const nextIndex = program.findIndex((step) => step.progress >= progress);
  const resolvedNextIndex = nextIndex === -1 ? program.length - 1 : nextIndex;
  const next = program[resolvedNextIndex];
  const previous = program[Math.max(resolvedNextIndex - 1, 0)];
  const range = next.progress - previous.progress || 1;
  const position = Math.min(1, Math.max(0, (progress - previous.progress) / range));
  return {
    frequency: previous.frequency + (next.frequency - previous.frequency) * position,
    intensity: previous.intensity + (next.intensity - previous.intensity) * position
  };
}

export default App;
