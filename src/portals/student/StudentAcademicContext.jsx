import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { getStudentApi } from '../../api/student';
import { getCurrentEnrollment } from '../../lib/studentCore';

const StudentAcademicContext = createContext(null);

export function StudentAcademicProvider({ children }) {
  const [enrollments, setEnrollments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    getStudentApi().getMyEnrollments()
      .then((records) => {
        if (active) setEnrollments(records);
      })
      .catch((requestError) => {
        if (active) setError(requestError);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [revision]);

  const value = useMemo(() => ({
    enrollments,
    currentEnrollment: getCurrentEnrollment(enrollments),
    loading,
    error,
    refresh: () => setRevision((value) => value + 1),
  }), [enrollments, loading, error]);

  return (
    <StudentAcademicContext.Provider value={value}>
      {children}
    </StudentAcademicContext.Provider>
  );
}

export function useStudentAcademic() {
  const context = useContext(StudentAcademicContext);
  if (!context) throw new Error('StudentAcademicProvider is required.');
  return context;
}
