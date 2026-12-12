import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useMechanic } from '../../context/MechanicContext';
import {
  computeSupportTicketSummary,
  filterAndSortSupportTickets,
  filterMechanicFaqs,
  formatAsiaColomboDateTime,
  getSupportTicketStatusLabel,
  MECHANIC_FAQ_CATEGORIES,
  MECHANIC_FAQ_ITEMS,
  MECHANIC_SUPPORT_CATEGORIES,
  MECHANIC_SUPPORT_PRIORITIES,
  MECHANIC_SUPPORT_STATUSES,
  normalizeSupportTicketStatus,
  validateDateRangeFilter,
} from '../../utils/mechanicValidation';
import CreateSupportTicketModal from '../../components/mechanic/CreateSupportTicketModal';
import SupportTicketDetailsModal from '../../components/mechanic/SupportTicketDetailsModal';
import './MechanicPages.css';

const VALID_TABS = ['tickets', 'faq'];

function getTicketBadgeClass(status) {
  const st = normalizeSupportTicketStatus(status);
  if (st === 'resolved') return 'mc-badge mc-badge--green';
  if (st === 'open' || st === 'in_progress' || st === 'awaiting_response') {
    return 'mc-badge mc-badge--blue';
  }
  return 'mc-badge mc-badge--slate';
}

