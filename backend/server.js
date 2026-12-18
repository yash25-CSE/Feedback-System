import 'dotenv/config';
import express from 'express';
import mongoose from 'mongoose';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import multer from 'multer';
import sharp from 'sharp';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import fs from 'fs/promises';
import { body, validationResult } from 'express-validator';
import { Feedback, Admin, Employee, DEPARTMENTS, QUALITY, MEALS } from './models.js';
import adminRoutes from './admin.js';
import dns from 'node:dns';
dns.setServers(['8.8.8.8', '1.1.1.1']);

const { MONGODB_URI, JWT_SECRET, CLIENT_URL, PORT = 5000 } = process.env;
if (!MONGODB_URI || !JWT_SECRET || !CLIENT_URL) throw new Error('Missing values in .env');

const app = express();
app.set('trust proxy', 1);
app.use(helmet(), cors({ origin: CLIENT_URL, credentials: true }), express.json({ limit: '20kb' }), cookieParser());

const limit = max => rateLimit({ windowMs: 15 * 60 * 1000, max, message: { message: 'Too many attempts. Try again in 15 minutes.' } });
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => ['image/jpeg','image/png','image/webp'].includes(file.mimetype)
    ? cb(null, true) : cb(Object.assign(new Error('Use a JPG, PNG or WEBP image.'), { status: 400 }))
});
const check = (req, res, next) => {
  const e = validationResult(req);
  e.isEmpty() ? next() : res.status(400).json({ message: e.array()[0].msg });
};
const identity = field => body(field).if(body('anonymous').equals('false'))
  .isString().trim().isLength({ min: 2, max: 80 }).withMessage(`Enter a valid ${field === 'employeeName' ? 'name' : 'punching number'}.`);

// Fills in the employee name from the uploaded list
app.get('/api/employee/:number', limit(500), async (req, res, next) => {
  try {
    const e = await Employee.findOne({ punchingNumber: String(req.params.number).trim().toUpperCase() }).lean();
    e ? res.json({ name: e.name }) : res.status(404).json({ message: 'Your punching number is not valid.' });
  } catch (err) { next(err); }
});

// Large limit: a whole office may share one IP address
app.post('/api/feedback', limit(200), upload.single('photo'),
  body('anonymous').isIn(['true','false']),
  identity('punchingNumber'),
  body('department').isIn(DEPARTMENTS).withMessage('Choose a department.'),
  body('overallRating').isInt({ min: 1, max: 5 }).withMessage('Choose a star rating.'),
  body('foodQuality').isIn(QUALITY).withMessage('Choose the food quality.'),
  body('mealType').isIn(MEALS).withMessage('Choose a meal.'),
  body('suggestions').optional().isString().trim().isLength({ max: 2000 }),
  body('idempotencyKey').isUUID(),
  check,
  async (req, res, next) => {
    try {
      const b = req.body, anonymous = b.anonymous === 'true';
      if (await Feedback.exists({ idempotencyKey: b.idempotencyKey })) return res.json({ success: true });
      let who = {};
      if (!anonymous) { // the name always comes from the employee list, never from the browser
        const emp = await Employee.findOne({ punchingNumber: b.punchingNumber.trim().toUpperCase() }).lean();
        if (!emp) return res.status(400).json({ message: 'Your punching number is not valid.' });
        who = { punchingNumber: emp.punchingNumber, employeeName: emp.name };
      }
      let uploadedPhoto;
      if (req.file) {
        // Re-encoding rejects fake images and strips EXIF data such as GPS
        const image = await sharp(req.file.buffer).rotate().resize({ width: 1600, withoutEnlargement: true }).webp().toBuffer()
          .catch(() => { throw Object.assign(new Error('That image could not be read.'), { status: 400 }); });
        uploadedPhoto = `${b.idempotencyKey}.webp`;
        await fs.mkdir('uploads', { recursive: true });
        await fs.writeFile(`uploads/${uploadedPhoto}`, image);
      }
      await Feedback.create({
        ...who,
        anonymous, department: b.department, overallRating: Number(b.overallRating), foodQuality: b.foodQuality,
        mealType: b.mealType, suggestions: b.suggestions, uploadedPhoto, idempotencyKey: b.idempotencyKey
      });
      res.status(201).json({ success: true });
    } catch (e) {
      if (e.code === 11000) return res.json({ success: true });
      next(e);
    }
  });

app.post('/api/admin/login', limit(10), body('email').isEmail(), body('password').isString().notEmpty(), check, async (req, res, next) => {
  try {
    const admin = await Admin.findOne({ email: String(req.body.email).toLowerCase() });
    if (!admin || !await bcrypt.compare(req.body.password, admin.passwordHash)) return res.status(401).json({ message: 'Wrong email or password.' });
    res.cookie('token', jwt.sign({ id: admin.id, role: admin.role }, JWT_SECRET, { expiresIn: '2h' }),
      { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'strict', maxAge: 7200000 }).json({ success: true });
  } catch (e) { next(e); }
});
app.post('/api/admin/logout', (req, res) => res.clearCookie('token').json({ success: true }));

app.use('/api/admin', adminRoutes);

app.use((err, req, res, next) => {
  const status = err.code === 'LIMIT_FILE_SIZE' ? 400 : err.status || 500;
  if (status === 500) console.error(err.message);
  res.status(status).json({ message: err.code === 'LIMIT_FILE_SIZE' ? 'Photo must be 5 MB or smaller.' : status === 500 ? 'Something went wrong. Try again.' : err.message });
});

await mongoose.connect(MONGODB_URI);
console.log('MongoDB connected');
app.listen(PORT, () => console.log(`API on port ${PORT}`));
