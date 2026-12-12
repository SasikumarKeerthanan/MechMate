import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useVehicleOwner } from '../../context/VehicleOwnerContext';
import { vehicleOwnerApi } from '../../api/services';
import {
  DEMO_FAQS,
  DEMO_MECHANICS,
  DEMO_SERVICE_CENTRES,
  DEMO_SHOPS,
  DEMO_SPARE_PARTS,
  INQUIRY_STATUSES,
  SUPPORT_TICKET_CATEGORIES,
  SUPPORT_TICKET_PRIORITIES,
  SUPPORT_TICKET_STATUSES,
} from '../../services/vehicleOwnerDemoData';
import NewInquiryModal from '../../components/vehicle-owner/NewInquiryModal';
import NewSupportTicketModal from '../../components/vehicle-owner/NewSupportTicketModal';
import './VehicleOwnerPages.css';

const VALID_TABS = ['inquiries', 'tickets'];

function getInquiryBadgeClass(status) {
  switch (status) {
    case 'Replied':
    case 'Resolved':
      return 'vo-badge vo-badge--green';
    case 'Open':
    case 'Pending':
      return 'vo-badge vo-badge--blue';
    case 'Closed':
      return 'vo-badge vo-badge--slate';
    default:
      return 'vo-badge vo-badge--slate';
  }
}

function getTicketBadgeClass(status) {
  switch (status) {
    case 'Resolved':
      return 'vo-badge vo-badge--green';
    case 'In Progress':
    case 'Awaiting Response':
      return 'vo-badge vo-badge--amber';
    case 'Open':
      return 'vo-badge vo-badge--blue';
    case 'Closed':
      return 'vo-badge vo-badge--slate';
    default:
      return 'vo-badge vo-badge--slate';
  }
}

function formatProviderType(type) {
  if (type === 'shop') return 'Spare Part Shop';
  if (type === 'garage') return 'Service Centre';
  if (type === 'mechanic') return 'Mechanic';
  return 'Provider';
}

