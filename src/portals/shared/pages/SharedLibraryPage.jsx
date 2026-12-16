import React, { useMemo, useState } from 'react';
import { BookOpen, Search, Library, Plus, PackagePlus, Check, X, RotateCcw, Image } from 'lucide-react';
import { getSharedApi } from '../../../api/shared.js';
import { useAuth } from '../../../context/AuthContext';
import { useNotification } from '../../../context/NotificationContext';
import { LIBRARY_LOAN_STATUSES, LIBRARY_REQUEST_ROLES } from '../../../lib/sharedCore.js';
import { formatInstitutionalDateTime } from '../../../lib/institutionalTime.js';
import { useSharedRequest } from '../useSharedRequest.js';

const EMPTY_LIST = [];
const roleCanBorrow = (role) => LIBRARY_REQUEST_ROLES.includes(role);
const activeBorrowStatuses = new Set(['REQUESTED', 'ISSUED']);

export function SharedLibraryPage() {
  const { user } = useAuth();
  const { showToast } = useNotification();
  const [queryInput, setQueryInput] = useState('');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('ALL');
  const [availableOnly, setAvailableOnly] = useState(false);
  const [detailsBook, setDetailsBook] = useState(null);
  const [adminStatus, setAdminStatus] = useState('ALL');
  const [savingAction, setSavingAction] = useState(null);
  const role = user?.role;
  const isAdmin = role === 'ROLE_ADMIN';
  const key = `${role}:${user?.id || ''}:${query}:${availableOnly}:${isAdmin ? adminStatus : 'loans'}`;
  const load = async () => {
    const api = getSharedApi();
    const [books, loans, adminBooks, copies, departments] = await Promise.all([
      api.getLibraryCatalogue({ search: query, availableOnly }),
      roleCanBorrow(role) ? api.getMyLibraryLoans() : Promise.resolve(EMPTY_LIST),
      isAdmin ? api.getLibraryBooksForAdmin(role) : Promise.resolve(EMPTY_LIST),
      isAdmin ? api.getLibraryCopies(role) : Promise.resolve(EMPTY_LIST),
      isAdmin ? api.getAudienceCatalogue(role, user).then((catalogue) => catalogue.departments) : Promise.resolve(EMPTY_LIST),
    ]);
    const managedLoans = isAdmin
      ? await api.getLibraryManagement(role, adminStatus === 'ALL' ? null : adminStatus, 100, 0)
      : EMPTY_LIST;
    return { books, loans, adminBooks, copies, departments, managedLoans };
  };
  const { data, error, loading, retry } = useSharedRequest(key, load, null);
  const loans = data?.loans || EMPTY_LIST;
  const managedLoans = data?.managedLoans || EMPTY_LIST;
  const copies = data?.copies || EMPTY_LIST;
  const departments = data?.departments || EMPTY_LIST;
  const activeRequests = new Set(loans.filter((loan) => activeBorrowStatuses.has(loan.status)).map((loan) => loan.book_id));
  const filteredBooks = useMemo(() => (data?.books || []).filter((book) =>
    category === 'ALL' || (book.category || '').toLowerCase() === category.toLowerCase()
  ), [data, category]);
  const categories = useMemo(() => [...new Set((data?.books || []).map((book) => book.category).filter(Boolean))].sort(), [data]);

  const runAction = async (key, operation, successMessage) => {
    setSavingAction(key);
    try {
      await operation();
      showToast(successMessage);
      setDetailsBook(null);
      retry();
    } catch (actionError) {
      showToast(actionError.message || 'Library action failed.', 'error');
    } finally {
      setSavingAction(null);
    }
  };

  const requestBook = (book) => {
    if (!roleCanBorrow(role) || Number(book.available_copies) <= 0 || activeRequests.has(book.id)) return;
    if (!window.confirm(`Submit a borrowing request for "${book.title}"?`)) return;
    void runAction(`request:${book.id}`, () => getSharedApi().requestLibraryBook(book.id, role), 'Library request submitted.');
  };

  const cancelRequest = (loan) => {
    if (!window.confirm('Cancel this pending library request?')) return;
    void runAction(`cancel:${loan.loan_id || loan.id}`, () =>
      getSharedApi().cancelLibraryRequest(loan.loan_id || loan.id), 'Library request cancelled.');
  };

  const search = (event) => {
    event.preventDefault();
    setQuery(queryInput.trim());
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
      <header className="shared-page-header">
        <div><h2><Library size={20} /> Digital Library</h2><p>Catalogue availability and borrowing status from the library service.</p></div>
        {isAdmin && <AdminBookActions departments={departments} role={role} onComplete={retry} showToast={showToast} />}
      </header>

      <form onSubmit={search} style={{ display: 'grid', gridTemplateColumns: 'minmax(180px, 1fr) auto auto', gap: '8px' }}>
        <input className="form-input" type="search" value={queryInput} onChange={(event) => setQueryInput(event.target.value)} placeholder="Search title, author, or ISBN" aria-label="Search library catalogue" />
        <select className="form-input" aria-label="Filter by category" value={category} onChange={(event) => setCategory(event.target.value)}>
          <option value="ALL">All categories</option>{categories.map((item) => <option key={item} value={item}>{item}</option>)}
        </select>
        <button type="submit" className="btn btn-primary"><Search size={16} /> Search</button>
        <label style={{ gridColumn: '1 / -1' }}><input type="checkbox" checked={availableOnly} onChange={(event) => setAvailableOnly(event.target.checked)} /> Available copies only</label>
      </form>

      {loading ? <div className="card" role="status">Loading library catalogue...</div>
        : error ? <div className="card" role="alert" style={{ color: '#b91c1c' }}>{error.message} <button type="button" className="btn btn-sm btn-secondary" onClick={retry}>Retry</button></div>
          : !filteredBooks.length ? <div className="card" role="status">No books are available for this search.</div>
            : <div className="grid-2">
              {filteredBooks.map((book) => {
                const requested = activeRequests.has(book.id);
                const available = Number(book.available_copies) > 0;
                return <article className="card" key={book.id} style={{ display: 'flex', gap: '14px' }}>
                  <PrivateBookCover path={book.cover_path} title={book.title} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <h3>{book.title}</h3>
                    <p style={{ color: '#64748b', marginTop: '3px' }}>{book.author}</p>
                    {book.isbn && <p style={{ fontSize: '12px', marginTop: '5px' }}>ISBN: {book.isbn}</p>}
                    <p style={{ fontSize: '12px', color: '#64748b', marginTop: '5px' }}>{book.publisher || 'Publisher not listed'}{book.category ? ` · ${book.category}` : ''}</p>
                    <p style={{ fontSize: '12px', marginTop: '8px' }}>{available ? `${book.available_copies} available of ${book.total_copies}` : 'Currently unavailable'}</p>
                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '12px' }}>
                      <button type="button" className="btn btn-sm btn-secondary" onClick={() => setDetailsBook(book)}>Details</button>
                      {roleCanBorrow(role) && <button type="button" className="btn btn-sm btn-primary" disabled={!available || requested || savingAction === `request:${book.id}`} onClick={() => requestBook(book)}>
                        {requested ? 'Request pending / issued' : savingAction === `request:${book.id}` ? 'Submitting...' : 'Request book'}
                      </button>}
                    </div>
                  </div>
                </article>;
              })}
            </div>}

      {roleCanBorrow(role) && <BorrowerLoans loans={loans} loading={loading} onCancel={cancelRequest} savingAction={savingAction} />}
      {isAdmin && <LibraryManagement role={role} books={data?.adminBooks || EMPTY_LIST} copies={copies} loans={managedLoans} status={adminStatus} onStatusChange={setAdminStatus} onComplete={retry} runAction={runAction} />}

      {detailsBook && <div className="modal-overlay" onClick={() => setDetailsBook(null)}>
        <section className="modal-content" onClick={(event) => event.stopPropagation()}>
          <header className="modal-header"><h3>{detailsBook.title}</h3><button type="button" aria-label="Close details" onClick={() => setDetailsBook(null)}>×</button></header>
          <div className="modal-body">
            <p><strong>Author:</strong> {detailsBook.author}</p>
            <p><strong>ISBN:</strong> {detailsBook.isbn || 'Not listed'}</p>
            <p><strong>Publisher:</strong> {detailsBook.publisher || 'Not listed'}</p>
            <p><strong>Category:</strong> {detailsBook.category || 'Not categorized'}</p>
            {detailsBook.edition && <p><strong>Edition:</strong> {detailsBook.edition}</p>}
            <p><strong>Copies:</strong> {detailsBook.available_copies} available / {detailsBook.total_copies} total</p>
            <p style={{ whiteSpace: 'pre-wrap', marginTop: '12px' }}>{detailsBook.description || 'No description provided.'}</p>
          </div>
        </section>
      </div>}
    </div>
  );
}

