import React, { useState } from 'react';
import { getHodApi } from '../../../api/hod';
import { useAuth } from '../../../context/AuthContext';
import { useHodRequest } from '../useHodRequest';
import { HodEmpty, HodError, HodHeader, HodLoading } from './HodPageStates';
import { loadRosterSafely } from '../../../lib/rosterSecurity';

export function HodMonitoringPage() {
  const { account } = useAuth();
  const [termId, setTermId] = useState('');
  const [offeringId, setOfferingId] = useState('');
  const [report, setReport] = useState(null);
  const [reportError, setReportError] = useState('');
  const [busy, setBusy] = useState('');
  const { data, error, loading, retry } = useHodRequest(async () => {
    const api = getHodApi();
    const catalogue = await api.getAcademicCatalogue(account?.department_id);
    const selectedTermId = termId || catalogue.terms.find((term) => term.status === 'ACTIVE')?.id
      || catalogue.terms.find((term) => term.status === 'SELECTION_OPEN')?.id || '';
    const offerings = selectedTermId ? await api.getDepartmentOfferings(selectedTermId) : [];
    const selectedOfferingId = offerings.some((item) => item.offering_id === offeringId)
      ? offeringId
      : offerings[0]?.offering_id || '';
    if (!selectedOfferingId) return { catalogue, selectedTermId, offerings, selectedOfferingId, attendance: [], roster: [], assignments: [], tests: [], examinations: [] };
    const [attendance, rosterResult, assignments, tests, examinations] = await Promise.all([
      api.getOfferingAttendance(selectedOfferingId),
      loadRosterSafely((offeringId) => api.getOfferingStudents(offeringId), selectedOfferingId, 'offering'),
      api.getOfferingAssignments([selectedOfferingId]),
      api.getOfferingTests([selectedOfferingId]),
      api.getOfferingExaminations([selectedOfferingId]),
    ]);
    return { catalogue, selectedTermId, offerings, selectedOfferingId, attendance, roster: rosterResult.roster, rosterError: rosterResult.rosterError, assignments, tests, examinations };
  }, `hod-monitoring:${account?.department_id}:${termId}:${offeringId}`);

  const loadReport = async (type, id, operation) => {
    setBusy(`${type}:${id}`);
    setReportError('');
    try {
      const records = await operation(getHodApi());
      setReport({ type, id, records });
    } catch (requestError) {
      setReportError(requestError.message || 'The authorized monitoring request failed.');
      setReport(null);
    } finally {
      setBusy('');
    }
  };

  if (loading && !data) return <HodLoading label="Loading authorized department monitoring data..." />;
  if (error && !data) return <HodError error={error} retry={retry} />;

  const selectedOffering = data?.offerings?.find((item) => item.offering_id === (offeringId || data.selectedOfferingId));
  const reportKey = (type, id) => `${type}:${id}`;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
      <HodHeader title="Academic monitoring" description="Attendance, assignment summaries, test results and examination marks are fetched only through authorized reads." >
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
          <select className="form-select" value={termId || data?.selectedTermId || ''} onChange={(event) => {
            setTermId(event.target.value);
            setOfferingId('');
            setReport(null);
          }} aria-label="Academic term">
            <option value="">Select term</option>
            {(data?.catalogue?.terms || []).map((term) => <option key={term.id} value={term.id}>{term.academic_year?.name} · {term.name}</option>)}
          </select>
          <select className="form-select" value={offeringId || data?.selectedOfferingId || ''} onChange={(event) => {
            setOfferingId(event.target.value);
            setReport(null);
          }} aria-label="Subject offering">
            <option value="">Select offering</option>
            {(data?.offerings || []).map((item) => <option key={item.offering_id} value={item.offering_id}>{item.subject_code} · {item.component_type} · {item.division}</option>)}
          </select>
        </div>
      </HodHeader>
      {error && <HodError error={error} retry={retry} />}
      {reportError && <div role="alert" className="alert alert-danger">{reportError}</div>}
      {!data?.offerings?.length ? <HodEmpty>No department offerings are configured for this term.</HodEmpty>
        : <section className="card">
          <HodHeader title={selectedOffering ? `${selectedOffering.subject_code} · ${selectedOffering.subject_name}` : 'Offering details'} description={selectedOffering ? `${selectedOffering.component_type} · ${selectedOffering.program}, semester ${selectedOffering.semester} · ${selectedOffering.division}` : ''} />
          <h3 style={{ marginTop: '14px' }}>Finalized attendance summary</h3>
          {!data.attendance?.length ? <HodEmpty>No finalized attendance summary is available.</HodEmpty>
            : <div style={{ overflowX: 'auto', marginTop: '8px' }}>
              <table className="data-table">
                <thead><tr><th>Student</th><th>Roll number</th><th>Present</th><th>Absent</th><th>Late</th><th>Excused</th><th>Attendance</th></tr></thead>
                <tbody>{data.attendance.map((row) => <tr key={row.student_id}>
                  <td>{row.student_name}</td><td>{row.roll_number}</td><td>{row.present_sessions}</td><td>{row.absent_sessions}</td><td>{row.late_sessions}</td><td>{row.excused_sessions}</td><td>{row.attendance_percentage ?? '—'}%</td>
                </tr>)}</tbody>
              </table>
            </div>}
        </section>}
      {data?.offerings?.length > 0 && <section className="card">
        <HodHeader title="Offering-specific eligible roster" description="get_offering_students applies enrollment_matches_offering; elective eligibility is not inferred from the division roster." />
        {data.rosterError ? <div role="alert" className="alert alert-danger">{data.rosterError}</div>
        : !data.roster?.length ? <HodEmpty>No active or completed students are eligible for this specific offering.</HodEmpty>
          : <div style={{ overflowX: 'auto', marginTop: '10px' }}>
            <table className="data-table">
              <thead><tr><th>Roll number</th><th>Student</th><th>PRN</th><th>Admission type</th><th>Enrollment status</th></tr></thead>
              <tbody>{data.roster.map((student) => (
                <tr key={student.enrollment_id}>
                  <td>{student.roll_number || '—'}</td><td>{student.full_name}</td><td>{student.prn || '—'}</td><td>{student.admission_type || '—'}</td><td>{student.status}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>}
      </section>}
      {!!data?.assignments?.length && <section className="card">
        <HodHeader title="Assignments" description="Assignment metadata is read under RLS; submission summaries are returned by get_assignment_submissions." />
        {data.assignments.map((item) => (
          <article key={item.id} style={recordStyle}>
            <strong>{item.title}</strong>
            <p>{item.assignment_type} · {item.status} · Due {formatDate(item.due_at)} · Maximum {item.maximum_marks}</p>
            <button type="button" className="btn btn-sm btn-secondary" disabled={busy === reportKey('assignment', item.id)} onClick={() => loadReport('assignment', item.id, (api) => api.getAssignmentSubmissions(item.id))}>View submission summary</button>
          </article>
        ))}
      </section>}
      {!!data?.tests?.length && <section className="card">
        <HodHeader title="Online tests" description="Only test metadata and result RPC output are shown; question-bank data is not queried." />
        {data.tests.map((item) => (
          <article key={item.id} style={recordStyle}>
            <strong>{item.title}</strong>
            <p>{item.status} · Results {item.results_released ? 'released' : 'not released'}</p>
            <button type="button" className="btn btn-sm btn-secondary" disabled={busy === reportKey('test', item.id)} onClick={() => loadReport('test', item.id, (api) => api.getOnlineTestResults(item.id))}>View authorized test results</button>
          </article>
        ))}
      </section>}
      {!!data?.examinations?.length && <section className="card">
        <HodHeader title="Examinations" description="Examination marks are returned by get_examination_marks and are not calculated in the browser." />
        {data.examinations.map((item) => (
          <article key={item.id} style={recordStyle}>
            <strong>{item.title}</strong>
            <p>{item.exam_type} · {item.status} · {formatDate(item.exam_date)} · Maximum {item.maximum_marks}</p>
            <button type="button" className="btn btn-sm btn-secondary" disabled={busy === reportKey('exam', item.id)} onClick={() => loadReport('exam', item.id, (api) => api.getExaminationMarks(item.id))}>View authorized marks</button>
          </article>
        ))}
      </section>}
      {report && <ReportView report={report} />}
      {!data?.assignments?.length && !data?.tests?.length && !data?.examinations?.length && data?.offerings?.length > 0
        && <HodEmpty>No assignment, test or examination records are visible for this offering.</HodEmpty>}
    </div>
  );
}

function ReportView({ report }) {
  const rows = Array.isArray(report.records) ? report.records : [];
  let columns = [];
  if (report.type === 'assignment') {
    columns = [
      ['student_name', 'Student'], ['roll_number', 'Roll number'], ['status', 'Status'],
      ['attempt_count', 'Attempts'], ['submitted_at', 'Submitted'], ['marks_awarded', 'Marks'],
    ];
  } else if (report.type === 'test') {
    columns = [
      ['student_name', 'Student'], ['roll_number', 'Roll number'], ['attempt_number', 'Attempt'],
      ['status', 'Status'], ['submitted_at', 'Submitted'], ['marks_obtained', 'Marks'], ['percentage', 'Percentage'],
    ];
  } else {
    columns = [
      ['student_name', 'Student'], ['roll_number', 'Roll number'], ['marks_obtained', 'Marks'],
      ['maximum_marks', 'Maximum'], ['passing_marks', 'Passing'], ['is_absent', 'Absent'], ['result', 'Result'],
    ];
  }
  return <section className="card">
    <HodHeader title={report.type === 'assignment' ? 'Assignment submission summary' : report.type === 'test' ? 'Online test results' : 'Examination marks'} description="Values are rendered from the authorized backend response without score calculation." />
    {!rows.length ? <HodEmpty>No records were returned.</HodEmpty>
      : <div style={{ overflowX: 'auto', marginTop: '10px' }}><table className="data-table">
        <thead><tr>{columns.map(([, title]) => <th key={title}>{title}</th>)}</tr></thead>
        <tbody>{rows.map((row, index) => <tr key={row.submission_id || row.attempt_id || row.mark_id || index}>
          {columns.map(([key]) => <td key={key}>{row[key] ?? '—'}</td>)}
        </tr>)}</tbody>
      </table></div>}
  </section>;
}

const recordStyle = { borderBottom: '1px solid #e2e8f0', padding: '12px 0', display: 'grid', gap: '6px' };

function formatDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString();
}
