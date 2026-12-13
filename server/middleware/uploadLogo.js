const multer = require('multer');
const path = require('path');
const fs = require('fs');

// PDFKit can only embed PNG and JPEG images
const ALLOWED = { 'image/png': '.png', 'image/jpeg': '.jpg' };

const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    const dir = path.join(__dirname, '..', 'uploads', 'logos');
    fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: function (req, file, cb) {
    // Extension comes from the validated mime type, never from the user's file name
    cb(null, `${req.user.id}${ALLOWED[file.mimetype]}`);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 2 * 1024 * 1024 }, // 2 MB
  fileFilter: (req, file, cb) => {
    if (!ALLOWED[file.mimetype]) {
      return cb(new Error('Only PNG or JPG logos are allowed'));
    }
    cb(null, true);
  }
});

module.exports = upload;