export default function MechanicHelpSupportPage() {
  const { user } = useAuth();
  const sessionKey = user?.id || user?.firebase_uid || 'guest';

  const {
    isDemonstrationMode,
    supportTickets,
    createDemoSupportTicket,
    replyToDemoSupportTicket,
    closeDemoSupportTicket,
    supportLoading,
    supportError,
    supportMeta,
    supportSummary,
    selectedSupportTicket,
    supportDetailsLoading,
    supportDetailsError,
    supportReplySubmitting,
    supportClosing,
    loadSupportTicketsPage,
    loadSupportTicketDetails,
    clearSelectedSupportTicket,
    createSupportTicket,
    replyToSupportTicket,
    closeSupportTicket,
  } = useMechanic();

  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = VALID_TABS.includes(searchParams.get('tab'))
    ? searchParams.get('tab')
    : 'tickets';
  const [activeTab, setActiveTab] = useState(initialTab);
  const [selectedTicketId, setSelectedTicketId] = useState('');
  const [detailsModalOpen, setDetailsModalOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [urlWarning, setUrlWarning] = useState('');
  const [toast, setToast] = useState('');

  // Ticket Filters
  const [tktQuery, setTktQuery] = useState('');
  const [tktCategory, setTktCategory] = useState('all');
  const [tktStatus, setTktStatus] = useState('all');
  const [tktPriority, setTktPriority] = useState('all');
  const [tktFromDate, setTktFromDate] = useState('');
  const [tktToDate, setTktToDate] = useState('');
  const [tktSort, setTktSort] = useState('newest');

  // FAQ State
  const [faqQuery, setFaqQuery] = useState('');
  const [faqCategory, setFaqCategory] = useState('all');
  const [openFaqIds, setOpenFaqIds] = useState(['faq-1']);

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 4000);
  };

  // Clear modals on account switch / logout
  useEffect(() => {
    setSelectedTicketId('');
    setDetailsModalOpen(false);
    clearSelectedSupportTicket();
    setCreateOpen(false);
  }, [sessionKey, clearSelectedSupportTicket]);

  const scopedTickets = useMemo(() => {
    if (!isDemonstrationMode) return supportTickets;
    return supportTickets.filter(
      (t) => !t.owner_session_key || t.owner_session_key === sessionKey
    );
  }, [isDemonstrationMode, supportTickets, sessionKey]);

  useEffect(() => {
    const t = searchParams.get('tab');
    const tktId = searchParams.get('ticketId') || '';

    if (t && VALID_TABS.includes(t)) {
      setActiveTab(t);
    } else if (t && !VALID_TABS.includes(t)) {
      setActiveTab('tickets');
    }

    if (!tktId) {
      setUrlWarning('');
      return;
    }

    if (!isDemonstrationMode) {
      setActiveTab('tickets');
      setDetailsModalOpen(true);
      loadSupportTicketDetails(tktId).then((res) => {
        if (!res) {
          setDetailsModalOpen(false);
          setUrlWarning(`Support ticket "${tktId}" could not be found or is unavailable.`);
        } else {
          setUrlWarning('');
        }
      });
      return;
    }

    const match = scopedTickets.find((item) => item.id === tktId);
    if (match) {
      setActiveTab('tickets');
      setSelectedTicketId(match.id);
      setDetailsModalOpen(true);
      setUrlWarning('');
    } else {
      setSelectedTicketId('');
      setDetailsModalOpen(false);
      setUrlWarning(`Support ticket "${tktId}" could not be found in this account session.`);
    }
  }, [searchParams, isDemonstrationMode, scopedTickets, loadSupportTicketDetails]);

  const summary = useMemo(() => {
    if (isDemonstrationMode) {
      return computeSupportTicketSummary(scopedTickets);
    }
    if (!supportSummary?.total_available) {
      return { total: null, open: null, inProgress: null, resolved: null, totalAvailable: false };
    }
    return {
      total: supportSummary.total_tickets,
      open: supportSummary.open_tickets,
      inProgress: supportSummary.in_progress_grouped,
      resolved: supportSummary.resolved_tickets,
      totalAvailable: true,
    };
  }, [isDemonstrationMode, scopedTickets, supportSummary]);

  const dateRangeCheck = useMemo(
    () => validateDateRangeFilter(tktFromDate, tktToDate),
    [tktFromDate, tktToDate]
  );

  // Fetch genuine support tickets in normal mode when filters change
  useEffect(() => {
    if (isDemonstrationMode || activeTab !== 'tickets' || !dateRangeCheck.valid) {
      return undefined;
    }
    const controller = new AbortController();
    loadSupportTicketsPage(
      {
        q: tktQuery.trim() || undefined,
        category: tktCategory !== 'all' ? tktCategory : undefined,
        status: tktStatus !== 'all' ? tktStatus : undefined,
        priority: tktPriority !== 'all' ? tktPriority : undefined,
        from_date: tktFromDate || undefined,
        to_date: tktToDate || undefined,
        sort: tktSort === 'updated_desc' ? 'newest' : tktSort,
        limit: 20,
      },
      { signal: controller.signal }
    );
    return () => controller.abort();
  }, [
    isDemonstrationMode,
    activeTab,
    tktQuery,
    tktCategory,
    tktStatus,
    tktPriority,
    tktFromDate,
    tktToDate,
    tktSort,
    dateRangeCheck.valid,
    loadSupportTicketsPage,
  ]);

  const filteredTickets = useMemo(() => {
    if (!dateRangeCheck.valid) return [];
    if (!isDemonstrationMode) return scopedTickets;
    return filterAndSortSupportTickets(scopedTickets, {
      q: tktQuery,
      category: tktCategory,
      status: tktStatus,
      priority: tktPriority,
      fromDate: tktFromDate,
      toDate: tktToDate,
      sort: tktSort,
    });
  }, [
    isDemonstrationMode,
    scopedTickets,
    tktQuery,
    tktCategory,
    tktStatus,
    tktPriority,
    tktFromDate,
    tktToDate,
    tktSort,
    dateRangeCheck.valid,
  ]);

  const selectedTicket = useMemo(
    () => scopedTickets.find((t) => t.id === selectedTicketId) || null,
    [scopedTickets, selectedTicketId]
  );

  const filteredFaqs = useMemo(
    () => filterMechanicFaqs(MECHANIC_FAQ_ITEMS, { q: faqQuery, category: faqCategory }),
    [faqQuery, faqCategory]
  );

  const switchTab = (nextTab) => {
    if (!VALID_TABS.includes(nextTab)) return;
    setActiveTab(nextTab);
    setUrlWarning('');
    setSearchParams({ tab: nextTab }, { replace: true });
  };

  const resetTicketFilters = () => {
    setTktQuery('');
    setTktCategory('all');
    setTktStatus('all');
    setTktPriority('all');
    setTktFromDate('');
    setTktToDate('');
    setTktSort('newest');
  };

  const toggleFaq = (id) => {
    setOpenFaqIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleCreateTicket = async (payload) => {
    const res = isDemonstrationMode
      ? createDemoSupportTicket(payload)
      : await createSupportTicket(payload);
    if (res?.success) {
      setCreateOpen(false);
      showToast(
        isDemonstrationMode
          ? `Demonstration ticket ${res.ticket?.reference_no || ''} created locally.`
          : `Support ticket ${res.ticket?.reference_no || ''} submitted.`
      );
      if (!isDemonstrationMode && res.ticket) {
        setDetailsModalOpen(true);
      }
    }
    return res;
  };

  return (
    <div className="mc-page">
      {isDemonstrationMode ? (
        <div className="mc-demo-banner" role="note">
          <span>
            <strong>Help &amp; Support (Development Only):</strong> Support tickets, replies, and
            closures operate on isolated account-scoped demonstration state. FAQs reflect actual
            implemented Mechanic Portal capabilities.
          </span>
          <span className="mc-badge mc-badge--blue">Demonstration Data</span>
        </div>
      ) : (
        <div className="mc-demo-banner" role="note">
          <span>
            <strong>Help &amp; Support:</strong> Create support tickets, reply to open threads, or
            browse FAQs. Support staff notifications are deferred to Phase 18.
          </span>
          <button
            type="button"
            className="mc-btn mc-btn--secondary mc-btn--sm"
            disabled={supportLoading || activeTab !== 'tickets'}
            onClick={() =>
              loadSupportTicketsPage({
                q: tktQuery.trim() || undefined,
                category: tktCategory !== 'all' ? tktCategory : undefined,
                status: tktStatus !== 'all' ? tktStatus : undefined,
                priority: tktPriority !== 'all' ? tktPriority : undefined,
                from_date: tktFromDate || undefined,
                to_date: tktToDate || undefined,
                sort: tktSort === 'updated_desc' ? 'newest' : tktSort,
                limit: 20,
              })
            }
          >
            {supportLoading ? 'Refreshing...' : 'Refresh'}
          </button>
        </div>
      )}

      {toast && (
        <div className="mc-toast" role="status">
          <span>{toast}</span>
        </div>
      )}

      {urlWarning && (
        <div className="mc-alert mc-alert--warn" role="alert">
          {urlWarning}
        </div>
      )}

      {/* Summary KPI Cards */}
      <section className="mc-kpi-grid" aria-label="Support ticket summary">
        <div className="mc-kpi-card" style={{ '--kpi-accent': '#475569', '--kpi-bg': '#f1f5f9' }}>
          <span className="mc-kpi-bar" />
          <div>
            <div className="mc-kpi-value">
              {summary.total !== null ? summary.total : 'Unavailable'}
            </div>
            <div className="mc-kpi-label">Total Tickets</div>
          </div>
        </div>

        <div className="mc-kpi-card" style={{ '--kpi-accent': '#2563eb', '--kpi-bg': '#eff6ff' }}>
          <span className="mc-kpi-bar" />
          <div>
            <div className="mc-kpi-value">
              {summary.open !== null ? summary.open : 'Unavailable'}
            </div>
            <div className="mc-kpi-label">Open Tickets</div>
          </div>
        </div>

        <div className="mc-kpi-card" style={{ '--kpi-accent': '#d97706', '--kpi-bg': '#fffbeb' }}>
          <span className="mc-kpi-bar" />
          <div>
            <div className="mc-kpi-value">
              {summary.inProgress !== null ? summary.inProgress : 'Unavailable'}
            </div>
            <div className="mc-kpi-label">In Progress / Awaiting</div>
          </div>
        </div>

        <div className="mc-kpi-card" style={{ '--kpi-accent': '#0d9488', '--kpi-bg': '#f0fdfa' }}>
          <span className="mc-kpi-bar" />
          <div>
            <div className="mc-kpi-value">
              {summary.resolved !== null ? summary.resolved : 'Unavailable'}
            </div>
            <div className="mc-kpi-label">Resolved Tickets</div>
          </div>
        </div>
      </section>

      {/* Tabs */}
      <div className="mc-tabs" role="tablist" aria-label="Help and Support Sections">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'tickets'}
          className={`mc-tab-btn ${activeTab === 'tickets' ? 'mc-tab-btn--active' : ''}`}
          onClick={() => switchTab('tickets')}
        >
          Support Tickets{summary.total !== null ? ` (${summary.total})` : ''}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'faq'}
          className={`mc-tab-btn ${activeTab === 'faq' ? 'mc-tab-btn--active' : ''}`}
          onClick={() => switchTab('faq')}
        >
          Frequently Asked Questions ({MECHANIC_FAQ_ITEMS.length})
        </button>
      </div>

      {/* Support Tickets Tab */}
      {activeTab === 'tickets' && (
        <div className="mc-tab-stack">
            <>
              {!isDemonstrationMode && supportError && (
                <div className="mc-alert mc-alert--warn" role="alert">
                  {supportError}
                </div>
              )}
              {!isDemonstrationMode && supportMeta.is_truncated && (
                <div className="mc-alert mc-alert--info" role="note">
                  Showing a bounded support ticket set; complete summary totals are marked unavailable.
                </div>
              )}

              <section className="mc-card mc-card--padded">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px', flexWrap: 'wrap', gap: '10px' }}>
                  <h3 className="mc-card-title">Search &amp; Filter Tickets</h3>
                  <button
                    type="button"
                    className="mc-btn mc-btn--primary mc-btn--sm"
                    onClick={() => setCreateOpen(true)}
                  >
                    {isDemonstrationMode ? '+ New Support Ticket (Demo)' : '+ New Support Ticket'}
                  </button>
                </div>

                <div className="mc-filter-grid">
                  <div className="mc-field">
                    <label className="mc-label" htmlFor="mc-tkt-search">
                      Search
                    </label>
                    <input
                      id="mc-tkt-search"
                      type="text"
                      className="mc-input"
                      value={tktQuery}
                      onChange={(e) => setTktQuery(e.target.value)}
                      placeholder="Ref or subject..."
                    />
                  </div>

                  <div className="mc-field">
                    <label className="mc-label" htmlFor="mc-tkt-cat-filter">
                      Category
                    </label>
                    <select
                      id="mc-tkt-cat-filter"
                      className="mc-select"
                      value={tktCategory}
                      onChange={(e) => setTktCategory(e.target.value)}
                    >
                      <option value="all">All Categories</option>
                      {MECHANIC_SUPPORT_CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="mc-field">
                    <label className="mc-label" htmlFor="mc-tkt-status-filter">
                      Status
                    </label>
                    <select
                      id="mc-tkt-status-filter"
                      className="mc-select"
                      value={tktStatus}
                      onChange={(e) => setTktStatus(e.target.value)}
                    >
                      <option value="all">All Statuses</option>
                      {MECHANIC_SUPPORT_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {getSupportTicketStatusLabel(s)}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="mc-field">
                    <label className="mc-label" htmlFor="mc-tkt-priority-filter">
                      Priority
                    </label>
                    <select
                      id="mc-tkt-priority-filter"
                      className="mc-select"
                      value={tktPriority}
                      onChange={(e) => setTktPriority(e.target.value)}
                    >
                      <option value="all">All Priorities</option>
                      {MECHANIC_SUPPORT_PRIORITIES.map((p) => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="mc-field">
                    <label className="mc-label" htmlFor="mc-tkt-from">
                      From Date (Colombo)
                    </label>
                    <input
                      id="mc-tkt-from"
                      type="date"
                      className="mc-input"
                      value={tktFromDate}
                      onChange={(e) => setTktFromDate(e.target.value)}
                    />
                  </div>

                  <div className="mc-field">
                    <label className="mc-label" htmlFor="mc-tkt-to">
                      To Date (Colombo)
                    </label>
                    <input
                      id="mc-tkt-to"
                      type="date"
                      className="mc-input"
                      value={tktToDate}
                      onChange={(e) => setTktToDate(e.target.value)}
                    />
                  </div>

                  <div className="mc-field">
                    <label className="mc-label" htmlFor="mc-tkt-sort">
                      Sort By
                    </label>
                    <select
                      id="mc-tkt-sort"
                      className="mc-select"
                      value={tktSort}
                      onChange={(e) => setTktSort(e.target.value)}
                    >
                      <option value="newest">Most Recent First</option>
                      <option value="oldest">Oldest First</option>
                      <option value="updated_desc">Latest Updated First</option>
                    </select>
                  </div>
                </div>

                {!dateRangeCheck.valid && (
                  <div className="mc-alert mc-alert--error" style={{ marginTop: '12px' }} role="alert">
                    {dateRangeCheck.error}
                  </div>
                )}

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '12px', flexWrap: 'wrap', gap: '8px' }}>
                  <span className="mc-list-sub">
                    Showing {filteredTickets.length}
                    {summary.total !== null ? ` of ${summary.total}` : ''} ticket(s)
                  </span>
                  <button
                    type="button"
                    className="mc-btn mc-btn--secondary mc-btn--sm"
                    onClick={resetTicketFilters}
                  >
                    Reset Filters
                  </button>
                </div>
              </section>

              {!isDemonstrationMode && supportLoading && filteredTickets.length === 0 ? (
                <div className="mc-empty-state">Loading support tickets...</div>
              ) : filteredTickets.length === 0 ? (
                <div className="mc-empty-state">
                  No support tickets match your current filters.
                </div>
              ) : (
                <div className="mc-list">
                  {filteredTickets.map((tkt) => (
                    <article key={tkt.id} className="mc-card mc-card--padded">
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px', flexWrap: 'wrap' }}>
                        <div style={{ flex: '1 1 260px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                            <span className="mc-list-title">
                              {tkt.reference_no || tkt.id} &bull; {tkt.subject}
                            </span>
                            <span className={getTicketBadgeClass(tkt.status)}>
                              {getSupportTicketStatusLabel(tkt.status)}
                            </span>
                          </div>
                          <div className="mc-list-sub">
                            Category: {tkt.category} &bull; Priority: {tkt.priority}
                          </div>
                          <div className="mc-list-sub">
                            Created: {formatAsiaColomboDateTime(tkt.created_at)} &bull; Updated:{' '}
                            {formatAsiaColomboDateTime(tkt.updated_at || tkt.created_at)}
                          </div>
                        </div>

                        <button
                          type="button"
                          className="mc-btn mc-btn--secondary mc-btn--sm"
                          onClick={() => {
                            setDetailsModalOpen(true);
                            if (isDemonstrationMode) {
                              setSelectedTicketId(tkt.id);
                            } else {
                              loadSupportTicketDetails(tkt.id);
                            }
                          }}
                        >
                          View Ticket
                        </button>
                      </div>
                    </article>
                  ))}
                  {!isDemonstrationMode && supportMeta.has_more && supportMeta.next_cursor && (
                    <div style={{ display: 'flex', justifyContent: 'center', marginTop: '8px' }}>
                      <button
                        type="button"
                        className="mc-btn mc-btn--secondary mc-btn--sm"
                        disabled={supportLoading}
                        onClick={() =>
                          loadSupportTicketsPage(
                            {
                              q: tktQuery.trim() || undefined,
                              category: tktCategory !== 'all' ? tktCategory : undefined,
                              status: tktStatus !== 'all' ? tktStatus : undefined,
                              priority: tktPriority !== 'all' ? tktPriority : undefined,
                              from_date: tktFromDate || undefined,
                              to_date: tktToDate || undefined,
                              sort: tktSort === 'updated_desc' ? 'newest' : tktSort,
                              cursor: supportMeta.next_cursor,
                              limit: 20,
                            },
                            { append: true }
                          )
                        }
                      >
                        {supportLoading ? 'Loading...' : 'Load More Tickets'}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </>
        </div>
      )}

      {/* FAQs Tab (Available in both Demo and Normal modes) */}
      {activeTab === 'faq' && (
        <div className="mc-tab-stack">
          <section className="mc-card mc-card--padded">
            <div className="mc-filter-grid">
              <div className="mc-field">
                <label className="mc-label" htmlFor="mc-faq-search">
                  Search FAQs
                </label>
                <input
                  id="mc-faq-search"
                  type="text"
                  className="mc-input"
                  value={faqQuery}
                  onChange={(e) => setFaqQuery(e.target.value)}
                  placeholder="Search questions or keywords..."
                />
              </div>

              <div className="mc-field">
                <label className="mc-label" htmlFor="mc-faq-cat">
                  FAQ Category
                </label>
                <select
                  id="mc-faq-cat"
                  className="mc-select"
                  value={faqCategory}
                  onChange={(e) => setFaqCategory(e.target.value)}
                >
                  <option value="all">All Categories</option>
                  {MECHANIC_FAQ_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '12px', flexWrap: 'wrap', gap: '8px' }}>
              <span className="mc-list-sub">
                Showing {filteredFaqs.length} of {MECHANIC_FAQ_ITEMS.length} FAQ item(s)
              </span>
              <button
                type="button"
                className="mc-btn mc-btn--secondary mc-btn--sm"
                onClick={() => {
                  setFaqQuery('');
                  setFaqCategory('all');
                }}
              >
                Clear Search
              </button>
            </div>
          </section>

          {filteredFaqs.length === 0 ? (
            <div className="mc-empty-state">
              No FAQ entries match your search or category filter.
            </div>
          ) : (
            <div className="mc-list">
              {filteredFaqs.map((item) => {
                const isOpen = openFaqIds.includes(item.id);
                return (
                  <article key={item.id} className="mc-card">
                    <button
                      type="button"
                      className="mc-faq-trigger"
                      aria-expanded={isOpen}
                      onClick={() => toggleFaq(item.id)}
                    >
                      <span>
                        <span className="mc-badge mc-badge--slate" style={{ marginRight: '8px' }}>
                          {item.category}
                        </span>
                        {item.question}
                      </span>
                      <span aria-hidden="true">{isOpen ? '−' : '+'}</span>
                    </button>
                    {isOpen && (
                      <div className="mc-faq-body">
                        <p style={{ margin: '0 0 8px' }}>{item.answer}</p>
                        {item.link && (
                          <Link to={item.link} className="mc-link">
                            {item.linkLabel || 'Open Section'} &rarr;
                          </Link>
                        )}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      <CreateSupportTicketModal
        isOpen={createOpen}
        isDemonstrationMode={isDemonstrationMode}
        onClose={() => setCreateOpen(false)}
        onConfirm={handleCreateTicket}
      />

      <SupportTicketDetailsModal
        isOpen={detailsModalOpen}
        ticket={isDemonstrationMode ? selectedTicket : selectedSupportTicket}
        loading={!isDemonstrationMode && supportDetailsLoading}
        error={!isDemonstrationMode ? supportDetailsError : ''}
        replySubmitting={!isDemonstrationMode && supportReplySubmitting}
        closing={!isDemonstrationMode && supportClosing}
        isDemonstrationMode={isDemonstrationMode}
        onClose={() => {
          setDetailsModalOpen(false);
          setSelectedTicketId('');
          clearSelectedSupportTicket();
        }}
        onReply={isDemonstrationMode ? replyToDemoSupportTicket : replyToSupportTicket}
        onCloseTicket={isDemonstrationMode ? closeDemoSupportTicket : closeSupportTicket}
      />
    </div>
  );
}
