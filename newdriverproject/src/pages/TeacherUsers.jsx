import React, { useEffect, useMemo, useState } from 'react';
import TeacherSideMenu from '../components/TeacherSideMenu';
import '../styles/TeacherUsers.css';
import { notify } from '../utils/alerts';

function StatBox({ label, value }) {
  return (
    <div className="tu-stat-box">
      <span>{label}</span>
      <b>{value}</b>
    </div>
  );
}

function StudentCard({ student, onDeleted }) {
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    let ignore = false;
    (async () => {
      try {
        const r = await fetch(`http://localhost:3001/api/lessons/stats/${student.user_id}`);
        const data = await r.json();
        if (!ignore) setStats(data);
      } catch {
        /* ignore */
      } finally {
        if (!ignore) setLoading(false);
      }
    })();
    return () => { ignore = true; };
  }, [student.user_id]);

  const handleDelete = async () => {
    const ok = await notify.confirm(
      `למחוק את ${student.name}?`,
      'כל השיעורים, התשלומים והחשבוניות המשויכים ימחקו. לא ניתן לשחזר.'
    );
    if (!ok) return;

    try {
      setDeleting(true);
      const res = await fetch(`http://localhost:3001/api/users/${student.user_id}`, {
        method: 'DELETE'
      });
      const txt = await res.text();
      if (res.ok) {
        notify.success('התלמיד נמחק', 'הפעולה הושלמה');
        onDeleted?.(student.user_id);
      } else {
        notify.error(txt || 'מחיקה נכשלה');
      }
    } catch {
      notify.error('שגיאה במחיקה');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="tu-student-card">
      <div className="tu-card-header">
        <div>
          <h4 className="tu-student-name">{student.name}</h4>
          <div className="tu-student-sub">{student.email} • {student.phone || ''}</div>
        </div>
        <button className="tu-danger" onClick={handleDelete} disabled={deleting}>
          {deleting ? 'מוחק…' : 'מחק תלמיד'}
        </button>
      </div>

      {loading ? (
        <div className="tu-loading">טוען סטטיסטיקה…</div>
      ) : stats ? (
        <div className="tu-stats-grid">
          <StatBox label="נלמדו בפועל" value={stats.learned_lessons} />
          <StatBox label="בוטלו ע״י תלמיד" value={stats.cancelled_by_student} />
          <StatBox label="בוטלו ע״י מורה" value={stats.cancelled_by_teacher} />
          <StatBox label="מתוכננים לעתיד" value={stats.future_lessons} />
          <StatBox label="נלמדו ושולמו" value={stats.learned_paid} />
          <StatBox label="נלמדו ולא שולמו" value={stats.learned_unpaid} />
          <StatBox label="סה״כ שעות לימוד" value={stats.total_hours} />
          <StatBox label="סה״כ כסף ששולם" value={`${Number(stats.total_paid || 0).toFixed(2)} ₪`} />
        </div>
      ) : (
        <div className="tu-error">לא נמצאו נתוני סטטיסטיקה</div>
      )}
    </div>
  );
}

export default function TeacherUsers() {
  const [query, setQuery] = useState('');
  const [typing, setTyping] = useState('');
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);

  // debounce כתיבה
  useEffect(() => {
    const id = setTimeout(() => setQuery(typing), 300);
    return () => clearTimeout(id);
  }, [typing]);

  useEffect(() => {
    let ignore = false;
    (async () => {
      setLoading(true);
      try {
        const url = new URL('http://localhost:3001/api/users/search');
        if (query.trim()) url.searchParams.set('name', query.trim());
        const res = await fetch(url.toString());
        const data = await res.json();
        if (!ignore) setResults(Array.isArray(data) ? data : []);
      } catch {
        if (!ignore) setResults([]);
      } finally {
        if (!ignore) setLoading(false);
      }
    })();
    return () => { ignore = true; };
  }, [query]);

  const handleDeleted = (userId) => {
    setResults((prev) => prev.filter((u) => u.user_id !== userId));
  };

  return (
    <div className="teacher-users-page">
      <TeacherSideMenu />

      <div className="tu-content">
        <h2>ניהול משתמשים</h2>

        <div className="tu-search">
          <label>חיפוש תלמיד לפי שם או אימייל</label>
          <input
            type="text"
            placeholder=""
            value={typing}
            onChange={(e) => setTyping(e.target.value)}
          />
        </div>

        {loading ? (
          <div className="tu-loading big">מחפש…</div>
        ) : results.length === 0 ? (
          <div className="tu-empty">
            {query.trim() ? 'לא נמצאו תלמידים מתאימים' : 'הקלד שם תלמיד כדי להתחיל'}
          </div>
        ) : (
          <div className="tu-list">
            {results.map((stu) => (
              <StudentCard key={stu.user_id} student={stu} onDeleted={handleDeleted} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