export default function MessagesSupportPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get('tab');
  const [activeTab, setActiveTab] = useState(
    VALID_TABS.includes(tabParam) ? tabParam : 'inquiries'
  );

  const {
    isDemonstrationMode,
    vehicles,
    serviceBookings,
    emergencyRequests,
    inquiries,
    supportTickets,
    createInquiry,
    replyToInquiry,
    closeInquiry,
    markInquiryRead,
    createSupportTicket,
    replyToSupportTicket,
    closeSupportTicket,
    markTicketRead,
  } = useVehicleOwner();

  const [toast, setToast] = useState('');
  const [contextWarning, setContextWarning] = useState('');
  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 4000);
  };

  // --- Selection & Modals ---
  const [selectedInquiryId, setSelectedInquiryId] = useState(inquiries[0]?.id || null);
  const [selectedTicketId, setSelectedTicketId] = useState(supportTickets[0]?.id || null);
  const [newInquiryModal, setNewInquiryModal] = useState({ isOpen: false, context: null });
  const [newTicketOpen, setNewTicketOpen] = useState(false);

  // --- Live API State (!isDemonstrationMode) ---
  const [liveInquiries, setLiveInquiries] = useState([]);
  const [liveInquiriesLoading, setLiveInquiriesLoading] = useState(false);
  const [liveInquiriesError, setLiveInquiriesError] = useState('');
  const [liveInquiriesRetry, setLiveInquiriesRetry] = useState(0);
  const [liveActiveInquiryDetail, setLiveActiveInquiryDetail] = useState(null);

  const [liveTickets, setLiveTickets] = useState([]);
  const [liveTicketsLoading, setLiveTicketsLoading] = useState(false);
  const [liveTicketsError, setLiveTicketsError] = useState('');
  const [liveTicketsRetry, setLiveTicketsRetry] = useState(0);
  const [liveActiveTicketDetail, setLiveActiveTicketDetail] = useState(null);

  const effectiveInquiries = isDemonstrationMode ? inquiries : liveInquiries;
  const effectiveTickets = isDemonstrationMode ? supportTickets : liveTickets;

  // --- Reply states ---
  const [inqReplyText, setInqReplyText] = useState('');
  const [inqReplyError, setInqReplyError] = useState('');
  const [tktReplyText, setTktReplyText] = useState('');
  const [tktReplyError, setTktReplyError] = useState('');

  // --- Inquiry Filters ---
  const [inqSearch, setInqSearch] = useState('');
  const [inqCategory, setInqCategory] = useState('all');
  const [inqStatus, setInqStatus] = useState('all');
  const [inqUnreadOnly, setInqUnreadOnly] = useState(false);
  const [inqSort, setInqSort] = useState('newest');

  // --- Ticket Filters ---
  const [tktSearch, setTktSearch] = useState('');
  const [tktCategory, setTktCategory] = useState('all');
  const [tktPriority, setTktPriority] = useState('all');
  const [tktStatus, setTktStatus] = useState('all');
  const [tktSort, setTktSort] = useState('newest');

  // --- FAQ Accordion ---
  const [openFaqId, setOpenFaqId] = useState(DEMO_FAQS[0]?.id || null);

  // --- Cross-Page Query Parameter Handling ---
  useEffect(() => {
    const t = searchParams.get('tab');
    if (t && VALID_TABS.includes(t)) {
      setActiveTab(t);
    }

    const qInqId = searchParams.get('inquiryId');
    const qTktId = searchParams.get('ticketId');
    const partId = searchParams.get('partId');
    const providerId = searchParams.get('providerId');
    const bookingId = searchParams.get('bookingId');
    const requestId = searchParams.get('requestId');
    const vehicleId = searchParams.get('vehicleId');

    if (!isDemonstrationMode) {
      let cancelled = false;
      if (qInqId) {
        setActiveTab('inquiries');
        setSelectedInquiryId(qInqId);
      } else if (qTktId) {
        setActiveTab('tickets');
        setSelectedTicketId(qTktId);
      } else if (partId) {
        vehicleOwnerApi
          .getSparePart(partId)
          .then((res) => {
            if (cancelled) return;
            const part = res.data?.part || res.data?.data?.part;
            if (!part) throw new Error('missing');
            setActiveTab('inquiries');
            setNewInquiryModal({
              isOpen: true,
              context: {
                providerType: 'shop',
                providerId: part.shop_id,
                related_type: 'spare_part',
                related_id: part.id,
                related_label: `${part.name}${part.part_number ? ` (${part.part_number})` : ''}`,
                vehicle_id: vehicleId || '',
                subject: `Inquiry about ${part.name}`,
                message: `Hello, could you confirm availability and compatibility for ${part.name}?`,
              },
            });
          })
          .catch(() => {
            if (!cancelled) setContextWarning('The selected spare part could not be resolved.');
          });
      } else if (bookingId) {
        vehicleOwnerApi
          .getServiceBooking(bookingId)
          .then((res) => {
            if (cancelled) return;
            const booking = res.data?.booking || res.data?.data?.booking;
            if (!booking || !booking.provider_id) throw new Error('missing');
            setActiveTab('inquiries');
            setNewInquiryModal({
              isOpen: true,
              context: {
                providerType: 'garage',
                providerId: booking.provider_id,
                related_type: 'booking',
                related_id: booking.id,
                related_label: `Booking ${booking.reference_no || booking.id}`,
                vehicle_id: booking.vehicle_id || vehicleId || '',
                subject: `Inquiry regarding booking ${booking.reference_no || booking.id}`,
                message: `Hello, I have a question regarding my booking (${booking.reference_no || booking.id}).`,
              },
            });
          })
          .catch(() => {
            if (!cancelled) setContextWarning('The selected service booking could not be resolved.');
          });
      } else if (requestId) {
        vehicleOwnerApi
          .getMechanicRequest(requestId)
          .then((res) => {
            if (cancelled) return;
            const req = res.data?.mechanic_request || res.data?.data?.mechanic_request;
            if (!req || !req.mechanic_id) throw new Error('missing');
            setActiveTab('inquiries');
            setNewInquiryModal({
              isOpen: true,
              context: {
                providerType: 'mechanic',
                providerId: req.mechanic_id,
                related_type: 'emergency_request',
                related_id: req.id,
                related_label: `Request ${req.reference_no || req.id}`,
                vehicle_id: req.vehicle_id || vehicleId || '',
                subject: `Inquiry regarding assistance request ${req.reference_no || req.id}`,
                message: `Hello, I am following up on my assistance request (${req.reference_no || req.id}).`,
              },
            });
          })
          .catch(() => {
            if (!cancelled) setContextWarning('The selected mechanic request or assigned mechanic could not be resolved.');
          });
      } else if (providerId) {
        vehicleOwnerApi
          .getProvider(providerId)
          .then((res) => {
            if (cancelled) return;
            const prov = res.data?.provider || res.data?.data?.provider;
            if (!prov) throw new Error('missing');
            setActiveTab('inquiries');
            setNewInquiryModal({
              isOpen: true,
              context: {
                providerType: prov.provider_type || 'garage',
                providerId: prov.id,
                vehicle_id: vehicleId || '',
                subject: `General inquiry for ${prov.business_name || prov.name}`,
                message: '',
              },
            });
          })
          .catch(() => {
            if (!cancelled) setContextWarning('The selected provider is unavailable or could not be found.');
          });
      }
      return () => {
        cancelled = true;
      };
    }

    if (qInqId) {
      const found = inquiries.find((i) => i.id === qInqId);
      if (found) {
        setActiveTab('inquiries');
        setSelectedInquiryId(found.id);
        markInquiryRead(found.id);
      } else {
        setContextWarning('The requested inquiry could not be found in this demonstration session.');
      }
      return;
    }

    if (qTktId) {
      const found = supportTickets.find((tk) => tk.id === qTktId);
      if (found) {
        setActiveTab('tickets');
        setSelectedTicketId(found.id);
        markTicketRead(found.id);
      } else {
        setContextWarning('The requested support ticket could not be found in this demonstration session.');
      }
      return;
    }

    if (partId) {
      const part = DEMO_SPARE_PARTS.find((p) => p.id === partId);
      if (part) {
        setActiveTab('inquiries');
        setNewInquiryModal({
          isOpen: true,
          context: {
            providerType: 'shop',
            providerId: part.shop_id,
            related_type: 'spare_part',
            related_id: part.id,
            related_label: `${part.name} (${part.part_number})`,
            vehicle_id: vehicleId || '',
            subject: `Inquiry about ${part.name}`,
            message: `Hello, could you confirm availability and compatibility for ${part.name} (${part.part_number})?`,
          },
        });
      } else {
        setContextWarning('The selected spare part could not be matched. You can still compose a new inquiry below.');
      }
    } else if (bookingId) {
      const booking = serviceBookings.find((b) => b.id === bookingId);
      if (booking) {
        setActiveTab('inquiries');
        setNewInquiryModal({
          isOpen: true,
          context: {
            providerType: 'garage',
            providerId: booking.provider_id,
            related_type: 'booking',
            related_id: booking.id,
            related_label: `Booking ${booking.reference_no || booking.id} — ${booking.service_name}`,
            vehicle_id: booking.vehicle_id || vehicleId || '',
            subject: `Inquiry regarding booking ${booking.reference_no || booking.id}`,
            message: `Hello, I have a question regarding my booking (${booking.reference_no || booking.id}) for ${booking.service_name}.`,
          },
        });
      } else {
        setContextWarning('The selected booking was not found in this demonstration session.');
      }
    } else if (requestId) {
      const req = emergencyRequests.find((r) => r.id === requestId);
      if (req) {
        setActiveTab('inquiries');
        setNewInquiryModal({
          isOpen: true,
          context: {
            providerType: 'mechanic',
            providerId: req.mechanic_id || DEMO_MECHANICS[0]?.id,
            related_type: 'emergency_request',
            related_id: req.id,
            related_label: `Request ${req.reference_no || req.id} — ${req.breakdown_category}`,
            vehicle_id: req.vehicle_id || vehicleId || '',
            subject: `Inquiry regarding assistance request ${req.reference_no || req.id}`,
            message: `Hello, I am following up on my assistance request (${req.reference_no || req.id}) for ${req.breakdown_category}.`,
          },
        });
      } else {
        setContextWarning('The selected mechanic request was not found in this demonstration session.');
      }
    } else if (providerId) {
      const shop = DEMO_SHOPS.find((s) => s.id === providerId);
      const garage = DEMO_SERVICE_CENTRES.find((g) => g.id === providerId);
      const mech = DEMO_MECHANICS.find((m) => m.id === providerId);
      const matched = shop || garage || mech;
      if (matched) {
        const pType = shop ? 'shop' : garage ? 'garage' : 'mechanic';
        setActiveTab('inquiries');
        setNewInquiryModal({
          isOpen: true,
          context: {
            providerType: pType,
            providerId: matched.id,
            vehicle_id: vehicleId || '',
            subject: `General inquiry for ${matched.business_name || matched.name}`,
            message: '',
          },
        });
      } else {
        setContextWarning('The selected provider could not be found in demonstration records.');
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, isDemonstrationMode]);

  const switchTab = (tab) => {
    setActiveTab(tab);
    setSearchParams({ tab }, { replace: true });
  };

  // --- Filtered Inquiries ---
  const filteredInquiries = useMemo(() => {
    if (!isDemonstrationMode) return liveInquiries;
    const term = inqSearch.trim().toLowerCase();
    const list = inquiries.filter((i) => {
      if (inqCategory !== 'all' && i.provider_type !== inqCategory) return false;
      if (inqStatus !== 'all' && i.status !== inqStatus) return false;
      if (inqUnreadOnly && !i.unread_reply) return false;
      if (!term) return true;
      return (
        (i.reference_no || '').toLowerCase().includes(term) ||
        (i.provider_name || '').toLowerCase().includes(term) ||
        (i.subject || '').toLowerCase().includes(term) ||
        (i.related_label || '').toLowerCase().includes(term)
      );
    });
    return [...list].sort((a, b) =>
      inqSort === 'oldest'
        ? (a.updated_at || '').localeCompare(b.updated_at || '')
        : (b.updated_at || '').localeCompare(a.updated_at || '')
    );
  }, [isDemonstrationMode, liveInquiries, inquiries, inqSearch, inqCategory, inqStatus, inqUnreadOnly, inqSort]);

  const activeInquiry = isDemonstrationMode
    ? (inquiries.find((i) => i.id === selectedInquiryId) || filteredInquiries[0] || null)
    : (liveActiveInquiryDetail && liveActiveInquiryDetail.id === (selectedInquiryId || filteredInquiries[0]?.id)
        ? liveActiveInquiryDetail
        : (filteredInquiries.find((i) => i.id === selectedInquiryId) || filteredInquiries[0] || null));

  // --- Filtered Support Tickets ---
  const filteredTickets = useMemo(() => {
    if (!isDemonstrationMode) return liveTickets;
    const term = tktSearch.trim().toLowerCase();
    const list = supportTickets.filter((t) => {
      if (tktCategory !== 'all' && t.category !== tktCategory) return false;
      if (tktPriority !== 'all' && t.priority !== tktPriority) return false;
      if (tktStatus !== 'all' && t.status !== tktStatus) return false;
      if (!term) return true;
      return (
        (t.reference_no || '').toLowerCase().includes(term) ||
        (t.subject || '').toLowerCase().includes(term) ||
        (t.description || '').toLowerCase().includes(term)
      );
    });
    return [...list].sort((a, b) =>
      tktSort === 'oldest'
        ? (a.updated_at || '').localeCompare(b.updated_at || '')
        : (b.updated_at || '').localeCompare(a.updated_at || '')
    );
  }, [isDemonstrationMode, liveTickets, supportTickets, tktSearch, tktCategory, tktPriority, tktStatus, tktSort]);

  const activeTicket = isDemonstrationMode
    ? (supportTickets.find((t) => t.id === selectedTicketId) || filteredTickets[0] || null)
    : (liveActiveTicketDetail && liveActiveTicketDetail.id === (selectedTicketId || filteredTickets[0]?.id)
        ? liveActiveTicketDetail
        : (filteredTickets.find((t) => t.id === selectedTicketId) || filteredTickets[0] || null));

  useEffect(() => {
    if (isDemonstrationMode) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setLiveInquiriesLoading(true);
      setLiveInquiriesError('');
      const params = {};
      if (inqCategory !== 'all') params.provider_type = inqCategory;
      if (inqStatus !== 'all') params.status = inqStatus;
      if (inqSearch.trim()) params.q = inqSearch.trim();

      vehicleOwnerApi
        .getInquiries(params, { signal: controller.signal })
        .then((res) => {
          if (controller.signal.aborted) return;
          const payload = res.data?.data || res.data || {};
          const items = Array.isArray(payload.items) ? payload.items : [];
          setLiveInquiries(items.map((i) => ({ ...i, reference_no: i.raw_id || i.id })));
        })
        .catch((err) => {
          if (controller.signal.aborted || err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED') return;
          setLiveInquiries([]);
          setLiveInquiriesError(err?.response?.data?.message || 'Unable to load provider inquiries.');
        })
        .finally(() => {
          if (!controller.signal.aborted) setLiveInquiriesLoading(false);
        });
    }, 250);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [isDemonstrationMode, inqCategory, inqStatus, inqSearch, liveInquiriesRetry]);

  useEffect(() => {
    if (isDemonstrationMode) return;
    const targetId = selectedInquiryId || liveInquiries[0]?.id;
    if (!targetId) {
      setLiveActiveInquiryDetail(null);
      return;
    }
    const controller = new AbortController();
    vehicleOwnerApi
      .getInquiry(targetId, { signal: controller.signal })
      .then((res) => {
        if (controller.signal.aborted) return;
        const inq = res.data?.inquiry || res.data?.data?.inquiry;
        if (inq) setLiveActiveInquiryDetail({ ...inq, reference_no: inq.raw_id || inq.id });
      })
      .catch(() => {});
    return () => controller.abort();
  }, [isDemonstrationMode, selectedInquiryId, liveInquiries]);

  useEffect(() => {
    if (isDemonstrationMode) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setLiveTicketsLoading(true);
      setLiveTicketsError('');
      const params = {};
      if (tktCategory !== 'all') params.category = tktCategory;
      if (tktPriority !== 'all') params.priority = tktPriority;
      if (tktStatus !== 'all') params.status = tktStatus;
      if (tktSearch.trim()) params.q = tktSearch.trim();

      vehicleOwnerApi
        .getSupportTickets(params, { signal: controller.signal })
        .then((res) => {
          if (controller.signal.aborted) return;
          const payload = res.data?.data || res.data || {};
          const items = Array.isArray(payload.items) ? payload.items : [];
          setLiveTickets(items.map((t) => ({ ...t, reference_no: t.ticket_reference || t.id })));
        })
        .catch((err) => {
          if (controller.signal.aborted || err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED') return;
          setLiveTickets([]);
          setLiveTicketsError(err?.response?.data?.message || 'Unable to load support tickets.');
        })
        .finally(() => {
          if (!controller.signal.aborted) setLiveTicketsLoading(false);
        });
    }, 250);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [isDemonstrationMode, tktCategory, tktPriority, tktStatus, tktSearch, liveTicketsRetry]);

  useEffect(() => {
    if (isDemonstrationMode) return;
    const targetId = selectedTicketId || liveTickets[0]?.id;
    if (!targetId) {
      setLiveActiveTicketDetail(null);
      return;
    }
    const controller = new AbortController();
    vehicleOwnerApi
      .getSupportTicket(targetId, { signal: controller.signal })
      .then((res) => {
        if (controller.signal.aborted) return;
        const tk = res.data?.ticket || res.data?.data?.ticket;
        if (tk) setLiveActiveTicketDetail({ ...tk, reference_no: tk.ticket_reference || tk.id });
      })
      .catch(() => {});
    return () => controller.abort();
  }, [isDemonstrationMode, selectedTicketId, liveTickets]);

  // --- Summary Counts ---
  const unreadInquiriesCount = effectiveInquiries.filter((i) => i.unread_reply).length;
  const openTicketsCount = effectiveTickets.filter((t) => t.status === 'Open').length;
  const inProgressTicketsCount = effectiveTickets.filter((t) => t.status === 'In Progress').length;
  const awaitingTicketsCount = effectiveTickets.filter((t) => t.status === 'Awaiting Response').length;
  const resolvedTicketsCount = effectiveTickets.filter(
    (t) => t.status === 'Resolved' || t.status === 'Closed'
  ).length;

  // --- Handlers ---
  const handleCreateInquiry = async (payload) => {
    if (!isDemonstrationMode) {
      try {
        const res = await vehicleOwnerApi.createInquiry({
          provider_type: payload.provider_type,
          provider_id: payload.provider_id,
          subject: payload.subject,
          message: payload.message,
          part_id: payload.related_type === 'spare_part' ? payload.related_id : undefined,
          booking_id: payload.related_type === 'booking' ? payload.related_id : undefined,
          request_id: payload.related_type === 'emergency_request' ? payload.related_id : undefined,
          vehicle_id: payload.vehicle_id || undefined,
        });
        const created = res.data?.inquiry;
        setNewInquiryModal({ isOpen: false, context: null });
        if (created) setSelectedInquiryId(created.id);
        setLiveInquiriesRetry((t) => t + 1);
        showToast('Provider inquiry sent.');
        return { success: true };
      } catch (err) {
        return { error: err?.response?.data?.message || 'Unable to create inquiry.' };
      }
    }
    const { inquiry } = createInquiry(payload);
    setNewInquiryModal({ isOpen: false, context: null });
    if (inquiry) {
      setSelectedInquiryId(inquiry.id);
      showToast(`Inquiry ${inquiry.reference_no} created in demonstration mode.`);
    }
    return { success: true };
  };

  const handleSendInquiryReply = async (e) => {
    e.preventDefault();
    if (!activeInquiry) return;
    const text = inqReplyText.trim();
    if (text.length < 2) {
      setInqReplyError('Please enter a reply message.');
      return;
    }
    if (text.length > 1000) {
      setInqReplyError('Reply cannot exceed 1000 characters.');
      return;
    }
    if (!isDemonstrationMode) {
      try {
        const res = await vehicleOwnerApi.replyToInquiry(activeInquiry.id, { message: text });
        const updated = res.data?.inquiry;
        if (updated) setLiveActiveInquiryDetail({ ...updated, reference_no: updated.raw_id || updated.id });
        setInqReplyError('');
        setInqReplyText('');
        setLiveInquiriesRetry((t) => t + 1);
        showToast('Reply sent.');
      } catch (err) {
        setInqReplyError(err?.response?.data?.message || 'Unable to send reply.');
      }
      return;
    }
    const result = replyToInquiry(activeInquiry.id, text);
    if (result?.error) {
      setInqReplyError(result.error);
      return;
    }
    setInqReplyError('');
    setInqReplyText('');
    showToast('Reply added to demonstration inquiry.');
  };

  const handleCreateTicket = async (payload) => {
    if (!isDemonstrationMode) {
      try {
        const res = await vehicleOwnerApi.createSupportTicket({
          subject: payload.subject,
          category: payload.category,
          priority: payload.priority,
          description: payload.description,
        });
        const created = res.data?.ticket;
        setNewTicketOpen(false);
        if (created) setSelectedTicketId(created.id);
        setLiveTicketsRetry((t) => t + 1);
        showToast(`Support ticket ${created?.ticket_reference || ''} created.`);
        return { success: true };
      } catch (err) {
        return { error: err?.response?.data?.message || 'Unable to create support ticket.' };
      }
    }
    const { ticket } = createSupportTicket(payload);
    setNewTicketOpen(false);
    if (ticket) {
      setSelectedTicketId(ticket.id);
      showToast(`Support ticket ${ticket.reference_no} created in demonstration mode.`);
    }
    return { success: true };
  };

  const handleSendTicketReply = async (e) => {
    e.preventDefault();
    if (!activeTicket) return;
    const text = tktReplyText.trim();
    if (text.length < 2) {
      setTktReplyError('Please enter a reply message.');
      return;
    }
    if (text.length > 1000) {
      setTktReplyError('Reply cannot exceed 1000 characters.');
      return;
    }
    if (!isDemonstrationMode) {
      try {
        const res = await vehicleOwnerApi.replyToSupportTicket(activeTicket.id, { message: text });
        const updated = res.data?.ticket;
        if (updated) setLiveActiveTicketDetail({ ...updated, reference_no: updated.ticket_reference || updated.id });
        setTktReplyError('');
        setTktReplyText('');
        setLiveTicketsRetry((t) => t + 1);
        showToast('Reply sent.');
      } catch (err) {
        setTktReplyError(err?.response?.data?.message || 'Unable to send reply.');
      }
      return;
    }
    const result = replyToSupportTicket(activeTicket.id, text);
    if (result?.error) {
      setTktReplyError(result.error);
      return;
    }
    setTktReplyError('');
    setTktReplyText('');
    showToast('Reply added to demonstration support ticket.');
  };

  const handleCloseInquiry = async (id) => {
    if (!isDemonstrationMode) {
      try {
        const res = await vehicleOwnerApi.closeInquiry(id);
        const updated = res.data?.inquiry;
        if (updated) setLiveActiveInquiryDetail({ ...updated, reference_no: updated.raw_id || updated.id });
        setLiveInquiriesRetry((t) => t + 1);
        showToast('Inquiry closed.');
      } catch (err) {
        showToast(err?.response?.data?.message || 'Unable to close inquiry.');
      }
      return;
    }
    closeInquiry(id);
    showToast(`Inquiry ${activeInquiry?.reference_no || id} closed in demonstration mode.`);
  };

  const handleCloseTicket = async (id) => {
    if (!isDemonstrationMode) {
      try {
        const res = await vehicleOwnerApi.closeSupportTicket(id);
        const updated = res.data?.ticket;
        if (updated) setLiveActiveTicketDetail({ ...updated, reference_no: updated.ticket_reference || updated.id });
        setLiveTicketsRetry((t) => t + 1);
        showToast('Support ticket closed.');
      } catch (err) {
        showToast(err?.response?.data?.message || 'Unable to close support ticket.');
      }
      return;
    }
    closeSupportTicket(id);
    showToast(`Ticket ${activeTicket?.reference_no || id} closed in demonstration mode.`);
  };

  return (
    <div className="vo-page">
      {isDemonstrationMode && (
        <div className="vo-demo-banner" role="note">
          <span>
            <strong>Messages &amp; Support Preview (Phase 05.5):</strong> Provider inquiries and
            support tickets shown here use isolated frontend demonstration state. Real cross-role
            messaging will be integrated in Phases 06 and 18.
          </span>
          <span className="vo-badge vo-badge--blue">Demonstration Inbox</span>
        </div>
      )}

      {contextWarning && (
        <div
          style={{
            background: '#fffbeb',
            border: '1px solid #fde68a',
            color: '#92400e',
            borderRadius: '10px',
            padding: '10px 14px',
            fontSize: '0.85rem',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '10px',
          }}
          role="alert"
        >
          <span>{contextWarning}</span>
          <button
            type="button"
            className="vo-btn vo-btn--secondary vo-btn--sm"
            onClick={() => setContextWarning('')}
          >
            Dismiss
          </button>
        </div>
      )}

      {toast && (
        <div
          style={{
            background: '#0f172a',
            color: '#ffffff',
            padding: '10px 16px',
            borderRadius: '10px',
            fontSize: '0.86rem',
            fontWeight: 600,
          }}
          role="status"
        >
          {toast}
        </div>
      )}

      <div className="vo-page-header">
        <div>
          <h2 className="vo-page-heading">Messages &amp; Support</h2>
          <p className="vo-page-desc">
            Manage provider inquiries, platform support tickets, and frequently asked questions.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="vo-btn vo-btn--primary"
            onClick={() => setNewInquiryModal({ isOpen: true, context: null })}
          >
            + New Inquiry
          </button>
          <button
            type="button"
            className="vo-btn vo-btn--secondary"
            onClick={() => {
              switchTab('tickets');
              setNewTicketOpen(true);
            }}
          >
            + New Support Ticket
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="vo-tabs" role="tablist" aria-label="Messages and Support Tabs">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'inquiries'}
          className={`vo-tab-btn ${activeTab === 'inquiries' ? 'vo-tab-btn--active' : ''}`}
          onClick={() => switchTab('inquiries')}
        >
          Provider Inquiries ({inquiries.length})
          {unreadInquiriesCount > 0 && (
            <span className="vo-badge vo-badge--amber" style={{ marginLeft: '6px' }}>
              {unreadInquiriesCount} unread
            </span>
          )}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'tickets'}
          className={`vo-tab-btn ${activeTab === 'tickets' ? 'vo-tab-btn--active' : ''}`}
          onClick={() => switchTab('tickets')}
        >
          Support Tickets ({supportTickets.length})
        </button>
      </div>

      {/* ================= TAB 1: PROVIDER INQUIRIES ================= */}
      {activeTab === 'inquiries' && (
        <div className="vo-page" style={{ gap: '16px', margin: 0, maxWidth: 'none' }}>
          {/* Filters */}
          <div className="vo-card vo-card--padded">
            <div className="vo-form-grid" style={{ gap: '10px' }}>
              <div className="vo-field">
                <label className="vo-label" htmlFor="inq-search">Search Inquiries</label>
                <input
                  id="inq-search"
                  className="vo-input"
                  placeholder="Provider, subject, reference, or part/service..."
                  value={inqSearch}
                  onChange={(e) => setInqSearch(e.target.value)}
                />
              </div>

              <div className="vo-field">
                <label className="vo-label" htmlFor="inq-cat">Provider Category</label>
                <select
                  id="inq-cat"
                  className="vo-select"
                  value={inqCategory}
                  onChange={(e) => setInqCategory(e.target.value)}
                >
                  <option value="all">All Categories</option>
                  <option value="shop">Spare Part Shop</option>
                  <option value="garage">Service Centre</option>
                  <option value="mechanic">Mechanic</option>
                </select>
              </div>

              <div className="vo-field">
                <label className="vo-label" htmlFor="inq-status">Status</label>
                <select
                  id="inq-status"
                  className="vo-select"
                  value={inqStatus}
                  onChange={(e) => setInqStatus(e.target.value)}
                >
                  <option value="all">All Statuses</option>
                  {INQUIRY_STATUSES.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>

              <div className="vo-field">
                <label className="vo-label" htmlFor="inq-sort">Sort By</label>
                <select
                  id="inq-sort"
                  className="vo-select"
                  value={inqSort}
                  onChange={(e) => setInqSort(e.target.value)}
                >
                  <option value="newest">Latest Updated</option>
                  <option value="oldest">Oldest Updated</option>
                </select>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '12px', flexWrap: 'wrap', gap: '8px' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.84rem', color: '#334155', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={inqUnreadOnly}
                  onChange={(e) => setInqUnreadOnly(e.target.checked)}
                />
                Unread replies only ({unreadInquiriesCount})
              </label>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <span style={{ fontSize: '0.84rem', color: '#64748b' }}>
                  Showing <strong>{filteredInquiries.length}</strong> of {inquiries.length}
                </span>
                <button
                  type="button"
                  className="vo-btn vo-btn--secondary vo-btn--sm"
                  onClick={() => {
                    setInqSearch('');
                    setInqCategory('all');
                    setInqStatus('all');
                    setInqUnreadOnly(false);
                    setInqSort('newest');
                  }}
                >
                  Clear Filters
                </button>
              </div>
            </div>
          </div>

          {filteredInquiries.length === 0 ? (
            <div className="vo-empty">
              <p style={{ margin: '0 0 10px' }}>
                {inquiries.length === 0
                  ? 'You have no provider inquiries in this session.'
                  : 'No inquiries match your current search or filters.'}
              </p>
              <button
                type="button"
                className="vo-btn vo-btn--primary vo-btn--sm"
                onClick={() => setNewInquiryModal({ isOpen: true, context: null })}
              >
                Compose New Inquiry
              </button>
            </div>
          ) : (
            <div className="vo-split-grid">
              {/* Left: Inquiry List */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {filteredInquiries.map((inq) => {
                  const lastMsg = inq.messages?.[inq.messages.length - 1];
                  const isSelected = activeInquiry?.id === inq.id;
                  return (
                    <button
                      key={inq.id}
                      type="button"
                      className="vo-card vo-card--padded"
                      onClick={() => {
                        setSelectedInquiryId(inq.id);
                        markInquiryRead(inq.id);
                      }}
                      style={{
                        textAlign: 'left',
                        cursor: 'pointer',
                        borderColor: isSelected ? '#2563eb' : undefined,
                        background: isSelected ? '#f8fafc' : '#ffffff',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
                        <strong style={{ fontSize: '0.94rem', color: '#0f172a' }}>{inq.provider_name}</strong>
                        <span className={getInquiryBadgeClass(inq.status)}>{inq.status}</span>
                      </div>
                      <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: '4px' }}>
                        <span className="vo-badge vo-badge--slate">{formatProviderType(inq.provider_type)}</span>
                        <span className="vo-badge vo-badge--slate">{inq.reference_no}</span>
                        {inq.unread_reply && <span className="vo-badge vo-badge--amber">Unread Reply</span>}
                      </div>
                      <div style={{ fontSize: '0.88rem', fontWeight: 600, color: '#1e293b', marginTop: '6px' }}>
                        {inq.subject}
                      </div>
                      {inq.related_label && (
                        <div style={{ fontSize: '0.78rem', color: '#475569', marginTop: '2px' }}>
                          Re: {inq.related_label}
                        </div>
                      )}
                      {lastMsg && (
                        <p style={{ margin: '6px 0 0', fontSize: '0.8rem', color: '#64748b', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {lastMsg.text}
                        </p>
                      )}
                      <div style={{ fontSize: '0.74rem', color: '#94a3b8', marginTop: '6px' }}>
                        Updated: {inq.updated_at}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Right: Conversation Details */}
              {activeInquiry && (
                <div className="vo-card vo-card--padded" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '10px', flexWrap: 'wrap', borderBottom: '1px solid #e2e8f0', paddingBottom: '12px' }}>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        <h3 style={{ margin: 0, fontSize: '1.05rem', color: '#0f172a' }}>{activeInquiry.subject}</h3>
                        <span className={getInquiryBadgeClass(activeInquiry.status)}>{activeInquiry.status}</span>
                      </div>
                      <div style={{ fontSize: '0.82rem', color: '#64748b', marginTop: '4px' }}>
                        {activeInquiry.provider_name} ({formatProviderType(activeInquiry.provider_type)}) &bull; Ref: <strong>{activeInquiry.reference_no}</strong>
                      </div>
                      {(activeInquiry.related_label || activeInquiry.vehicle_label) && (
                        <div style={{ fontSize: '0.8rem', color: '#475569', marginTop: '4px' }}>
                          {activeInquiry.related_label && <span>Item/Service: <strong>{activeInquiry.related_label}</strong></span>}
                          {activeInquiry.related_label && activeInquiry.vehicle_label && ' • '}
                          {activeInquiry.vehicle_label && <span>Vehicle: <strong>{activeInquiry.vehicle_label}</strong></span>}
                        </div>
                      )}
                    </div>
                    {activeInquiry.status !== 'Closed' && (
                      <button
                        type="button"
                        className="vo-btn vo-btn--secondary vo-btn--sm"
                        onClick={() => handleCloseInquiry(activeInquiry.id)}
                      >
                        Close Inquiry
                      </button>
                    )}
                  </div>

                  {/* Messages */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', maxHeight: '360px', overflowY: 'auto', paddingRight: '4px' }}>
                    {(activeInquiry.messages || []).map((m) => {
                      const isOwner = m.sender_role === 'vehicle_owner';
                      return (
                        <div
                          key={m.id}
                          style={{
                            alignSelf: isOwner ? 'flex-end' : 'flex-start',
                            maxWidth: '85%',
                            padding: '10px 14px',
                            borderRadius: '12px',
                            background: isOwner ? '#2563eb' : '#f1f5f9',
                            color: isOwner ? '#ffffff' : '#0f172a',
                          }}
                        >
                          <div style={{ fontSize: '0.74rem', fontWeight: 700, opacity: isOwner ? 0.9 : 0.75, marginBottom: '4px' }}>
                            {m.sender_name} &bull; {m.created_at}
                          </div>
                          <div style={{ fontSize: '0.86rem', lineHeight: 1.5 }}>{m.text}</div>
                          {m.attachment && (
                            <div style={{ fontSize: '0.76rem', marginTop: '6px', opacity: 0.9 }}>
                              Attachment (Demo): {m.attachment.name} ({m.attachment.size_label})
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Reply Form */}
                  {activeInquiry.status === 'Closed' ? (
                    <div style={{ padding: '10px 12px', borderRadius: '8px', background: '#f8fafc', fontSize: '0.84rem', color: '#64748b' }}>
                      This inquiry is closed and cannot receive additional replies.
                    </div>
                  ) : (
                    <form onSubmit={handleSendInquiryReply} style={{ display: 'flex', flexDirection: 'column', gap: '8px', borderTop: '1px solid #e2e8f0', paddingTop: '12px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <label className="vo-label" htmlFor="inq-reply-input">Reply to Inquiry (Demo)</label>
                        <span style={{ fontSize: '0.74rem', color: '#64748b' }}>
                          {inqReplyText.length} / 1000
                        </span>
                      </div>
                      <textarea
                        id="inq-reply-input"
                        className="vo-textarea"
                        rows={3}
                        placeholder="Write a follow-up message..."
                        value={inqReplyText}
                        onChange={(e) => setInqReplyText(e.target.value)}
                        maxLength={1000}
                      />
                      {inqReplyError && <span className="vo-error-text">{inqReplyError}</span>}
                      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                        <button type="submit" className="vo-btn vo-btn--primary vo-btn--sm">
                          Send Reply (Demo)
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ================= TAB 2: SUPPORT TICKETS ================= */}
      {activeTab === 'tickets' && (
        <div className="vo-page" style={{ gap: '16px', margin: 0, maxWidth: 'none' }}>
          {/* Support Ticket Summary Cards */}
          <section className="vo-kpi-grid" aria-label="Support ticket summaries">
            <div className="vo-kpi-card" style={{ '--kpi-accent': '#2563eb', '--kpi-bg': '#eff6ff' }}>
              <span className="vo-kpi-bar" />
              <div>
                <div className="vo-kpi-value">{openTicketsCount}</div>
                <div className="vo-kpi-label">Open Tickets</div>
              </div>
            </div>
            <div className="vo-kpi-card" style={{ '--kpi-accent': '#d97706', '--kpi-bg': '#fffbeb' }}>
              <span className="vo-kpi-bar" />
              <div>
                <div className="vo-kpi-value">{inProgressTicketsCount}</div>
                <div className="vo-kpi-label">In Progress</div>
              </div>
            </div>
            <div className="vo-kpi-card" style={{ '--kpi-accent': '#7c3aed', '--kpi-bg': '#f5f3ff' }}>
              <span className="vo-kpi-bar" />
              <div>
                <div className="vo-kpi-value">{awaitingTicketsCount}</div>
                <div className="vo-kpi-label">Awaiting Response</div>
              </div>
            </div>
            <div className="vo-kpi-card" style={{ '--kpi-accent': '#16a34a', '--kpi-bg': '#f0fdf4' }}>
              <span className="vo-kpi-bar" />
              <div>
                <div className="vo-kpi-value">{resolvedTicketsCount}</div>
                <div className="vo-kpi-label">Resolved / Closed</div>
              </div>
            </div>
          </section>

          {/* Ticket Filters */}
          <div className="vo-card vo-card--padded">
            <div className="vo-form-grid" style={{ gap: '10px' }}>
              <div className="vo-field">
                <label className="vo-label" htmlFor="tkt-search">Search Tickets</label>
                <input
                  id="tkt-search"
                  className="vo-input"
                  placeholder="Reference, subject, or description..."
                  value={tktSearch}
                  onChange={(e) => setTktSearch(e.target.value)}
                />
              </div>

              <div className="vo-field">
                <label className="vo-label" htmlFor="tkt-cat-filter">Category</label>
                <select
                  id="tkt-cat-filter"
                  className="vo-select"
                  value={tktCategory}
                  onChange={(e) => setTktCategory(e.target.value)}
                >
                  <option value="all">All Categories</option>
                  {SUPPORT_TICKET_CATEGORIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>

              <div className="vo-field">
                <label className="vo-label" htmlFor="tkt-prio-filter">Priority</label>
                <select
                  id="tkt-prio-filter"
                  className="vo-select"
                  value={tktPriority}
                  onChange={(e) => setTktPriority(e.target.value)}
                >
                  <option value="all">All Priorities</option>
                  {SUPPORT_TICKET_PRIORITIES.map((p) => (
                    <option key={p} value={p}>{p}</option>
                  ))}
                </select>
              </div>

              <div className="vo-field">
                <label className="vo-label" htmlFor="tkt-status-filter">Status</label>
                <select
                  id="tkt-status-filter"
                  className="vo-select"
                  value={tktStatus}
                  onChange={(e) => setTktStatus(e.target.value)}
                >
                  <option value="all">All Statuses</option>
                  {SUPPORT_TICKET_STATUSES.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>

              <div className="vo-field">
                <label className="vo-label" htmlFor="tkt-sort">Sort By</label>
                <select
                  id="tkt-sort"
                  className="vo-select"
                  value={tktSort}
                  onChange={(e) => setTktSort(e.target.value)}
                >
                  <option value="newest">Newest First</option>
                  <option value="oldest">Oldest First</option>
                </select>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '12px', flexWrap: 'wrap', gap: '8px' }}>
              <span style={{ fontSize: '0.84rem', color: '#64748b' }}>
                Showing <strong>{filteredTickets.length}</strong> of {supportTickets.length} ticket(s)
              </span>
              <button
                type="button"
                className="vo-btn vo-btn--secondary vo-btn--sm"
                onClick={() => {
                  setTktSearch('');
                  setTktCategory('all');
                  setTktPriority('all');
                  setTktStatus('all');
                  setTktSort('newest');
                }}
              >
                Clear Filters
              </button>
            </div>
          </div>

          {filteredTickets.length === 0 ? (
            <div className="vo-empty">
              <p style={{ margin: '0 0 10px' }}>
                {supportTickets.length === 0
                  ? 'No support tickets in this session.'
                  : 'No support tickets match your current filters.'}
              </p>
              <button
                type="button"
                className="vo-btn vo-btn--primary vo-btn--sm"
                onClick={() => setNewTicketOpen(true)}
              >
                Create Support Ticket
              </button>
            </div>
          ) : (
            <div className="vo-split-grid">
              {/* Left: Ticket List */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {filteredTickets.map((tkt) => {
                  const isSelected = activeTicket?.id === tkt.id;
                  return (
                    <button
                      key={tkt.id}
                      type="button"
                      className="vo-card vo-card--padded"
                      onClick={() => {
                        setSelectedTicketId(tkt.id);
                        markTicketRead(tkt.id);
                      }}
                      style={{
                        textAlign: 'left',
                        cursor: 'pointer',
                        borderColor: isSelected ? '#2563eb' : undefined,
                        background: isSelected ? '#f8fafc' : '#ffffff',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
                        <strong style={{ fontSize: '0.94rem', color: '#0f172a' }}>{tkt.reference_no}</strong>
                        <span className={getTicketBadgeClass(tkt.status)}>{tkt.status}</span>
                      </div>
                      <div style={{ fontSize: '0.88rem', fontWeight: 600, color: '#1e293b', marginTop: '4px' }}>
                        {tkt.subject}
                      </div>
                      <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: '6px' }}>
                        <span className="vo-badge vo-badge--slate">{tkt.category}</span>
                        <span className="vo-badge vo-badge--blue">{tkt.priority}</span>
                        {tkt.unread_reply && <span className="vo-badge vo-badge--amber">Unread Reply</span>}
                      </div>
                      <div style={{ fontSize: '0.74rem', color: '#94a3b8', marginTop: '6px' }}>
                        Created: {tkt.created_at} &bull; Updated: {tkt.updated_at}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Right: Ticket Details */}
              {activeTicket && (
                <div className="vo-card vo-card--padded" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '10px', flexWrap: 'wrap', borderBottom: '1px solid #e2e8f0', paddingBottom: '12px' }}>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        <h3 style={{ margin: 0, fontSize: '1.05rem', color: '#0f172a' }}>{activeTicket.subject}</h3>
                        <span className={getTicketBadgeClass(activeTicket.status)}>{activeTicket.status}</span>
                      </div>
                      <div style={{ fontSize: '0.82rem', color: '#64748b', marginTop: '4px' }}>
                        Ref: <strong>{activeTicket.reference_no}</strong> &bull; {activeTicket.category} &bull; Priority: {activeTicket.priority}
                      </div>
                      {activeTicket.related_reference && (
                        <div style={{ fontSize: '0.8rem', color: '#475569', marginTop: '4px' }}>
                          Related Activity: <strong>{activeTicket.related_reference}</strong>
                        </div>
                      )}
                    </div>
                    {activeTicket.status !== 'Closed' && (
                      <button
                        type="button"
                        className="vo-btn vo-btn--secondary vo-btn--sm"
                        onClick={() => handleCloseTicket(activeTicket.id)}
                      >
                        Close Ticket
                      </button>
                    )}
                  </div>

                  {/* Conversation History */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', maxHeight: '340px', overflowY: 'auto', paddingRight: '4px' }}>
                    {(activeTicket.messages || []).map((m) => {
                      const isOwner = m.sender_role === 'vehicle_owner';
                      return (
                        <div
                          key={m.id}
                          style={{
                            alignSelf: isOwner ? 'flex-end' : 'flex-start',
                            maxWidth: '85%',
                            padding: '10px 14px',
                            borderRadius: '12px',
                            background: isOwner ? '#2563eb' : '#f1f5f9',
                            color: isOwner ? '#ffffff' : '#0f172a',
                          }}
                        >
                          <div style={{ fontSize: '0.74rem', fontWeight: 700, opacity: isOwner ? 0.9 : 0.75, marginBottom: '4px' }}>
                            {m.sender_name} &bull; {m.created_at}
                          </div>
                          <div style={{ fontSize: '0.86rem', lineHeight: 1.5 }}>{m.text}</div>
                          {m.attachment && (
                            <div style={{ fontSize: '0.76rem', marginTop: '6px', opacity: 0.9 }}>
                              Attachment (Demo): {m.attachment.name} ({m.attachment.size_label})
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {activeTicket.status === 'Closed' ? (
                    <div style={{ padding: '10px 12px', borderRadius: '8px', background: '#f8fafc', fontSize: '0.84rem', color: '#64748b' }}>
                      This support ticket is closed and cannot receive additional replies.
                    </div>
                  ) : (
                    <form onSubmit={handleSendTicketReply} style={{ display: 'flex', flexDirection: 'column', gap: '8px', borderTop: '1px solid #e2e8f0', paddingTop: '12px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <label className="vo-label" htmlFor="tkt-reply-input">Add Reply (Demo)</label>
                        <span style={{ fontSize: '0.74rem', color: '#64748b' }}>
                          {tktReplyText.length} / 1000
                        </span>
                      </div>
                      <textarea
                        id="tkt-reply-input"
                        className="vo-textarea"
                        rows={3}
                        placeholder="Add additional details or reply to support..."
                        value={tktReplyText}
                        onChange={(e) => setTktReplyText(e.target.value)}
                        maxLength={1000}
                      />
                      {tktReplyError && <span className="vo-error-text">{tktReplyError}</span>}
                      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                        <button type="submit" className="vo-btn vo-btn--primary vo-btn--sm">
                          Add Reply (Demo)
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* 6.7 Frequently Asked Questions */}
      <section className="vo-card vo-card--padded" aria-label="Frequently Asked Questions">
        <h3 style={{ margin: '0 0 6px', fontSize: '1.05rem', color: '#0f172a' }}>
          Frequently Asked Questions
        </h3>
        <p style={{ margin: '0 0 12px', fontSize: '0.84rem', color: '#64748b' }}>
          Quick answers about Vehicle Owner features and current demonstration scope.
        </p>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {DEMO_FAQS.map((faq) => {
            const isOpen = openFaqId === faq.id;
            return (
              <div
                key={faq.id}
                style={{
                  border: '1px solid #e2e8f0',
                  borderRadius: '10px',
                  overflow: 'hidden',
                }}
              >
                <button
                  type="button"
                  onClick={() => setOpenFaqId(isOpen ? null : faq.id)}
                  aria-expanded={isOpen}
                  style={{
                    width: '100%',
                    padding: '12px 14px',
                    background: isOpen ? '#f8fafc' : '#ffffff',
                    border: 'none',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '12px',
                    textAlign: 'left',
                    fontSize: '0.9rem',
                    fontWeight: 600,
                    color: '#0f172a',
                    cursor: 'pointer',
                  }}
                >
                  <span>{faq.question}</span>
                  <span style={{ color: '#64748b', fontSize: '1rem' }}>{isOpen ? '−' : '+'}</span>
                </button>
                {isOpen && (
                  <div style={{ padding: '0 14px 12px', fontSize: '0.85rem', color: '#475569', lineHeight: 1.55, background: '#f8fafc' }}>
                    {faq.answer}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Modals */}
      <NewInquiryModal
        isOpen={newInquiryModal.isOpen}
        initialContext={newInquiryModal.context}
        vehicles={vehicles}
        onClose={() => setNewInquiryModal({ isOpen: false, context: null })}
        onSubmit={handleCreateInquiry}
      />

      <NewSupportTicketModal
        isOpen={newTicketOpen}
        onClose={() => setNewTicketOpen(false)}
        onSubmit={handleCreateTicket}
      />
    </div>
  );
}
