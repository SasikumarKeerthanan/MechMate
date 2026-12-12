import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useVehicleOwner } from '../../context/VehicleOwnerContext';
import { vehicleOwnerApi } from '../../api/services';
import VehicleSelector from '../../components/vehicle-owner/VehicleSelector';
import DiagnosisResultView from '../../components/vehicle-owner/DiagnosisResultView';
import { isWithinDateRange } from '../../utils/vehicleOwnerValidation';
import './VehicleOwnerPages.css';

function normalizeLiveDiagnosis(item) {
  const snap = item?.vehicle_snapshot;
  const vehicleName = snap
    ? [snap.nickname, [snap.brand, snap.model, snap.year].filter(Boolean).join(' ')].filter(Boolean).join(' — ') || snap.vehicle_type || 'Vehicle'
    : 'Manual / Historical Vehicle';
  const createdDate = item?.created_at ? String(item.created_at).slice(0, 10) : 'Date not recorded';

  return {
    ...item,
    reference_no: item.id,
    date: createdDate,
    vehicle_name: vehicleName,
    symptoms: item.symptom_description || 'No symptom description recorded',
    summary: item.diagnosis_summary || (item.processing_status === 'completed' ? 'No summary recorded' : `Status: ${item.processing_status || 'incomplete'}`),
    severity: item.severity || 'Unknown',
    status: item.processing_status || 'incomplete',
    possible_causes: Array.isArray(item.possible_causes) ? item.possible_causes : [],
    recommended_actions: Array.isArray(item.recommended_actions) ? item.recommended_actions : [],
    recommended_parts: Array.isArray(item.recommended_parts) ? item.recommended_parts : [],
    recommended_services: Array.isArray(item.recommended_services) ? item.recommended_services : [],
  };
}

const PROBLEM_CONDITIONS = [
  'During engine startup',
  'While driving',
  'While idling',
  'During braking',
  'During acceleration',
  'Other',
];

const SYMPTOM_EXAMPLES = [
  'Unusual knocking or squealing noise from front wheels when braking',
  'Engine struggles to start in the morning and idles roughly',
  'Excessive vibration in the steering wheel above 60 km/h',
];

const MAX_SYMPTOM_LEN = 1000;
const MIN_SYMPTOM_LEN = 10;

