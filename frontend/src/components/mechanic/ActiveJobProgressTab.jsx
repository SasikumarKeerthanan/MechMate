import React, { useEffect, useState } from 'react';
import {
  CANCELLABLE_JOB_STATUSES,
  computeRepairCostSummary,
  formatAsiaColomboDateTime,
  formatLkr,
  getMechanicStatusLabel,
  JOB_LIFECYCLE_STAGES,
  normalizeJobStatus,
  validateRepairMaterial,
  validateRepairNote,
} from '../../utils/mechanicValidation';

function findStageTimestamp(job, stage) {
  if (job?.[stage.timestampField]) return job[stage.timestampField];
  const history = Array.isArray(job?.status_history) ? job.status_history : [];
  const match = history.find((ev) => normalizeJobStatus(ev?.status) === stage.key);
  return match?.timestamp || null;
}

export default function ActiveJobProgressTab({
  job,
  isDemonstrationMode,
  isTerminal,
  onProgressStatus,
  onAddNote,
  onUpdateNote,
  onRemoveNote,
  onUpsertMaterial,
  onRemoveMaterial,
  onUpdateCostCharges,
  onOpenCompleteModal,
  onOpenCancelModal,
}) {
  // Repair Note form state
  const [noteInput, setNoteInput] = useState('');
  const [editingNoteId, setEditingNoteId] = useState(null);
  const [noteError, setNoteError] = useState('');

  // Material form state
  const [matName, setMatName] = useState('');
  const [matQty, setMatQty] = useState('1');
  const [matPrice, setMatPrice] = useState('');
  const [matDesc, setMatDesc] = useState('');
  const [editingMatId, setEditingMatId] = useState(null);
  const [matError, setMatError] = useState('');

  // Cost charges form state
  const [labourInput, setLabourInput] = useState('');
  const [otherInput, setOtherInput] = useState('');
  const [finalPriceInput, setFinalPriceInput] = useState('');
  const [costError, setCostError] = useState('');
  const [costSavedMsg, setCostSavedMsg] = useState('');

  useEffect(() => {
    setNoteInput('');
    setEditingNoteId(null);
    setNoteError('');
    setMatName('');
    setMatQty('1');
    setMatPrice('');
    setMatDesc('');
    setEditingMatId(null);
    setMatError('');
    setLabourInput(
      job?.labour_charge !== null && job?.labour_charge !== undefined ? String(job.labour_charge) : ''
    );
    setOtherInput(
      job?.other_charges !== null && job?.other_charges !== undefined ? String(job.other_charges) : ''
    );
    setFinalPriceInput(
      job?.final_price !== null && job?.final_price !== undefined ? String(job.final_price) : ''
    );
    setCostError('');
    setCostSavedMsg('');
  }, [job?.id]);

  if (!job) return null;

  const status = normalizeJobStatus(job.status);
  const canMutate = isDemonstrationMode && !isTerminal;
  const canCancel = canMutate && CANCELLABLE_JOB_STATUSES.includes(status);

  const stageOrder = ['accepted', 'en_route', 'arrived', 'in_progress', 'completed'];
  const currentStageIndex = stageOrder.indexOf(status);

  const notes = Array.isArray(job.repair_notes) ? job.repair_notes : [];
  const materials = Array.isArray(job.materials) ? job.materials : [];
  const costSummary = computeRepairCostSummary({
    materials,
    labourCharge: job.labour_charge,
    otherCharges: job.other_charges,
    finalPrice: job.final_price,
  });

  const handleSaveNote = (e) => {
    e.preventDefault();
    if (!canMutate) return;
    const check = validateRepairNote(noteInput);
    if (!check.valid) {
      setNoteError(check.error);
      return;
    }
    const res = editingNoteId
      ? onUpdateNote(job.id, editingNoteId, noteInput)
      : onAddNote(job.id, noteInput);
    if (res?.error) {
      setNoteError(res.error);
      return;
    }
    setNoteInput('');
    setEditingNoteId(null);
    setNoteError('');
  };

  const handleSaveMaterial = (e) => {
    e.preventDefault();
    if (!canMutate) return;
    const check = validateRepairMaterial({
      name: matName,
      quantity: matQty,
      unit_price: matPrice,
      description: matDesc,
    });
    if (!check.valid) {
      setMatError(check.error);
      return;
    }
    const res = onUpsertMaterial(
      job.id,
      { name: matName, quantity: matQty, unit_price: matPrice, description: matDesc },
      editingMatId
    );
    if (res?.error) {
      setMatError(res.error);
      return;
    }
    setMatName('');
    setMatQty('1');
    setMatPrice('');
    setMatDesc('');
    setEditingMatId(null);
    setMatError('');
  };

  const handleSaveCosts = (e) => {
    e.preventDefault();
    if (!canMutate) return;
    setCostError('');
    setCostSavedMsg('');
    const res = onUpdateCostCharges(job.id, {
      labourCharge: labourInput,
      otherCharges: otherInput,
      finalPrice: finalPriceInput,
    });
    if (res?.error) {
      setCostError(res.error);
      return;
    }
    setCostSavedMsg('Demonstration cost estimates updated locally.');
  };

  return (
    <div className="mc-tab-stack">
      {/* 1. Status Controls */}
      <section className="mc-card">
        <div className="mc-card-head">
          <h3 className="mc-card-title">Repair Status &amp; Actions</h3>
          <span
            className={`mc-badge ${
              status === 'completed' || status === 'in_progress' || status === 'arrived'
                ? 'mc-badge--green'
                : status === 'cancelled' || status === 'rejected'
                  ? 'mc-badge--red'
                  : 'mc-badge--blue'
            }`}
          >
            {getMechanicStatusLabel(job.status)}
          </span>
        </div>
        <div className="mc-card-body" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
            {status === 'accepted' && (
              <button
                type="button"
                className="mc-btn mc-btn--primary"
                disabled={!canMutate}
                onClick={() => onProgressStatus(job.id, 'en_route')}
              >
                Start Journey (Demo)
              </button>
            )}
            {status === 'en_route' && (
              <button
                type="button"
                className="mc-btn mc-btn--primary"
                disabled={!canMutate}
                onClick={() => onProgressStatus(job.id, 'arrived')}
              >
                Mark as Arrived (Demo)
              </button>
            )}
            {status === 'arrived' && (
              <button
                type="button"
                className="mc-btn mc-btn--primary"
                disabled={!canMutate}
                onClick={() => onProgressStatus(job.id, 'in_progress')}
              >
                Start Repair (Demo)
              </button>
            )}
            {status === 'in_progress' && (
              <button
                type="button"
                className="mc-btn mc-btn--primary"
                disabled={!canMutate}
                onClick={() => onOpenCompleteModal(job)}
              >
                Complete Job (Demo)
              </button>
            )}
            <button
              type="button"
              className="mc-btn mc-btn--danger"
              disabled={!canCancel}
              onClick={() => onOpenCancelModal(job)}
              title={
                !canCancel
                  ? 'Cancellation is only permitted before arrival (Accepted or Mechanic En Route).'
                  : 'Cancel this demonstration job'
              }
            >
              Cancel Job (Demo)
            </button>
          </div>

          {!isTerminal && (status === 'arrived' || status === 'in_progress') && (
            <p className="mc-list-sub" style={{ margin: 0 }}>
              Cancellation is disabled after arrival ({getMechanicStatusLabel(status)}). Complete
              the repair or contact platform support if an on-site job cannot proceed.
            </p>
          )}
        </div>
      </section>

      {/* 2. Repair Progress Timeline */}
      <section className="mc-card">
        <div className="mc-card-head">
          <h3 className="mc-card-title">Repair Progress Timeline</h3>
          <span className="mc-badge mc-badge--slate">Asia/Colombo</span>
        </div>
        <div className="mc-card-body">
          <ol className="mc-timeline" aria-label="Job status lifecycle">
            {JOB_LIFECYCLE_STAGES.map((stage, idx) => {
              const ts = findStageTimestamp(job, stage);
              const isCompleted =
                status === 'completed'
                  ? true
                  : status === 'cancelled'
                    ? Boolean(ts)
                    : currentStageIndex > idx;
              const isCurrent = status === stage.key;
              const stateClass = isCurrent
                ? 'mc-timeline-item--current'
                : isCompleted
                  ? 'mc-timeline-item--done'
                  : 'mc-timeline-item--pending';

              return (
                <li key={stage.key} className={`mc-timeline-item ${stateClass}`}>
                  <div className="mc-timeline-dot" aria-hidden="true" />
                  <div className="mc-timeline-content">
                    <div className="mc-timeline-head">
                      <strong>{stage.label}</strong>
                      <span className="mc-badge mc-badge--slate">
                        {isCurrent
                          ? 'Current Stage'
                          : isCompleted
                            ? 'Recorded'
                            : status === 'cancelled'
                              ? 'Not Reached'
                              : 'Pending'}
                      </span>
                    </div>
                    <div className="mc-list-sub">
                      {ts ? formatAsiaColomboDateTime(ts) : 'Timestamp unavailable'}
                    </div>
                  </div>
                </li>
              );
            })}

            {status === 'cancelled' && (
              <li className="mc-timeline-item mc-timeline-item--cancelled">
                <div className="mc-timeline-dot" aria-hidden="true" />
                <div className="mc-timeline-content">
                  <div className="mc-timeline-head">
                    <strong>Cancelled</strong>
                    <span className="mc-badge mc-badge--red">Terminal State</span>
                  </div>
                  <div className="mc-list-sub">
                    {formatAsiaColomboDateTime(job.cancelled_at)}
                    {job.cancellation_reason ? ` • Reason: ${job.cancellation_reason}` : ''}
                  </div>
                </div>
              </li>
            )}
          </ol>
        </div>
      </section>

      <div className="mc-dash-grid">
        {/* 3. Repair Notes */}
        <section className="mc-card">
          <div className="mc-card-head">
            <h3 className="mc-card-title">Repair Notes</h3>
            <span className="mc-badge mc-badge--slate">{notes.length} note(s)</span>
          </div>
          <div className="mc-card-body" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            {notes.length === 0 ? (
              <div className="mc-empty-state">No repair notes recorded yet.</div>
            ) : (
              <div className="mc-list">
                {notes.map((n) => (
                  <div key={n.id} className="mc-list-item" style={{ alignItems: 'flex-start' }}>
                    <div style={{ flex: '1 1 200px' }}>
                      <div style={{ fontSize: '0.88rem', color: '#0f172a', lineHeight: 1.45 }}>
                        {n.note}
                      </div>
                      <div className="mc-list-sub">
                        {formatAsiaColomboDateTime(n.updated_at || n.created_at)}
                      </div>
                    </div>
                    {canMutate && (
                      <div style={{ display: 'flex', gap: '6px' }}>
                        <button
                          type="button"
                          className="mc-btn mc-btn--secondary mc-btn--sm"
                          onClick={() => {
                            setEditingNoteId(n.id);
                            setNoteInput(n.note);
                            setNoteError('');
                          }}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className="mc-btn mc-btn--danger mc-btn--sm"
                          onClick={() => onRemoveNote(job.id, n.id)}
                        >
                          Remove
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {canMutate && (
              <form onSubmit={handleSaveNote} noValidate style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {noteError && (
                  <div className="mc-alert mc-alert--error" role="alert">
                    {noteError}
                  </div>
                )}
                <label className="mc-label" htmlFor="mc-repair-note-input">
                  {editingNoteId ? 'Edit Repair Note (5–1000 chars)' : 'Add Repair Note (5–1000 chars)'}
                </label>
                <textarea
                  id="mc-repair-note-input"
                  className="mc-textarea"
                  rows={3}
                  maxLength={1000}
                  value={noteInput}
                  onChange={(e) => {
                    setNoteInput(e.target.value);
                    setNoteError('');
                  }}
                  placeholder="Record diagnostic observations, safety checks, or repair progress..."
                />
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  <button type="submit" className="mc-btn mc-btn--primary mc-btn--sm">
                    {editingNoteId ? 'Save Note Changes' : 'Add Note (Demo)'}
                  </button>
                  {editingNoteId && (
                    <button
                      type="button"
                      className="mc-btn mc-btn--secondary mc-btn--sm"
                      onClick={() => {
                        setEditingNoteId(null);
                        setNoteInput('');
                        setNoteError('');
                      }}
                    >
                      Cancel Edit
                    </button>
                  )}
                </div>
              </form>
            )}
          </div>
        </section>

        {/* 4. Cost Preparation */}
        <section className="mc-card">
          <div className="mc-card-head">
            <h3 className="mc-card-title">Estimated &amp; Final Cost (LKR)</h3>
            <span className="mc-badge mc-badge--slate">No Payment / Invoice</span>
          </div>
          <div className="mc-card-body" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div className="mc-specs">
              <div>
                <span className="mc-spec-label">Parts &amp; Materials Subtotal</span>
                <span className="mc-spec-value">{formatLkr(costSummary.materialsSubtotal)}</span>
              </div>
              <div>
                <span className="mc-spec-label">Labour Charge</span>
                <span className="mc-spec-value">{formatLkr(costSummary.labourCharge)}</span>
              </div>
              <div>
                <span className="mc-spec-label">Other Charges</span>
                <span className="mc-spec-value">{formatLkr(costSummary.otherCharges)}</span>
              </div>
              <div>
                <span className="mc-spec-label">Total Estimated Cost</span>
                <span className="mc-spec-value">{formatLkr(costSummary.estimatedCost)}</span>
              </div>
              <div>
                <span className="mc-spec-label">Final Repair Cost</span>
                <span className="mc-spec-value">
                  {costSummary.finalCost !== null ? formatLkr(costSummary.finalCost) : 'Not finalised'}
                </span>
              </div>
              <div>
                <span className="mc-spec-label">Payment Status</span>
                <span className="mc-spec-value">Pending Phase 17</span>
              </div>
            </div>

            {canMutate && (
              <form onSubmit={handleSaveCosts} noValidate style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {costError && (
                  <div className="mc-alert mc-alert--error" role="alert">
                    {costError}
                  </div>
                )}
                {costSavedMsg && (
                  <div className="mc-alert mc-alert--warn" role="status">
                    {costSavedMsg}
                  </div>
                )}
                <div className="mc-filter-grid">
                  <div className="mc-field">
                    <label className="mc-label" htmlFor="mc-labour-charge">
                      Labour Charge (LKR)
                    </label>
                    <input
                      id="mc-labour-charge"
                      type="number"
                      min="0"
                      step="0.01"
                      className="mc-input"
                      value={labourInput}
                      onChange={(e) => {
                        setLabourInput(e.target.value);
                        setCostError('');
                        setCostSavedMsg('');
                      }}
                      placeholder="e.g. 2500"
                    />
                  </div>
                  <div className="mc-field">
                    <label className="mc-label" htmlFor="mc-other-charges">
                      Other Charges (LKR)
                    </label>
                    <input
                      id="mc-other-charges"
                      type="number"
                      min="0"
                      step="0.01"
                      className="mc-input"
                      value={otherInput}
                      onChange={(e) => {
                        setOtherInput(e.target.value);
                        setCostError('');
                        setCostSavedMsg('');
                      }}
                      placeholder="e.g. 0"
                    />
                  </div>
                  <div className="mc-field">
                    <label className="mc-label" htmlFor="mc-final-price-prep">
                      Prepared Final Cost (LKR)
                    </label>
                    <input
                      id="mc-final-price-prep"
                      type="number"
                      min="0"
                      step="0.01"
                      className="mc-input"
                      value={finalPriceInput}
                      onChange={(e) => {
                        setFinalPriceInput(e.target.value);
                        setCostError('');
                        setCostSavedMsg('');
                      }}
                      placeholder="Optional until completion"
                    />
                  </div>
                </div>
                <div>
                  <button type="submit" className="mc-btn mc-btn--secondary mc-btn--sm">
                    Save Cost Figures (Demo)
                  </button>
                </div>
              </form>
            )}
          </div>
        </section>
      </div>

      {/* 5. Parts & Materials Used */}
      <section className="mc-card">
        <div className="mc-card-head">
          <h3 className="mc-card-title">Parts &amp; Materials Used</h3>
          <span className="mc-badge mc-badge--blue">
            Subtotal: {formatLkr(costSummary.materialsSubtotal)}
          </span>
        </div>
        <div className="mc-card-body" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div className="mc-alert mc-alert--warn">
            Demonstration entries only: adding or editing materials here does not deduct from
            Spare Part Shop inventory or create a purchase order.
          </div>

          {materials.length === 0 ? (
            <div className="mc-empty-state">No parts or materials added to this job yet.</div>
          ) : (
            <div className="mc-table-wrap">
              <table className="mc-table">
                <thead>
                  <tr>
                    <th>Part / Material</th>
                    <th>Qty</th>
                    <th>Unit Price</th>
                    <th>Line Total</th>
                    {canMutate && <th>Actions</th>}
                  </tr>
                </thead>
                <tbody>
                  {materials.map((m) => (
                    <tr key={m.id}>
                      <td>
                        <div className="mc-list-title">{m.name}</div>
                        {m.description && <div className="mc-list-sub">{m.description}</div>}
                      </td>
                      <td>{m.quantity}</td>
                      <td>{formatLkr(m.unit_price)}</td>
                      <td>
                        <strong>{formatLkr(m.line_total)}</strong>
                      </td>
                      {canMutate && (
                        <td>
                          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                            <button
                              type="button"
                              className="mc-btn mc-btn--secondary mc-btn--sm"
                              onClick={() => {
                                setEditingMatId(m.id);
                                setMatName(m.name);
                                setMatQty(String(m.quantity));
                                setMatPrice(String(m.unit_price));
                                setMatDesc(m.description || '');
                                setMatError('');
                              }}
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              className="mc-btn mc-btn--danger mc-btn--sm"
                              onClick={() => onRemoveMaterial(job.id, m.id)}
                            >
                              Remove
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {canMutate && (
            <form onSubmit={handleSaveMaterial} noValidate style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {matError && (
                <div className="mc-alert mc-alert--error" role="alert">
                  {matError}
                </div>
              )}
              <div className="mc-filter-grid">
                <div className="mc-field">
                  <label className="mc-label" htmlFor="mc-mat-name">
                    Part / Material Name *
                  </label>
                  <input
                    id="mc-mat-name"
                    type="text"
                    className="mc-input"
                    maxLength={120}
                    value={matName}
                    onChange={(e) => {
                      setMatName(e.target.value);
                      setMatError('');
                    }}
                    placeholder="e.g. Radiator Hose Clamp"
                  />
                </div>
                <div className="mc-field">
                  <label className="mc-label" htmlFor="mc-mat-qty">
                    Quantity *
                  </label>
                  <input
                    id="mc-mat-qty"
                    type="number"
                    min="1"
                    step="1"
                    className="mc-input"
                    value={matQty}
                    onChange={(e) => {
                      setMatQty(e.target.value);
                      setMatError('');
                    }}
                  />
                </div>
                <div className="mc-field">
                  <label className="mc-label" htmlFor="mc-mat-price">
                    Unit Price (LKR) *
                  </label>
                  <input
                    id="mc-mat-price"
                    type="number"
                    min="0"
                    step="0.01"
                    className="mc-input"
                    value={matPrice}
                    onChange={(e) => {
                      setMatPrice(e.target.value);
                      setMatError('');
                    }}
                    placeholder="e.g. 850"
                  />
                </div>
                <div className="mc-field">
                  <label className="mc-label" htmlFor="mc-mat-desc">
                    Description (Optional)
                  </label>
                  <input
                    id="mc-mat-desc"
                    type="text"
                    className="mc-input"
                    maxLength={300}
                    value={matDesc}
                    onChange={(e) => {
                      setMatDesc(e.target.value);
                      setMatError('');
                    }}
                    placeholder="Optional spec or note"
                  />
                </div>
              </div>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <button type="submit" className="mc-btn mc-btn--primary mc-btn--sm">
                  {editingMatId ? 'Update Material' : 'Add Material (Demo)'}
                </button>
                {editingMatId && (
                  <button
                    type="button"
                    className="mc-btn mc-btn--secondary mc-btn--sm"
                    onClick={() => {
                      setEditingMatId(null);
                      setMatName('');
                      setMatQty('1');
                      setMatPrice('');
                      setMatDesc('');
                      setMatError('');
                    }}
                  >
                    Cancel Edit
                  </button>
                )}
              </div>
            </form>
          )}
        </div>
      </section>
    </div>
  );
}
