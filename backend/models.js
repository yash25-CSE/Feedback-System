import mongoose from 'mongoose';
export const DEPARTMENTS = ['Engineering','Human Resources','Finance','IT','Operations','Administration','Other'];
export const QUALITY = ['Excellent','Good','Average','Poor'];
export const MEALS = ['Breakfast','Lunch','Evening Snacks','Dinner','Other'];

const feedback = new mongoose.Schema({
  punchingNumber: String,
  employeeName: String,
  department: { type: String, enum: DEPARTMENTS, required: true },
  anonymous: { type: Boolean, default: false },
  overallRating: { type: Number, min: 1, max: 5, required: true },
  foodQuality: { type: String, enum: QUALITY, required: true },
  mealType: { type: String, enum: MEALS, required: true },
  suggestions: { type: String, maxlength: 2000 },
  complaintCategory: String,
  uploadedPhoto: String,
  complaintStatus: { type: String, enum: ['Pending','Under Review','Resolved'], default: 'Pending' },
  adminNotes: [{ text: String, at: Date }],
  idempotencyKey: { type: String, unique: true, required: true }
}, { timestamps: true });
['createdAt','department','overallRating','foodQuality','punchingNumber'].forEach(f => feedback.index({ [f]: 1 }));
export const Feedback = mongoose.model('Feedback', feedback);

export const Admin = mongoose.model('Admin', new mongoose.Schema({
  email: { type: String, unique: true, required: true, lowercase: true },
  passwordHash: { type: String, required: true },
  role: { type: String, default: 'admin' }
}, { timestamps: true }));

export const Employee = mongoose.model('Employee', new mongoose.Schema({
  punchingNumber: { type: String, unique: true, required: true },
  name: { type: String, required: true }
}, { timestamps: true }));