function PrivateBookCover({ path, title }) {
  const [url, setUrl] = useState('');
  const [error, setError] = useState(null);
  React.useEffect(() => {
    let active = true;
    setUrl('');
    setError(null);
    if (!path) return () => { active = false; };
    getSharedApi().createSignedUrl('library-covers', path)
      .then((signedUrl) => { if (active) setUrl(signedUrl); })
      .catch((signError) => { if (active) setError(signError); });
    return () => { active = false; };
  }, [path]);
  return <div>
    <div style={{ width: '92px', minWidth: '92px', height: '126px', background: '#f1f5f9', borderRadius: '8px', display: 'grid', placeItems: 'center', overflow: 'hidden' }}>
      {url ? <img src={url} alt={`${title} cover`} onError={() => setError(new Error('The signed cover image could not be loaded.'))} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
        : <BookOpen size={28} color="#94a3b8" aria-label="No cover available" />}
    </div>
    {error && <small role="alert" style={{ display: 'block', maxWidth: '110px', color: '#b91c1c' }}>Cover unavailable: {error.message}</small>}
  </div>;
}

function BorrowerLoans({ loans, loading, onCancel, savingAction }) {
  return <section className="card">
    <div className="card-header"><h3 className="card-title">My library requests and loans</h3></div>
    {loading && !loans.length ? <p role="status">Loading loan history...</p>
      : !loans.length ? <p role="status">No library requests or loans are recorded.</p>
        : loans.map((loan) => <article key={loan.loan_id} style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', borderTop: '1px solid #e2e8f0', padding: '12px 0' }}>
          <div>
            <strong>{loan.title}</strong><p style={{ color: '#64748b', fontSize: '12px' }}>{loan.author}</p>
            <small>{loan.status} · Requested {formatInstitutionalDateTime(loan.requested_at)}</small>
            {loan.issued_at && <div><small>Issued {formatInstitutionalDateTime(loan.issued_at)}</small></div>}
            {loan.due_at && <div><small>Due {formatInstitutionalDateTime(loan.due_at)}{loan.is_overdue ? ' · OVERDUE' : ''}</small></div>}
            {loan.returned_at && <div><small>Returned {formatInstitutionalDateTime(loan.returned_at)}</small></div>}
            {loan.rejection_reason && <p role="status" style={{ color: '#b91c1c' }}>Reason: {loan.rejection_reason}</p>}
          </div>
          {loan.status === 'REQUESTED' && <button type="button" className="btn btn-sm btn-secondary" disabled={savingAction === `cancel:${loan.loan_id}`} onClick={() => onCancel(loan)}>Cancel request</button>}
        </article>)}
  </section>;
}