export default function AIDiagnosisPage() {
  const { vehicles, defaultVehicle, diagnosisRecords, isDemonstrationMode } = useVehicleOwner();
  const [searchParams] = useSearchParams();
  const initialVehicleIdParam = searchParams.get('vehicleId');
  const initialTabParam = searchParams.get('tab');
  const initialDiagnosisIdParam = searchParams.get('diagnosisId');

  const [activeTab, setActiveTab] = useState(
    initialTabParam === 'history' ? 'history' : 'new'
  );

  // Vehicle selection state
  const [vehicleMode, setVehicleMode] = useState(
    vehicles.length > 0 ? 'registered' : 'manual'
  );
  const [selectedVehicleId, setSelectedVehicleId] = useState(() => {
    if (initialVehicleIdParam && vehicles.some((v) => v.id === initialVehicleIdParam)) {
      return initialVehicleIdParam;
    }
    return defaultVehicle?.id || vehicles[0]?.id || '';
  });
  const [manualVehicle, setManualVehicle] = useState({
    vehicle_type: 'Car',
    brand: 'Toyota',
    model: 'Corolla Axio',
    year: String(new Date().getFullYear()),
    fuel_type: 'Petrol',
    transmission_type: 'Automatic',
    mileage: '',
  });

  // Symptom & Context state
  const [symptoms, setSymptoms] = useState('');
  const [startedWhen, setStartedWhen] = useState('');
  const [frequency, setFrequency] = useState('');
  const [conditions, setConditions] = useState([]);
  const [warningLights, setWarningLights] = useState('');
  const [additionalNotes, setAdditionalNotes] = useState('');

  // Form submission state
  const [formErrors, setFormErrors] = useState({});
  const [submitState, setSubmitState] = useState('idle'); // idle | loading | unavailable
  const [activeResult, setActiveResult] = useState(null);

  // Voice Input UI state
  const mediaSupported =
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
  const [recordingState, setRecordingState] = useState('idle'); // idle | recording | recorded | error
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [voiceError, setVoiceError] = useState('');
  const [transcriptPreview, setTranscriptPreview] = useState('');
  const streamRef = useRef(null);
  const timerRef = useRef(null);
  const micRequestIdRef = useRef(0);

  // History tab filters
  const [historySearch, setHistorySearch] = useState('');
  const [historyVehicleFilter, setHistoryVehicleFilter] = useState('all');
  const [historySeverityFilter, setHistorySeverityFilter] = useState('all');
  const [historyDateFrom, setHistoryDateFrom] = useState('');
  const [historyDateTo, setHistoryDateTo] = useState('');
  const [historySort, setHistorySort] = useState('newest');
  const [modalHistoryResult, setModalHistoryResult] = useState(null);

  // Live diagnosis history state (!isDemonstrationMode)
  const [liveDiagnoses, setLiveDiagnoses] = useState([]);
  const [liveNextCursor, setLiveNextCursor] = useState(null);
  const [liveCoverageNote, setLiveCoverageNote] = useState('');
  const [liveLoading, setLiveLoading] = useState(false);
  const [liveLoadingMore, setLiveLoadingMore] = useState(false);
  const [liveError, setLiveError] = useState('');
  const [liveRetryTick, setLiveRetryTick] = useState(0);

  const historyDateError =
    historyDateFrom && historyDateTo && historyDateFrom > historyDateTo
      ? 'From date cannot be later than To date.'
      : '';

  // Sync ?vehicleId= if navigated dynamically
  useEffect(() => {
    if (initialVehicleIdParam && vehicles.some((v) => v.id === initialVehicleIdParam)) {
      setVehicleMode('registered');
      setSelectedVehicleId(initialVehicleIdParam);
    }
  }, [initialVehicleIdParam, vehicles]);

  // Cleanup microphone stream and timer on unmount
  const stopStream = () => {
    micRequestIdRef.current += 1;
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  };

  useEffect(() => {
    return () => stopStream();
  }, []);

  useEffect(() => {
    if (activeTab !== 'new') {
      stopStream();
      setRecordingState((prev) => (prev === 'recording' ? 'idle' : prev));
    }
  }, [activeTab]);

  const formatDuration = (secs) => {
    const mins = Math.floor(secs / 60);
    const rem = secs % 60;
    return `${mins}:${rem < 10 ? '0' : ''}${rem}`;
  };

  const handleStartRecording = async () => {
    if (!mediaSupported) {
      setRecordingState('error');
      setVoiceError('Microphone access is not supported in this browser.');
      return;
    }

    const requestId = micRequestIdRef.current + 1;
    micRequestIdRef.current = requestId;
    setVoiceError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (micRequestIdRef.current !== requestId) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      streamRef.current = stream;
      setRecordingSeconds(0);
      setRecordingState('recording');

      timerRef.current = setInterval(() => {
        setRecordingSeconds((prev) => prev + 1);
      }, 1000);
    } catch {
      if (micRequestIdRef.current !== requestId) return;
      setRecordingState('error');
      setVoiceError(
        'Microphone permission was denied or no microphone is available. Please type your symptoms instead.'
      );
    }
  };

  const handleStopRecording = () => {
    stopStream();
    setRecordingState('recorded');
  };

  const handleClearRecording = () => {
    stopStream();
    setRecordingSeconds(0);
    setVoiceError('');
    setTranscriptPreview('');
    setRecordingState('idle');
  };

  const toggleCondition = (cond) => {
    setConditions((prev) =>
      prev.includes(cond) ? prev.filter((c) => c !== cond) : [...prev, cond]
    );
  };

  const handleResetForm = () => {
    setSymptoms('');
    setStartedWhen('');
    setFrequency('');
    setConditions([]);
    setWarningLights('');
    setAdditionalNotes('');
    setFormErrors({});
    setSubmitState('idle');
    handleClearRecording();
  };

  const validateDiagnosisForm = () => {
    const next = {};
    const combinedText = symptoms.trim() || transcriptPreview.trim();

    if (!combinedText) {
      next.symptoms = 'Please describe the vehicle symptoms (or enter transcript text).';
    } else if (combinedText.length < MIN_SYMPTOM_LEN) {
      next.symptoms = `Please enter at least ${MIN_SYMPTOM_LEN} characters so the problem is clear.`;
    }

    if (vehicleMode === 'manual') {
      const yr = Number(manualVehicle.year);
      const maxYear = new Date().getFullYear() + 1;
      if (!manualVehicle.year || !Number.isInteger(yr) || yr < 1950 || yr > maxYear) {
        next.year = `Enter a valid year between 1950 and ${maxYear}.`;
      }
      if (manualVehicle.mileage !== '' && (Number.isNaN(Number(manualVehicle.mileage)) || Number(manualVehicle.mileage) < 0)) {
        next.mileage = 'Mileage must be 0 or greater.';
      }
    }

    return next;
  };

  const handleAnalyseSubmit = (e) => {
    e.preventDefault();
    const nextErrors = validateDiagnosisForm();
    setFormErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setSubmitState('loading');
    setTimeout(() => {
      setSubmitState('unavailable');
    }, 350);
  };

  const handlePreviewDemoFixture = () => {
    const demoSample = diagnosisRecords[0];
    if (demoSample) {
      setActiveResult(demoSample);
      setActiveTab('results');
    }
  };

  const filteredHistory = useMemo(() => {
    const term = historySearch.trim().toLowerCase();
    const list = diagnosisRecords.filter((rec) => {
      if (historyVehicleFilter !== 'all' && rec.vehicle_id !== historyVehicleFilter) {
        return false;
      }
      if (
        historySeverityFilter !== 'all' &&
        String(rec.severity || '').toLowerCase() !== historySeverityFilter.toLowerCase()
      ) {
        return false;
      }
      if (!historyDateError && !isWithinDateRange(rec.date, historyDateFrom, historyDateTo)) {
        return false;
      }
      if (!term) return true;
      return (
        rec.vehicle_name?.toLowerCase().includes(term) ||
        rec.symptoms?.toLowerCase().includes(term) ||
        rec.summary?.toLowerCase().includes(term) ||
        rec.reference_no?.toLowerCase().includes(term)
      );
    });

    return [...list].sort((a, b) => {
      if (historySort === 'oldest') return String(a.date).localeCompare(String(b.date));
      return String(b.date).localeCompare(String(a.date));
    });
  }, [diagnosisRecords, historySearch, historyVehicleFilter, historySeverityFilter, historyDateFrom, historyDateTo, historyDateError, historySort]);

  const buildLiveDiagnosisParams = useCallback(
    (cursor = null) => {
      const params = { sort: historySort, limit: 20 };
      if (cursor) params.cursor = cursor;
      if (historySearch.trim()) params.q = historySearch.trim();
      if (historyVehicleFilter !== 'all') params.vehicle_id = historyVehicleFilter;
      if (historySeverityFilter !== 'all') params.severity = historySeverityFilter;
      if (!historyDateError) {
        if (historyDateFrom) params.from_date = historyDateFrom;
        if (historyDateTo) params.to_date = historyDateTo;
      }
      return params;
    },
    [historySearch, historyVehicleFilter, historySeverityFilter, historyDateFrom, historyDateTo, historyDateError, historySort]
  );

  useEffect(() => {
    if (isDemonstrationMode || historyDateError) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setLiveLoading(true);
      setLiveError('');
      vehicleOwnerApi
        .getDiagnoses(buildLiveDiagnosisParams(null), { signal: controller.signal })
        .then((res) => {
          if (controller.signal.aborted) return;
          const payload = res.data?.data || res.data || {};
          const items = Array.isArray(payload.items) ? payload.items.map(normalizeLiveDiagnosis) : [];
          setLiveDiagnoses(items);
          setLiveNextCursor(payload.next_cursor || null);
          setLiveCoverageNote(payload.search_coverage_note || '');
        })
        .catch((err) => {
          if (controller.signal.aborted || err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED') {
            return;
          }
          setLiveDiagnoses([]);
          setLiveError(err?.response?.data?.message || 'Unable to load diagnosis history.');
        })
        .finally(() => {
          if (!controller.signal.aborted) setLiveLoading(false);
        });
    }, 250);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [isDemonstrationMode, historyDateError, buildLiveDiagnosisParams, liveRetryTick]);

  useEffect(() => {
    if (isDemonstrationMode || !initialDiagnosisIdParam) return;
    const controller = new AbortController();
    vehicleOwnerApi
      .getDiagnosis(initialDiagnosisIdParam, { signal: controller.signal })
      .then((res) => {
        if (controller.signal.aborted) return;
        const diag = res.data?.data?.diagnosis || res.data?.diagnosis;
        if (diag) {
          setActiveResult(normalizeLiveDiagnosis(diag));
          setActiveTab('results');
        }
      })
      .catch(() => {
        // Ignore missing/unauthorized diagnosis deep-links safely
      });
    return () => controller.abort();
  }, [isDemonstrationMode, initialDiagnosisIdParam]);

  const handleLoadMoreDiagnoses = () => {
    if (isDemonstrationMode || !liveNextCursor || liveLoadingMore) return;
    setLiveLoadingMore(true);
    vehicleOwnerApi
      .getDiagnoses(buildLiveDiagnosisParams(liveNextCursor))
      .then((res) => {
        const payload = res.data?.data || res.data || {};
        const more = Array.isArray(payload.items) ? payload.items.map(normalizeLiveDiagnosis) : [];
        setLiveDiagnoses((prev) => [...prev, ...more]);
        setLiveNextCursor(payload.next_cursor || null);
      })
      .catch((err) => {
        setLiveError(err?.response?.data?.message || 'Unable to load more diagnosis records.');
      })
      .finally(() => {
        setLiveLoadingMore(false);
      });
  };

  const displayedHistory = isDemonstrationMode ? filteredHistory : liveDiagnoses;

  return (
    <div className="vo-page">
      <div className="vo-demo-banner" role="note">
        <span>
          <strong>AI Diagnosis Preview (Phase 05.2):</strong> AI fault analysis and voice
          speech-to-text are not yet integrated (scheduled for Phase 14). Form validation, voice
          recording UI, and demonstration result/history views are active for frontend review.
        </span>
        <span className="vo-badge vo-badge--blue">AI Pending Phase 14</span>
      </div>

      <div className="vo-page-header">
        <div>
          <h2 className="vo-page-heading">AI Vehicle Diagnosis</h2>
          <p className="vo-page-desc">
            Select a vehicle, describe symptoms by text or voice interface, and review structured diagnostic results.
          </p>
        </div>
      </div>

      {/* Tabs */}
      <div className="vo-tabs" role="tablist" aria-label="AI Vehicle Diagnosis Tabs">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'new'}
          className={`vo-tab-btn ${activeTab === 'new' ? 'vo-tab-btn--active' : ''}`}
          onClick={() => setActiveTab('new')}
        >
          New Diagnosis
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'results'}
          className={`vo-tab-btn ${activeTab === 'results' ? 'vo-tab-btn--active' : ''}`}
          onClick={() => setActiveTab('results')}
        >
          Diagnosis Results
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'history'}
          className={`vo-tab-btn ${activeTab === 'history' ? 'vo-tab-btn--active' : ''}`}
          onClick={() => setActiveTab('history')}
        >
          Diagnosis History ({isDemonstrationMode ? diagnosisRecords.length : liveDiagnoses.length})
        </button>
      </div>

      {/* ── TAB 1: NEW DIAGNOSIS ───────────────────────────────────────── */}
      {activeTab === 'new' && (
        <form onSubmit={handleAnalyseSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '20px' }} noValidate>
          {/* 4.1 Vehicle Selection */}
          <section className="vo-card">
            <div className="vo-card-head">
              <h3 className="vo-card-title">1. Vehicle Selection</h3>
            </div>
            <div className="vo-card-body">
              <VehicleSelector
                vehicles={vehicles}
                mode={vehicleMode}
                onModeChange={setVehicleMode}
                selectedVehicleId={selectedVehicleId}
                onSelectVehicleId={setSelectedVehicleId}
                manualVehicle={manualVehicle}
                onManualChange={setManualVehicle}
                errors={formErrors}
              />
            </div>
          </section>

          {/* 4.2 & 4.3 Symptom Input & Voice Interface */}
          <section className="vo-card">
            <div className="vo-card-head">
              <h3 className="vo-card-title">2. Symptom Description</h3>
              <span style={{ fontSize: '0.78rem', color: '#64748b' }}>
                {symptoms.length} / {MAX_SYMPTOM_LEN} characters
              </span>
            </div>
            <div className="vo-card-body" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div className="vo-form-field">
                <label htmlFor="diag-symptoms">Describe what you hear, feel, or observe *</label>
                <textarea
                  id="diag-symptoms"
                  rows={4}
                  maxLength={MAX_SYMPTOM_LEN}
                  value={symptoms}
                  onChange={(e) => {
                    setSymptoms(e.target.value);
                    if (formErrors.symptoms) setFormErrors((p) => ({ ...p, symptoms: undefined }));
                  }}
                  placeholder="Example: High-pitched squealing sound from front right wheel when braking at low speeds..."
                />
                {formErrors.symptoms && <span className="vo-field-err">{formErrors.symptoms}</span>}
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
                <span style={{ fontSize: '0.78rem', fontWeight: 600, color: '#64748b' }}>
                  Example guidance:
                </span>
                {SYMPTOM_EXAMPLES.map((ex) => (
                  <button
                    key={ex}
                    type="button"
                    className="vo-btn vo-btn--secondary vo-btn--sm"
                    onClick={() => setSymptoms(ex)}
                  >
                    Use Example
                  </button>
                ))}
                {symptoms && (
                  <button
                    type="button"
                    className="vo-btn vo-btn--danger vo-btn--sm"
                    onClick={() => setSymptoms('')}
                  >
                    Clear Description
                  </button>
                )}
              </div>

              {/* 4.3 Voice Input Interface */}
              <div className="vo-voice-box">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px' }}>
                  <div>
                    <div style={{ fontSize: '0.88rem', fontWeight: 700, color: '#0f172a' }}>
                      Voice Symptom Input (UI Preview — Speech-to-Text Pending Phase 14)
                    </div>
                    <div style={{ fontSize: '0.78rem', color: '#64748b' }}>
                      Audio is captured locally only when you press Start and is not sent to any external service.
                    </div>
                  </div>
                  <span className="vo-badge vo-badge--slate">
                    Duration: {formatDuration(recordingSeconds)}
                  </span>
                </div>

                {!mediaSupported && (
                  <div className="vo-field-warn">
                    Browser microphone capture API is unavailable in this environment.
                  </div>
                )}

                {voiceError && <div className="vo-field-err">{voiceError}</div>}

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center' }}>
                  {recordingState !== 'recording' ? (
                    <button
                      type="button"
                      className="vo-btn vo-btn--secondary vo-btn--sm"
                      onClick={handleStartRecording}
                      disabled={!mediaSupported}
                    >
                      🎙 Start Recording
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="vo-btn vo-btn--danger-solid vo-btn--sm"
                      onClick={handleStopRecording}
                    >
                      <span className="vo-rec-dot" /> Stop Recording ({formatDuration(recordingSeconds)})
                    </button>
                  )}

                  {(recordingState === 'recorded' || transcriptPreview) && (
                    <button
                      type="button"
                      className="vo-btn vo-btn--secondary vo-btn--sm"
                      onClick={handleClearRecording}
                    >
                      Cancel / Clear Recording
                    </button>
                  )}
                </div>

                {recordingState === 'recorded' && (
                  <div style={{ fontSize: '0.8rem', color: '#1e40af', background: '#eff6ff', padding: '8px 12px', borderRadius: '8px' }}>
                    Local recording stopped ({formatDuration(recordingSeconds)}). Automated speech-to-text transcription will be enabled in Phase 14; you may type or edit notes below.
                  </div>
                )}

                <div className="vo-form-field">
                  <label htmlFor="diag-transcript">Voice Transcript Preview / Editable Notes</label>
                  <textarea
                    id="diag-transcript"
                    rows={2}
                    value={transcriptPreview}
                    onChange={(e) => setTranscriptPreview(e.target.value)}
                    placeholder="Speech-to-text output will appear here in Phase 14. You can also type notes manually."
                  />
                </div>
              </div>
            </div>
          </section>

          {/* 4.4 Additional Problem Information */}
          <section className="vo-card">
            <div className="vo-card-head">
              <h3 className="vo-card-title">3. Additional Context (Optional)</h3>
            </div>
            <div className="vo-card-body" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div className="vo-form-grid">
                <div className="vo-form-field">
                  <label htmlFor="diag-started">When did the problem start?</label>
                  <input
                    id="diag-started"
                    type="text"
                    value={startedWhen}
                    onChange={(e) => setStartedWhen(e.target.value)}
                    placeholder="e.g. 3 days ago"
                  />
                </div>

                <div className="vo-form-field">
                  <label htmlFor="diag-freq">Frequency</label>
                  <select id="diag-freq" value={frequency} onChange={(e) => setFrequency(e.target.value)}>
                    <option value="">Select frequency (optional)</option>
                    <option value="Constant">Constant (every drive)</option>
                    <option value="Intermittent">Intermittent</option>
                    <option value="Occasional">Occasional / First time</option>
                  </select>
                </div>

                <div className="vo-form-field vo-form-field--full">
                  <label>Conditions when problem occurs</label>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', marginTop: '4px' }}>
                    {PROBLEM_CONDITIONS.map((cond) => (
                      <label
                        key={cond}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '6px',
                          textTransform: 'none',
                          fontSize: '0.84rem',
                          fontWeight: 500,
                          background: '#f8fafc',
                          border: '1px solid #e2e8f0',
                          borderRadius: '8px',
                          padding: '6px 10px',
                          cursor: 'pointer',
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={conditions.includes(cond)}
                          onChange={() => toggleCondition(cond)}
                          style={{ width: '15px', height: '15px' }}
                        />
                        {cond}
                      </label>
                    ))}
                  </div>
                </div>

                <div className="vo-form-field">
                  <label htmlFor="diag-lights">Dashboard Warning Indicators</label>
                  <input
                    id="diag-lights"
                    type="text"
                    value={warningLights}
                    onChange={(e) => setWarningLights(e.target.value)}
                    placeholder="e.g. Check Engine, ABS, Battery, None"
                  />
                </div>

                <div className="vo-form-field">
                  <label htmlFor="diag-notes">Additional Notes</label>
                  <input
                    id="diag-notes"
                    type="text"
                    value={additionalNotes}
                    onChange={(e) => setAdditionalNotes(e.target.value)}
                    placeholder="Recent repairs or weather conditions"
                  />
                </div>
              </div>

              {submitState === 'unavailable' && (
                <div
                  style={{
                    background: '#fffbeb',
                    border: '1px solid #fde68a',
                    color: '#92400e',
                    borderRadius: '10px',
                    padding: '14px 16px',
                    fontSize: '0.86rem',
                    lineHeight: 1.55,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '10px',
                  }}
                  role="status"
                >
                  <span>
                    <strong>AI Analysis Not Yet Available:</strong> Your inputs passed frontend
                    validation, however live AI diagnosis processing will be integrated in Phase 14.
                    No fabricated diagnosis was generated from your symptoms.
                  </span>
                  <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="vo-btn vo-btn--primary vo-btn--sm"
                      onClick={handlePreviewDemoFixture}
                    >
                      Preview Sample Result Layout (Demo Fixture)
                    </button>
                    <button
                      type="button"
                      className="vo-btn vo-btn--secondary vo-btn--sm"
                      onClick={() => setSubmitState('idle')}
                    >
                      Dismiss
                    </button>
                  </div>
                </div>
              )}

              <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', paddingTop: '6px' }}>
                <button
                  type="submit"
                  className="vo-btn vo-btn--primary"
                  disabled={submitState === 'loading'}
                >
                  {submitState === 'loading' ? 'Checking Inputs…' : 'Analyse Vehicle'}
                </button>
                <button type="button" className="vo-btn vo-btn--secondary" onClick={handleResetForm}>
                  Reset Form
                </button>
              </div>
            </div>
          </section>
        </form>
      )}

      {/* ── TAB 2: DIAGNOSIS RESULTS ─────────────────────────────────────── */}
      {activeTab === 'results' && (
        <section className="vo-card">
          <div className="vo-card-head">
            <h3 className="vo-card-title">Diagnosis Results</h3>
          </div>
          <div className="vo-card-body">
            {!activeResult ? (
              <div className="vo-empty-state">
                <h3 style={{ margin: '0 0 8px', color: '#0f172a' }}>No Diagnosis Result Selected</h3>
                <p style={{ margin: '0 0 16px', fontSize: '0.88rem' }}>
                  Submit a form on the New Diagnosis tab or preview a demonstration result fixture from Diagnosis History.
                </p>
                <div style={{ display: 'flex', gap: '10px', justifyContent: 'center', flexWrap: 'wrap' }}>
                  <button type="button" className="vo-btn vo-btn--primary vo-btn--sm" onClick={() => setActiveTab('new')}>
                    Go to New Diagnosis
                  </button>
                  <button type="button" className="vo-btn vo-btn--secondary vo-btn--sm" onClick={handlePreviewDemoFixture}>
                    Load Demo Sample Result
                  </button>
                </div>
              </div>
            ) : (
              <DiagnosisResultView
                result={activeResult}
                onStartNewDiagnosis={() => setActiveTab('new')}
                onViewHistory={() => setActiveTab('history')}
              />
            )}
          </div>
        </section>
      )}

      {/* ── TAB 3: DIAGNOSIS HISTORY ─────────────────────────────────────── */}
      {activeTab === 'history' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div className="vo-toolbar">
            <input
              type="search"
              className="vo-search-input"
              value={historySearch}
              onChange={(e) => setHistorySearch(e.target.value)}
              placeholder="Search by vehicle, symptom, or reference no..."
              aria-label="Search diagnosis history"
            />
            <select
              className="vo-select"
              value={historyVehicleFilter}
              onChange={(e) => setHistoryVehicleFilter(e.target.value)}
              aria-label="Filter by vehicle"
            >
              <option value="all">All Vehicles</option>
              {vehicles.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.nickname || `${v.brand} ${v.model}`}
                </option>
              ))}
            </select>
            <select
              className="vo-select"
              value={historySeverityFilter}
              onChange={(e) => setHistorySeverityFilter(e.target.value)}
              aria-label="Filter by severity"
            >
              <option value="all">All Severities</option>
              <option value="Low">Low</option>
              <option value="Moderate">Moderate</option>
              <option value="High">High</option>
              <option value="Critical">Critical</option>
              <option value="Unknown">Unknown</option>
            </select>
            <input
              type="date"
              className="vo-select"
              value={historyDateFrom}
              onChange={(e) => setHistoryDateFrom(e.target.value)}
              aria-label="Filter diagnosis history from date"
            />
            <input
              type="date"
              className="vo-select"
              value={historyDateTo}
              onChange={(e) => setHistoryDateTo(e.target.value)}
              aria-label="Filter diagnosis history to date"
            />
            <select
              className="vo-select"
              value={historySort}
              onChange={(e) => setHistorySort(e.target.value)}
              aria-label="Sort diagnosis history"
            >
              <option value="newest">Newest First</option>
              <option value="oldest">Oldest First</option>
            </select>
            {(historySearch || historyVehicleFilter !== 'all' || historySeverityFilter !== 'all' || historyDateFrom || historyDateTo) && (
              <button
                type="button"
                className="vo-btn vo-btn--secondary vo-btn--sm"
                onClick={() => {
                  setHistorySearch('');
                  setHistoryVehicleFilter('all');
                  setHistorySeverityFilter('all');
                  setHistoryDateFrom('');
                  setHistoryDateTo('');
                }}
              >
                Clear Filters
              </button>
            )}
          </div>
          {historyDateError && <span className="vo-error-text">{historyDateError}</span>}
          {!isDemonstrationMode && liveCoverageNote && (
            <div style={{ fontSize: '0.8rem', color: '#64748b' }}>{liveCoverageNote}</div>
          )}

          {!isDemonstrationMode && liveError && (
            <div className="vo-empty-state" role="alert">
              <p style={{ margin: '0 0 12px', color: '#b91c1c' }}>{liveError}</p>
              <button
                type="button"
                className="vo-btn vo-btn--secondary vo-btn--sm"
                onClick={() => setLiveRetryTick((t) => t + 1)}
              >
                Retry
              </button>
            </div>
          )}

          {!isDemonstrationMode && liveLoading ? (
            <div className="vo-empty-state">Loading diagnosis history from Firestore...</div>
          ) : displayedHistory.length === 0 ? (
            <div className="vo-empty-state">
              {isDemonstrationMode && diagnosisRecords.length > 0
                ? 'No diagnosis records match your current filters.'
                : 'No diagnosis history records yet.'}
            </div>
          ) : (
            <>
              <div className="vo-list">
                {displayedHistory.map((rec) => (
                  <div key={rec.id} className="vo-list-item">
                    <div style={{ flex: '1 1 320px' }}>
                      <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap', marginBottom: '4px' }}>
                        <span className="vo-badge vo-badge--slate">{rec.reference_no || rec.id}</span>
                        <span className="vo-badge vo-badge--blue">{rec.status}</span>
                        <span className="vo-list-sub">{rec.date}</span>
                      </div>
                      <div className="vo-list-title">{rec.vehicle_name}</div>
                      <div className="vo-list-sub">{rec.symptoms}</div>
                    </div>
                    <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                      <span className="vo-badge vo-badge--amber">{rec.severity}</span>
                      <button
                        type="button"
                        className="vo-btn vo-btn--primary vo-btn--sm"
                        onClick={() => setModalHistoryResult(rec)}
                      >
                        View Details
                      </button>
                    </div>
                  </div>
                ))}
              </div>
              {!isDemonstrationMode && liveNextCursor && (
                <div style={{ display: 'flex', justifyContent: 'center', marginTop: '8px' }}>
                  <button
                    type="button"
                    className="vo-btn vo-btn--secondary"
                    disabled={liveLoadingMore}
                    onClick={handleLoadMoreDiagnoses}
                  >
                    {liveLoadingMore ? 'Loading more...' : 'Load More Diagnosis Records'}
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* History Details Modal reusing DiagnosisResultView */}
      {modalHistoryResult && (
        <div className="vo-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="hist-modal-title">
          <div className="vo-modal" style={{ maxWidth: '820px' }}>
            <div className="vo-modal-head">
              <h2 id="hist-modal-title" className="vo-modal-title">
                Diagnosis Record — {modalHistoryResult.reference_no || modalHistoryResult.id}
              </h2>
              <button
                type="button"
                className="vo-modal-close"
                onClick={() => setModalHistoryResult(null)}
                aria-label="Close modal"
              >
                ✕
              </button>
            </div>
            <div className="vo-modal-body">
              <DiagnosisResultView
                result={modalHistoryResult}
                showFooterActions={true}
              />
            </div>
            <div className="vo-modal-foot">
              <button type="button" className="vo-btn vo-btn--primary" onClick={() => setModalHistoryResult(null)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
