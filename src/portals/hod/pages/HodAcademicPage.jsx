import React, { useState } from 'react';
import { getHodApi } from '../../../api/hod';
import { useAuth } from '../../../context/AuthContext';
import { useHodRequest } from '../useHodRequest';
import { HodEmpty, HodError, HodHeader, HodLoading } from './HodPageStates';

const COMPONENT_TYPES = ['THEORY', 'PRACTICAL', 'TUTORIAL'];

export function HodAcademicPage() {
  const { account } = useAuth();
  const departmentId = account?.department_id;
  const [busy, setBusy] = useState('');
  const [actionError, setActionError] = useState('');
  const [divisionForm, setDivisionForm] = useState({ semesterId: '', termId: '', code: '', name: '', capacity: '' });
  const [subjectForm, setSubjectForm] = useState({ semesterId: '', code: '', name: '', description: '', isElective: false });
  const [componentForm, setComponentForm] = useState({ subjectId: '', componentType: 'THEORY', credits: '0', weeklyHours: '' });
  const [offeringForm, setOfferingForm] = useState({ componentId: '', divisionId: '' });
  const { data, error, loading, retry } = useHodRequest(async () => {
    const api = getHodApi();
    const [catalogue, subjects] = await Promise.all([
      api.getAcademicCatalogue(departmentId),
      api.getDepartmentSubjects(),
    ]);
    return { catalogue, subjects };
  }, `hod-academics:${departmentId}`);

  const runMutation = async (operation, fields) => {
    setActionError('');
    setBusy(operation);
    try {
      const api = getHodApi();
      if (operation === 'division') await api.createClassDivision(fields);
      if (operation === 'subject') await api.createSubject(fields);
      if (operation === 'component') await api.createSubjectComponent(fields);
      if (operation === 'offering') await api.createSubjectOffering(fields.componentId, fields.divisionId);
      retry();
    } catch (requestError) {
      setActionError(requestError.message || 'The academic setup request failed.');
    } finally {
      setBusy('');
    }
  };

  if (loading && !data) return <HodLoading label="Loading department academic catalogue..." />;
  if (error && !data) return <HodError error={error} retry={retry} />;

  const catalogue = data?.catalogue;
  const eligibleTerms = (catalogue?.terms || []).filter((term) => ['PLANNED', 'SELECTION_OPEN', 'ACTIVE'].includes(term.status));
  const subjects = data?.subjects || [];
  const activeDivisions = (catalogue?.divisions || []).filter((division) => (
    division.is_active && ['PLANNED', 'SELECTION_OPEN', 'ACTIVE'].includes(division.term?.status)
  ));
  const currentSubject = subjects.find((subject) => subject.subject_id === componentForm.subjectId);
  const components = subjects.flatMap((subject) => subject.components
    .filter((component) => subject.is_active && component.is_active)
    .map((component) => ({ ...subject, ...component })));
  const offeringComponents = components.filter((component) => {
    const division = activeDivisions.find((candidate) => candidate.id === offeringForm.divisionId);
    return !division || component.program_semester_id === division.program_semester_id;
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
      <HodHeader title="Department academic setup" description="Departments, programs and semesters are read from RLS-protected tables. Mutations use the database's HOD RPCs." />
      {error && <HodError error={error} retry={retry} />}
      {actionError && <div role="alert" className="alert alert-danger">{actionError}</div>}
      <section className="card">
        <HodHeader title="Create class division" description="The RPC permits PLANNED, SELECTION_OPEN and ACTIVE terms and validates division capacity." />
        {!catalogue?.programs?.length || !catalogue?.semesters?.length || !eligibleTerms.length
          ? <HodEmpty>Programs, semesters and an eligible academic term must be configured before a division can be created.</HodEmpty>
          : <form onSubmit={(event) => {
            event.preventDefault();
            runMutation('division', {
              programSemesterId: divisionForm.semesterId,
              termId: divisionForm.termId,
              divisionCode: divisionForm.code.trim(),
              displayName: divisionForm.name.trim(),
              capacity: divisionForm.capacity,
            });
          }} style={formGrid}>
            <label>Program semester
              <select className="form-select" required value={divisionForm.semesterId} onChange={(event) => setDivisionForm({ ...divisionForm, semesterId: event.target.value })}>
                <option value="">Select a semester</option>
                {catalogue.semesters.map((semester) => <option key={semester.id} value={semester.id}>{programSemesterLabel(catalogue, semester)}</option>)}
              </select>
            </label>
            <label>Academic term
              <select className="form-select" required value={divisionForm.termId} onChange={(event) => setDivisionForm({ ...divisionForm, termId: event.target.value })}>
                <option value="">Select a term</option>
                {eligibleTerms.map((term) => <option key={term.id} value={term.id}>{term.academic_year?.name} · {term.name} ({term.status})</option>)}
              </select>
            </label>
            <label>Division code<input className="form-input" required maxLength={20} value={divisionForm.code} onChange={(event) => setDivisionForm({ ...divisionForm, code: event.target.value })} /></label>
            <label>Display name<input className="form-input" required maxLength={100} value={divisionForm.name} onChange={(event) => setDivisionForm({ ...divisionForm, name: event.target.value })} /></label>
            <label>Capacity (optional)<input className="form-input" type="number" min="1" step="1" value={divisionForm.capacity} onChange={(event) => setDivisionForm({ ...divisionForm, capacity: event.target.value })} /></label>
            <button type="submit" className="btn btn-primary" disabled={Boolean(busy)}>Create division</button>
          </form>}
        {!!catalogue?.divisions?.length && <RecordList title="Configured divisions" items={catalogue.divisions} getKey={(item) => item.id} render={(item) => `${programSemesterLabel(catalogue, item.semester)} · ${item.display_name} (${item.division_code}) · ${item.term?.name || 'Unknown term'} · ${item.is_active ? 'Active' : 'Inactive'}`} />}
      </section>
      <section className="card">
        <HodHeader title="Create subject" description="Subjects are related to a program semester, not an individual component." />
        {!catalogue?.semesters?.length ? <HodEmpty>No department program semesters are available.</HodEmpty>
          : <form onSubmit={(event) => {
            event.preventDefault();
            runMutation('subject', {
              programSemesterId: subjectForm.semesterId,
              subjectCode: subjectForm.code.trim(),
              subjectName: subjectForm.name.trim(),
              description: subjectForm.description.trim(),
              isElective: subjectForm.isElective,
            });
          }} style={formGrid}>
            <label>Program semester
              <select className="form-select" required value={subjectForm.semesterId} onChange={(event) => setSubjectForm({ ...subjectForm, semesterId: event.target.value })}>
                <option value="">Select a semester</option>
                {catalogue.semesters.map((semester) => <option key={semester.id} value={semester.id}>{programSemesterLabel(catalogue, semester)}</option>)}
              </select>
            </label>
            <label>Subject code<input className="form-input" required maxLength={50} value={subjectForm.code} onChange={(event) => setSubjectForm({ ...subjectForm, code: event.target.value })} /></label>
            <label>Subject name<input className="form-input" required maxLength={200} value={subjectForm.name} onChange={(event) => setSubjectForm({ ...subjectForm, name: event.target.value })} /></label>
            <label>Description<textarea className="form-textarea" maxLength={5000} value={subjectForm.description} onChange={(event) => setSubjectForm({ ...subjectForm, description: event.target.value })} /></label>
            <label style={{ display: 'flex', gap: '8px', alignItems: 'center' }}><input type="checkbox" checked={subjectForm.isElective} onChange={(event) => setSubjectForm({ ...subjectForm, isElective: event.target.checked })} />Elective subject</label>
            <button type="submit" className="btn btn-primary" disabled={Boolean(busy)}>Create subject</button>
          </form>}
        {!subjects.length ? <HodEmpty>No subjects are configured for this department.</HodEmpty>
          : <RecordList title="Department subjects" items={subjects} getKey={(item) => item.subject_id} render={(item) => `${item.subject_code} · ${item.subject_name} · ${item.program} · Semester ${item.semester} · ${item.is_elective ? 'Elective' : 'Core'} · ${item.is_active ? 'Active' : 'Inactive'}`} />}
      </section>
      <section className="card">
        <HodHeader title="Add subject component" description="Component types follow the database enum: THEORY, PRACTICAL or TUTORIAL." />
        {!subjects.length ? <HodEmpty>Create a subject before adding components.</HodEmpty>
          : <form onSubmit={(event) => {
            event.preventDefault();
            runMutation('component', {
              subjectId: componentForm.subjectId,
              componentType: componentForm.componentType,
              credits: componentForm.credits,
              weeklyHours: componentForm.weeklyHours,
            });
          }} style={formGrid}>
            <label>Subject
              <select className="form-select" required value={componentForm.subjectId} onChange={(event) => setComponentForm({ ...componentForm, subjectId: event.target.value })}>
                <option value="">Select a subject</option>
                {subjects.map((subject) => <option key={subject.subject_id} value={subject.subject_id}>{subject.subject_code} · {subject.subject_name}</option>)}
              </select>
            </label>
            <label>Component type<select className="form-select" value={componentForm.componentType} onChange={(event) => setComponentForm({ ...componentForm, componentType: event.target.value })}>{COMPONENT_TYPES.map((type) => <option key={type} value={type}>{type}</option>)}</select></label>
            <label>Credits<input className="form-input" type="number" min="0" step="0.01" value={componentForm.credits} onChange={(event) => setComponentForm({ ...componentForm, credits: event.target.value })} /></label>
            <label>Weekly hours (optional)<input className="form-input" type="number" min="0" step="0.25" value={componentForm.weeklyHours} onChange={(event) => setComponentForm({ ...componentForm, weeklyHours: event.target.value })} /></label>
            <button type="submit" className="btn btn-primary" disabled={Boolean(busy) || !componentForm.subjectId}>Add component</button>
          </form>}
        {currentSubject && <p style={{ color: '#64748b', marginTop: '10px' }}>Selected: {currentSubject.subject_code} · {currentSubject.subject_name}</p>}
      </section>
      <section className="card">
        <HodHeader title="Create subject offering" description="Offerings can only be created for a compatible class division and term; the RPC validates the relationship." />
        {!components.length || !activeDivisions.length ? <HodEmpty>Active subject components and class divisions in an eligible term are required before offerings can be created.</HodEmpty>
          : <form onSubmit={(event) => {
            event.preventDefault();
            runMutation('offering', offeringForm);
          }} style={formGrid}>
            <label>Subject component
              <select className="form-select" required value={offeringForm.componentId} onChange={(event) => setOfferingForm({ ...offeringForm, componentId: event.target.value })}>
                <option value="">Select a component</option>
                {offeringComponents.map((item) => <option key={item.component_id} value={item.component_id}>{item.subject_code} · {item.component_type} · Semester {item.semester}</option>)}
              </select>
            </label>
            <label>Class division
              <select className="form-select" required value={offeringForm.divisionId} onChange={(event) => setOfferingForm({ ...offeringForm, divisionId: event.target.value, componentId: '' })}>
                <option value="">Select a division</option>
                {activeDivisions.map((item) => <option key={item.id} value={item.id}>{programSemesterLabel(catalogue, item.semester)} · {item.display_name} · {item.term?.name || 'Term'}</option>)}
              </select>
            </label>
            <button type="submit" className="btn btn-primary" disabled={Boolean(busy) || !offeringForm.componentId || !offeringForm.divisionId}>Create offering</button>
          </form>}
      </section>
    </div>
  );
}

const formGrid = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '10px', marginTop: '12px', alignItems: 'end' };

function programSemesterLabel(catalogue, semester) {
  const program = catalogue.programs.find((item) => item.id === semester?.program_id);
  return `${program?.name || 'Program'} · Semester ${semester?.semester_number ?? '?'}`;
}

function RecordList({ title, items, getKey, render }) {
  return <div style={{ marginTop: '14px' }}>
    <strong>{title}</strong>
    {!items.length ? <HodEmpty>No records are available.</HodEmpty>
      : <ul style={{ marginTop: '8px', paddingLeft: '20px' }}>{items.map((item) => <li key={getKey(item)} style={{ padding: '4px 0' }}>{render(item)}</li>)}</ul>}
  </div>;
}
