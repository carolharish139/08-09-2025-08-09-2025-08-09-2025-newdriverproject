// routes/users.js
const express = require('express');
const router = express.Router();
const db = require('../db');
const bcrypt = require('bcrypt');

/* =========================================================
   התחברות משתמש
   body: { idNumber, password }
   ========================================================= */
router.post('/login', (req, res) => {
  const { idNumber, password } = req.body;

  const query = 'SELECT * FROM users WHERE user_id = ?';
  db.query(query, [idNumber], async (err, results) => {
    if (err) {
      console.error(err);
      return res.status(500).send('שגיאה בשרת');
    }

    if (results.length === 0) {
      return res.status(401).send('תעודת זהות לא קיימת');
    }

    const user = results[0];
    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(401).send('סיסמה שגויה');
    }

    res.json({
      message: 'התחברת בהצלחה!',
      user: {
        idNumber: user.user_id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        birthDate: user.birth_date,
        address: user.address,
        role: user.role
      }
    });
  });
});

/* =========================================================
   קבלת כל המשתמשים
   ========================================================= */
router.get('/', (req, res) => {
  const query = 'SELECT * FROM users';
  db.query(query, (err, results) => {
    if (err) {
      console.error(err);
      return res.status(500).send('Error fetching users');
    }
    res.json(results);
  });
});

/* =========================================================
   חיפוש תלמידים לפי שם/אימייל (למורה)
   GET /api/users/search?name=<query>
   מחזיר רק role='student', עד 50 תוצאות
   ========================================================= */
router.get('/search', (req, res) => {
  const q = String(req.query.name || '').trim();
  const like = `%${q}%`;

  const sql = `
    SELECT user_id, name, email, phone, address, role
    FROM users
    WHERE role = 'student'
      AND (? = '' OR name LIKE ? OR email LIKE ?)
    ORDER BY name ASC
    LIMIT 50
  `;
  db.query(sql, [q, like, like], (err, rows) => {
    if (err) {
      console.error('users/search error:', err);
      return res.status(500).send('DB error');
    }
    res.json(rows || []);
  });
});

/* =========================================================
   הרשמת משתמש חדש (student)
   body: { idNumber, name, email, phone, password, birth_date, address }
   ========================================================= */
router.post('/register', async (req, res) => {
  const { idNumber, name, email, phone, password, birth_date, address } = req.body;

  const checkQuery = 'SELECT * FROM users WHERE email = ?';
  db.query(checkQuery, [email], async (err, results) => {
    if (err) {
      console.error(err);
      return res.status(500).send('Error checking email');
    }

    if (results.length > 0) {
      return res.status(400).send('כתובת המייל כבר קיימת במערכת');
    }

    try {
      const hashedPassword = await bcrypt.hash(password, 10);

      const insertQuery = `
        INSERT INTO users (user_id, name, email, phone, password, birth_date, address, role)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `;

      db.query(
        insertQuery,
        [idNumber, name, email, phone, hashedPassword, birth_date, address, 'student'],
        (err2) => {
          if (err2) {
            console.error(err2);
            return res.status(500).send('Error registering user');
          }
          res.status(201).send('המשתמש נוצר בהצלחה');
        }
      );
    } catch (errHash) {
      console.error(errHash);
      res.status(500).send('Error hashing password');
    }
  });
});

/* =========================================================
   שליפת משתמש לפי ID
   ========================================================= */
router.get('/:id', (req, res) => {
  const userId = req.params.id;

  const query = 'SELECT * FROM users WHERE user_id = ?';
  db.query(query, [userId], (err, results) => {
    if (err) {
      console.error('Error fetching user:', err);
      return res.status(500).json({ message: 'Error fetching user' });
    }

    if (results.length === 0) {
      return res.status(404).json({ message: 'User not found' });
    }

    const user = results[0];
    res.json({
      user_id: user.user_id,
      name: user.name,
      email: user.email,
      phone: user.phone,
      birth_date: user.birth_date,
      address: user.address,
      role: user.role
    });
  });
});

/* =========================================================
   עדכון פרטי משתמש לפי ID (פרופיל)
   ========================================================= */
router.put('/:id', (req, res) => {
  const userId = req.params.id;
  const { name, email, phone, birth_date, address } = req.body;

  const query = `
    UPDATE users 
    SET name = ?, email = ?, phone = ?, birth_date = ?, address = ?
    WHERE user_id = ?
  `;

  db.query(query, [name, email, phone, birth_date, address, userId], (err) => {
    if (err) {
      console.error('Error updating user:', err);
      return res.status(500).json({ message: 'Error updating user' });
    }

    res.json({ message: 'המשתמש עודכן בהצלחה' });
  });
});

/* =========================================================
   מחיקת תלמיד (כולל כל הישויות התלויות בו)
   DELETE /api/users/:userId
   * מוחק: פריטי חשבוניות, חשבוניות, תשלומים, שיעורים, ואז את המשתמש
   * מוחק רק אם role='student'
   ========================================================= */
router.delete('/:userId', (req, res) => {
  const userId = parseInt(req.params.userId, 10);
  if (!Number.isFinite(userId)) return res.status(400).send('userId לא חוקי');

  // נוודא שהמשתמש הוא תלמיד
  db.query(`SELECT role FROM users WHERE user_id=? LIMIT 1`, [userId], (e0, rows) => {
    if (e0) {
      console.error('delete user (role check) error:', e0);
      return res.status(500).send('DB error');
    }
    if (!rows?.length) return res.status(404).send('המשתמש לא נמצא');
    if (rows[0].role !== 'student') {
      return res.status(400).send('ניתן למחוק רק תלמידים');
    }

    // אפשר לעטוף בטרנזקציה אם יש pool תומך; כאן מריצים ברצף
    const queries = [
      // פריטי חשבוניות של חשבוניות השייכות לשיעורי התלמיד
      `DELETE ii FROM invoice_items ii
        JOIN invoices i ON i.id = ii.invoice_id
        JOIN lessons  l ON l.id = i.lesson_id
        WHERE l.user_id = ?`,

      // חשבוניות לשיעורים של התלמיד
      `DELETE i FROM invoices i
        JOIN lessons l ON l.id = i.lesson_id
        WHERE l.user_id = ?`,

      // תשלומים לשיעורים של התלמיד
      `DELETE p FROM payments p
        JOIN lessons l ON l.id = p.lesson_id
        WHERE l.user_id = ?`,

      // שיעורים של התלמיד
      `DELETE FROM lessons WHERE user_id = ?`,

      // ולבסוף – המשתמש עצמו
      `DELETE FROM users WHERE user_id = ? AND role='student'`
    ];

    const run = (i = 0) => {
      if (i >= queries.length) return res.json({ ok: true, deleted: userId });
      db.query(queries[i], [userId], (err) => {
        if (err) {
          console.error('delete user step error:', err);
          return res.status(500).send('DB error');
        }
        run(i + 1);
      });
    };
    run();
  });
});

module.exports = router;
