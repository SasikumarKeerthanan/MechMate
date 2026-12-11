import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useVehicleOwner } from '../../context/VehicleOwnerContext';
import VehicleSelector from './VehicleSelector';
import { SL_PHONE_REGEX } from '../../utils/vehicleOwnerValidation';

export default function ServiceBookingModal({
  isOpen,
  serviceCentre,
  initialService = null,
  onClose,
  onBooked,
}) {
  const { user } = useAuth();
  const { vehicles, defaultVehicle, addServiceBooking } = useVehicleOwner();

  const [vehicleMode, setVehicleMode] = useState(vehicles.length > 0 ? 'registered' : 'manual');
  const [selectedVehicleId, setSelectedVehicleId] = useState(defaultVehicle?.id || vehicles[0]?.id || '');
  const [manualVehicle, setManualVehicle] = useState({
    vehicle_type: 'Car',
    brand: 'Toyota',
    model: 'Corolla Axio',
    year: String(new Date().getFullYear()),
    fuel_type: 'Petrol',
    transmission_type: 'Automatic',
    mileage: '',
  });

  const [serviceId, setServiceId] = useState('');
  const [preferredDate, setPreferredDate] = useState('');
  const [preferredTime, setPreferredTime] = useState('09:30');
  const [contactPhone, setContactPhone] = useState('');
  const [workDescription, setWorkDescription] = useState('');
  const [notes, setNotes] = useState('');
  const [errors, setErrors] = useState({});
  const [showSummary, setShowSummary] = useState(false);

  const todayStr = new Date().toISOString().slice(0, 10);

  useEffect(() => {
    if (!isOpen || !serviceCentre) return;
    const firstSrv = initialService || serviceCentre.services?.[0];
    setServiceId(firstSrv?.id || '');
    setPreferredDate(todayStr);
    setPreferredTime('09:30');
    setContactPhone(user?.phone || '');
    setWorkDescription(firstSrv?.name || '');
    setNotes('');
    setErrors({});
    setShowSummary(false);
    setVehicleMode(vehicles.length > 0 ? 'registered' : 'manual');
    setSelectedVehicleId(defaultVehicle?.id || vehicles[0]?.id || '');
  }, [isOpen, serviceCentre, initialService, todayStr, user?.phone, vehicles, defaultVehicle?.id]);

  if (!isOpen || !serviceCentre) return null;

  const selectedService =
    (serviceCentre.services || []).find((s) => s.id === serviceId) || null;

  const selectedVehicleObj =
    vehicleMode === 'registered'
      ? vehicles.find((v) => v.id === selectedVehicleId)
      : manualVehicle;

  const vehicleLabel = selectedVehicleObj
    ? `${selectedVehicleObj.nickname ? `${selectedVehicleObj.nickname} (` : ''}${selectedVehicleObj.brand} ${selectedVehicleObj.model} ${selectedVehicleObj.year}${selectedVehicleObj.nickname ? ')' : ''}`
    : 'Selected Vehicle';

  const validate = () => {
    const next = {};
    if (!serviceId && (serviceCentre.services || []).length > 0) {
      next.serviceId = 'Please select a service.';
    }
    if (!preferredDate) {
      next.preferredDate = 'Please choose a preferred appointment date.';
    } else if (preferredDate < todayStr) {
      next.preferredDate = 'Past appointment dates cannot be selected.';
    }
    if (!preferredTime) {
      next.preferredTime = 'Please select a preferred time.';
    }
    const cleanPhone = contactPhone.replace(/[\s\-()]+/g, '');
    if (!cleanPhone) {
      next.contactPhone = 'Contact phone number is required.';
    } else if (!SL_PHONE_REGEX.test(cleanPhone)) {
      next.contactPhone = 'Enter a valid Sri Lankan phone number (e.g. 0771234567).';
    }
    if (!workDescription.trim() || workDescription.trim().length < 5) {
      next.workDescription = 'Please briefly describe the requested work.';
    }
    return next;
  };

  const handleReview = (e) => {
    e.preventDefault();
    const nextErrors = validate();
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;
    setShowSummary(true);
  };

  const handleConfirmDemoBooking = () => {
    const booking = addServiceBooking({
      provider_id: serviceCentre.id,
      provider_name: serviceCentre.business_name,
      service_id: selectedService?.id || null,
      service_name: selectedService?.name || workDescription.trim(),
      estimated_price: selectedService?.estimated_price ?? null,
      vehicle_id: vehicleMode === 'registered' ? selectedVehicleId : null,
      vehicle_name: vehicleLabel,
      scheduled_date: preferredDate,
      preferred_time: preferredTime,
      contact_phone: contactPhone.replace(/[\s\-()]+/g, ''),
      work_description: workDescription.trim(),
      notes: notes.trim(),
    });
    if (onBooked) onBooked(booking);
    onClose();
  };

  return (
    <div className="vo-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="booking-modal-title">
      <div className="vo-modal" style={{ maxWidth: '660px' }}>
        <div className="vo-modal-head">
          <div>
            <h2 id="booking-modal-title" className="vo-modal-title">
              Preferred Appointment Request (Demo)
            </h2>
            <span style={{ fontSize: '0.8rem', color: '#64748b' }}>
              {serviceCentre.business_name} &bull; {serviceCentre.city}
            </span>
          </div>
          <button type="button" className="vo-modal-close" onClick={onClose} aria-label="Close modal">
            ✕
          </button>
        </div>

        {!showSummary ? (
          <form onSubmit={handleReview} noValidate>
            <div className="vo-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div
                style={{
                  background: '#fffbeb',
                  border: '1px solid #fde68a',
                  color: '#92400e',
                  borderRadius: '10px',
                  padding: '10px 12px',
                  fontSize: '0.8rem',
                  lineHeight: 1.45,
                }}
              >
                <strong>Demonstration Only:</strong> Selecting a date and time creates a local
                preferred-appointment preview. Real service centre confirmation will be enabled in Phase 17.
              </div>

              {(serviceCentre.services || []).length > 0 && (
                <div className="vo-form-field">
                  <label htmlFor="bk-service">Select Service *</label>
                  <select
                    id="bk-service"
                    value={serviceId}
                    onChange={(e) => setServiceId(e.target.value)}
                  >
                    {serviceCentre.services.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} — LKR {Number(s.estimated_price).toLocaleString()} ({s.estimated_duration})
                      </option>
                    ))}
                  </select>
                  {errors.serviceId && <span className="vo-field-err">{errors.serviceId}</span>}
                </div>
              )}

              <div>
                <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#334155', textTransform: 'uppercase', marginBottom: '8px' }}>
                  Vehicle for Service
                </div>
                <VehicleSelector
                  vehicles={vehicles}
                  mode={vehicleMode}
                  onModeChange={setVehicleMode}
                  selectedVehicleId={selectedVehicleId}
                  onSelectVehicleId={setSelectedVehicleId}
                  manualVehicle={manualVehicle}
                  onManualChange={setManualVehicle}
                />
              </div>

              <div className="vo-form-grid">
                <div className="vo-form-field">
                  <label htmlFor="bk-date">Preferred Date *</label>
                  <input
                    id="bk-date"
                    type="date"
                    min={todayStr}
                    value={preferredDate}
                    onChange={(e) => setPreferredDate(e.target.value)}
                  />
                  {errors.preferredDate && <span className="vo-field-err">{errors.preferredDate}</span>}
                </div>

                <div className="vo-form-field">
                  <label htmlFor="bk-time">Preferred Time *</label>
                  <input
                    id="bk-time"
                    type="time"
                    value={preferredTime}
                    onChange={(e) => setPreferredTime(e.target.value)}
                  />
                  {errors.preferredTime && <span className="vo-field-err">{errors.preferredTime}</span>}
                </div>

                <div className="vo-form-field vo-form-field--full">
                  <label htmlFor="bk-phone">Contact Phone Number *</label>
                  <input
                    id="bk-phone"
                    type="tel"
                    value={contactPhone}
                    onChange={(e) => setContactPhone(e.target.value)}
                    placeholder="0771234567"
                  />
                  {errors.contactPhone && <span className="vo-field-err">{errors.contactPhone}</span>}
                </div>

                <div className="vo-form-field vo-form-field--full">
                  <label htmlFor="bk-desc">Requested Work Description *</label>
                  <textarea
                    id="bk-desc"
                    rows={2}
                    value={workDescription}
                    onChange={(e) => setWorkDescription(e.target.value)}
                    placeholder="Describe the maintenance or repair needed"
                  />
                  {errors.workDescription && <span className="vo-field-err">{errors.workDescription}</span>}
                </div>

                <div className="vo-form-field vo-form-field--full">
                  <label htmlFor="bk-notes">Additional Notes (Optional)</label>
                  <input
                    id="bk-notes"
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Any special requests"
                  />
                </div>
              </div>
            </div>

            <div className="vo-modal-foot">
              <button type="button" className="vo-btn vo-btn--secondary" onClick={onClose}>
                Cancel
              </button>
              <button type="submit" className="vo-btn vo-btn--primary">
                Review Booking Summary
              </button>
            </div>
          </form>
        ) : (
          <>
            <div className="vo-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <h3 style={{ margin: 0, fontSize: '1rem', color: '#0f172a' }}>
                Confirm Demonstration Booking Summary
              </h3>
              <div className="vo-vehicle-specs" style={{ gridTemplateColumns: 'repeat(2, 1fr)' }}>
                <div>
                  <span className="vo-spec-label">Service Centre</span>
                  <span className="vo-spec-value">{serviceCentre.business_name}</span>
                </div>
                <div>
                  <span className="vo-spec-label">Service</span>
                  <span className="vo-spec-value">{selectedService?.name || workDescription}</span>
                </div>
                <div>
                  <span className="vo-spec-label">Vehicle</span>
                  <span className="vo-spec-value">{vehicleLabel}</span>
                </div>
                <div>
                  <span className="vo-spec-label">Preferred Date &amp; Time</span>
                  <span className="vo-spec-value">{preferredDate} at {preferredTime}</span>
                </div>
                <div>
                  <span className="vo-spec-label">Estimated Price</span>
                  <span className="vo-spec-value">
                    {selectedService?.estimated_price
                      ? `LKR ${Number(selectedService.estimated_price).toLocaleString()}`
                      : 'Not specified'}
                  </span>
                </div>
                <div>
                  <span className="vo-spec-label">Contact Phone</span>
                  <span className="vo-spec-value">{contactPhone}</span>
                </div>
              </div>
            </div>
            <div className="vo-modal-foot">
              <button type="button" className="vo-btn vo-btn--secondary" onClick={() => setShowSummary(false)}>
                Edit Details
              </button>
              <button type="button" className="vo-btn vo-btn--primary" onClick={handleConfirmDemoBooking}>
                Save Demonstration Booking
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
