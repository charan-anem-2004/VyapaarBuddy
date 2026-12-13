const express = require('express');
const fs = require('fs');
const path = require('path');
const router = express.Router();
const upload = require('../middleware/uploadLogo');
const authMiddleware = require('../middleware/authMiddleware');

// POST /api/logo/upload
router.post('/upload', authMiddleware, (req, res) => {
  upload.single('logo')(req, res, (err) => {
    if (err) {
      const msg = err.code === 'LIMIT_FILE_SIZE' ? 'Logo must be 2 MB or smaller' : err.message;
      return res.status(400).json({ error: msg });
    }
    if (!req.file) {
      return res.status(400).json({ error: 'No logo file uploaded' });
    }

    // Remove an older logo of the other type (e.g. old .png after uploading a .jpg)
    const dir = path.join(__dirname, '..', 'uploads', 'logos');
    ['.png', '.jpg'].forEach((ext) => {
      const old = `${req.user.id}${ext}`;
      if (old !== req.file.filename) fs.unlink(path.join(dir, old), () => {});
    });

    res.json({ url: `/uploads/logos/${req.file.filename}` });
  });
});

module.exports = router;
