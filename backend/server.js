const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');

const app = express();
app.use(cors());
app.use(express.json({ limit: '50mb' }));

mongoose.connect('mongodb://127.0.0.1:27017/imageVault');

// --- SCHEMAS ---
const ImageSchema = new mongoose.Schema({
  keyHash: { type: String, required: true, unique: true },
  imageData: { type: String, required: true },
  expiresAt: { type: Date, required: true }
});
ImageSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
const ImageVault = mongoose.model('ImageVault', ImageSchema);

const LockoutSchema = new mongoose.Schema({
  ip: String,
  attempts: { type: Number, default: 0 },
  lockUntil: { type: Date, default: Date.now }
});
const Lockout = mongoose.model('Lockout', LockoutSchema);

// --- ROUTES ---
app.post('/api/save', async (req, res) => {
  try {
    const { keyHash, imageData, duration, unit } = req.body;
    const multiplier = unit === 'min' ? 60 : 3600;
    const expiryDate = new Date(Date.now() + (parseInt(duration) * multiplier * 1000));

    await ImageVault.findOneAndUpdate({ keyHash }, { imageData, expiresAt: expiryDate }, { upsert: true });
    res.status(200).send(`Vaulted! Auto-delete at: ${expiryDate.toLocaleTimeString()}`);
  } catch (err) { res.status(500).send("DB Error"); }
});

app.get('/api/retrieve/:hash', async (req, res) => {
  const ip = req.ip;
  const status = await Lockout.findOne({ ip }) || new Lockout({ ip });

  if (status.lockUntil > Date.now()) {
    return res.status(403).json({ error: "Locked out due to too many failed attempts." });
  }

  const record = await ImageVault.findOne({ keyHash: req.params.hash });
  if (!record) {
    status.attempts += 1;
    if (status.attempts >= 3) status.lockUntil = Date.now() + 5 * 60 * 1000;
    await status.save();
    return res.status(404).json({ error: "Invalid Key" });
  }

  status.attempts = 0; await status.save();
  res.json(record);
});

app.listen(5000, () => console.log("🚀 Server running on 5000"));