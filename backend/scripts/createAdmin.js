import 'dotenv/config';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { Admin } from '../models.js';

import dns from 'node:dns';
dns.setServers(['8.8.8.8', '1.1.1.1']);


const { MONGODB_URI, ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
if (!ADMIN_EMAIL || !ADMIN_PASSWORD || ADMIN_PASSWORD.length < 6) throw new Error('Set ADMIN_EMAIL and a 12+ character ADMIN_PASSWORD');
await mongoose.connect(MONGODB_URI);
if (await Admin.countDocuments()) console.log('An admin already exists.');
else {
  await Admin.create({ email: ADMIN_EMAIL, passwordHash: await bcrypt.hash(ADMIN_PASSWORD, 12) });
  console.log('Admin created. Remove ADMIN_PASSWORD from .env now.');
}
await mongoose.disconnect();