function AdminBookActions({ departments, role, onComplete, showToast }) {
  const [showAddBook, setShowAddBook] = useState(false);
  const [showAddCopy, setShowAddCopy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [book, setBook] = useState({ title: '', author: '', isbn: '', publisher: '', edition: '', publicationYear: '', category: '', description: '', departmentId: '' });
  const [copy, setCopy] = useState({ bookId: '', accessionNumber: '', shelfLocation: '' });
  const [books, setBooks] = useState(EMPTY_LIST);
  const openAddCopy = async () => {
    try {
      setBooks(await getSharedApi().getLibraryBooksForAdmin(role));
      setShowAddCopy(true);
    } catch (error) {
      showToast(error.message || 'Unable to load books for copy registration.', 'error');
    }
  };
  const addBook = async (event) => {
    event.preventDefault();
    setSaving(true);
    try {
      await getSharedApi().addLibraryBook(role, book);
      showToast('Book added to the library catalogue.');
      setShowAddBook(false);
      onComplete();
    } catch (error) {
      showToast(error.message || 'Unable to add book.', 'error');
    } finally {
      setSaving(false);
    }
  };
  const addCopy = async (event) => {
    event.preventDefault();
    setSaving(true);
    try {
      await getSharedApi().addLibraryBookCopy(role, copy.bookId, copy);
      showToast('Book copy added.');
      setShowAddCopy(false);
      onComplete();
    } catch (error) {
      showToast(error.message || 'Unable to add book copy.', 'error');
    } finally {
      setSaving(false);
    }
  };
  return <>
    <button type="button" className="btn btn-sm btn-secondary" onClick={() => setShowAddBook(true)}><Plus size={14} /> Add book</button>
    <button type="button" className="btn btn-sm btn-secondary" onClick={openAddCopy}><PackagePlus size={14} /> Add copy</button>
    {showAddBook && <div className="modal-overlay" onClick={() => !saving && setShowAddBook(false)}><section className="modal-content" onClick={(event) => event.stopPropagation()}>
      <header className="modal-header"><h3>Add library book</h3></header>
      <form className="modal-body" onSubmit={addBook}>
        <TextField label="Title" value={book.title} required onChange={(value) => setBook({ ...book, title: value })} />
        <TextField label="Author" value={book.author} required onChange={(value) => setBook({ ...book, author: value })} />
        <TextField label="ISBN" value={book.isbn} onChange={(value) => setBook({ ...book, isbn: value })} />
        <TextField label="Publisher" value={book.publisher} onChange={(value) => setBook({ ...book, publisher: value })} />
        <TextField label="Edition" value={book.edition} onChange={(value) => setBook({ ...book, edition: value })} />
        <TextField label="Publication year" type="number" value={book.publicationYear} onChange={(value) => setBook({ ...book, publicationYear: value })} />
        <TextField label="Category" value={book.category} onChange={(value) => setBook({ ...book, category: value })} />
        <label className="form-label">Department<select className="form-input" value={book.departmentId} onChange={(event) => setBook({ ...book, departmentId: event.target.value })}><option value="">All departments</option>{departments.map((item) => <option key={item.id} value={item.id}>{item.code} — {item.name}</option>)}</select></label>
        <label className="form-label">Description<textarea className="form-input" value={book.description} onChange={(event) => setBook({ ...book, description: event.target.value })} /></label>
        <div className="modal-footer"><button type="button" className="btn btn-secondary" onClick={() => setShowAddBook(false)}>Cancel</button><button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Saving...' : 'Add book'}</button></div>
      </form>
    </section></div>}
    {showAddCopy && <div className="modal-overlay" onClick={() => !saving && setShowAddCopy(false)}><section className="modal-content" onClick={(event) => event.stopPropagation()}>
      <header className="modal-header"><h3>Add library copy</h3></header>
      <form className="modal-body" onSubmit={addCopy}>
        <label className="form-label">Book<select className="form-input" required value={copy.bookId} onChange={(event) => setCopy({ ...copy, bookId: event.target.value })}><option value="">Select a book</option>{books.map((item) => <option key={item.id} value={item.id}>{item.title} — {item.author}</option>)}</select></label>
        <TextField label="Accession number" value={copy.accessionNumber} required onChange={(value) => setCopy({ ...copy, accessionNumber: value })} />
        <TextField label="Shelf location" value={copy.shelfLocation} onChange={(value) => setCopy({ ...copy, shelfLocation: value })} />
        <div className="modal-footer"><button type="button" className="btn btn-secondary" onClick={() => setShowAddCopy(false)}>Cancel</button><button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Saving...' : 'Add copy'}</button></div>
      </form>
    </section></div>}
  </>;
}

function LibraryManagement({ role, books, copies, loans, status, onStatusChange, onComplete, runAction }) {
  const [days, setDays] = useState('14');
  const [selectedCopies, setSelectedCopies] = useState({});
  const availableCopies = copies.filter((copy) => copy.status === 'AVAILABLE');
  const bookById = new Map(books.map((book) => [book.id, book]));
  return <section className="card">
    <div className="card-header" style={{ display: 'flex', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap' }}>
      <h3 className="card-title">Library management</h3>
      <select className="form-input" aria-label="Filter library requests by status" value={status} onChange={(event) => onStatusChange(event.target.value)}>
        <option value="ALL">All loan statuses</option>{LIBRARY_LOAN_STATUSES.map((item) => <option key={item}>{item}</option>)}
      </select>
    </div>
    {books.length > 0 && <div style={{ marginBottom: '18px' }}>
      <h4>Catalogue administration</h4>
      {books.map((book) => <AdminBookRow key={book.id} role={role} book={book} onComplete={onComplete} />)}
    </div>}
    <div style={{ marginBottom: '18px' }}>
      <h4>Copy inventory</h4>
      {!copies.length ? <p role="status">No copy records are available.</p>
        : copies.map((copy) => <div key={copy.id} style={{ display: 'flex', justifyContent: 'space-between', gap: '10px', borderTop: '1px solid #f1f5f9', padding: '8px 0', fontSize: '13px' }}>
          <span>{copy.accession_number} · {bookById.get(copy.book_id)?.title || 'Book title unavailable'}{copy.shelf_location ? ` · ${copy.shelf_location}` : ''}</span>
          <strong>{copy.status}</strong>
        </div>)}
      <small style={{ color: '#64748b' }}>Copy status is shown from the database. No status-changing operation is available in this client.</small>
    </div>
    <h4>Requests and loans</h4>
    {!loans.length ? <p role="status" style={{ marginTop: '10px' }}>No loans match this filter.</p>
      : loans.map((loan) => {
        const loanId = loan.loan_id;
        const compatibleCopies = availableCopies.filter((copy) => copy.book_id === loan.book_id);
        const copyId = selectedCopies[loanId] || compatibleCopies[0]?.id || '';
        return <article key={loanId} style={{ borderTop: '1px solid #e2e8f0', marginTop: '10px', padding: '12px 0' }}>
          <div><strong>{loan.title}</strong><p style={{ color: '#64748b', fontSize: '12px' }}>{loan.borrower_name} · {loan.borrower_role} · {loan.status}{loan.is_overdue ? ' · OVERDUE' : ''}</p></div>
          {loan.status === 'REQUESTED' && <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '8px' }}>
            <select className="form-input" aria-label={`Available copy for ${loan.title}`} value={copyId} onChange={(event) => setSelectedCopies({ ...selectedCopies, [loanId]: event.target.value })}>
              <option value="">Select available copy</option>{compatibleCopies.map((copy) => <option key={copy.id} value={copy.id}>{copy.accession_number}</option>)}
            </select>
            <input className="form-input" aria-label="Loan days" type="number" min="1" max="90" value={days} onChange={(event) => setDays(event.target.value)} />
            <button type="button" className="btn btn-sm btn-primary" disabled={!copyId} onClick={() => runAction(`issue:${loanId}`, () => getSharedApi().issueLibraryBook(role, loanId, copyId, days), 'Book issued.')}>
              <Check size={14} /> Issue
            </button>
            <button type="button" className="btn btn-sm btn-secondary" onClick={() => {
              const reason = window.prompt('Reason for rejecting the request:');
              if (reason === null) return;
              runAction(`reject:${loanId}`, () => getSharedApi().rejectLibraryRequest(role, loanId, reason), 'Library request rejected.');
            }}><X size={14} /> Reject</button>
          </div>}
          {loan.status === 'ISSUED' && <div style={{ display: 'flex', gap: '8px', alignItems: 'center', marginTop: '8px' }}>
            <small>Due {formatInstitutionalDateTime(loan.due_at)}</small>
            <button type="button" className="btn btn-sm btn-secondary" onClick={() => runAction(`return:${loanId}`, () => getSharedApi().returnLibraryBook(role, loanId), 'Book return recorded.')}><RotateCcw size={14} /> Return</button>
          </div>}
        </article>;
      })}
  </section>;
}

function AdminBookRow({ role, book, onComplete }) {
  const { showToast } = useNotification();
  const [coverFile, setCoverFile] = useState(null);
  const [saving, setSaving] = useState(false);
  const uploadCover = async () => {
    if (!coverFile) return;
    setSaving(true);
    try {
      await getSharedApi().uploadLibraryCover(role, book.id, coverFile);
      setCoverFile(null);
      showToast('Book cover updated.');
      onComplete();
    } catch (error) {
      showToast(error.message || 'Book cover update failed.', 'error');
    } finally {
      setSaving(false);
    }
  };
  return <div style={{ display: 'flex', justifyContent: 'space-between', gap: '10px', alignItems: 'center', borderTop: '1px solid #f1f5f9', padding: '8px 0', flexWrap: 'wrap' }}>
    <span>{book.title} · {book.is_active ? 'Active' : 'Inactive'}</span>
    <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
      <label className="btn btn-sm btn-secondary"><Image size={14} /> Cover<input type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(event) => setCoverFile(event.target.files?.[0] || null)} /></label>
      <button type="button" className="btn btn-sm btn-secondary" disabled={!coverFile || saving} onClick={uploadCover}>{saving ? 'Uploading...' : 'Upload'}</button>
    </div>
  </div>;
}

function TextField({ label, type = 'text', value, onChange, required = false }) {
  return <label className="form-label">{label}<input className="form-input" type={type} required={required} value={value} onChange={(event) => onChange(event.target.value)} /></label>;
}
