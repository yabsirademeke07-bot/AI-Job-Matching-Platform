const express = require('express');
const multer = require('multer');
const path = require('path');
const authMiddleware = require('../middleware/authMiddleware');
const db = require('../config/db');
const {
  getProfile, updateProfile, saveProfile, listCollection, addCollectionItem,
  deleteCollectionItem, getApplications, getApplicationDetails, withdrawApplication,
  saveApplicationNote, getApplicationInterview, requestInterviewReschedule,
  uploadCv, updatePersonalInfo, updateSkills, uploadProfileAvatar, removeProfileAvatar
} = require('../controllers/jobSeekerController');

const router = express.Router();
const upload = multer({
  dest: path.join(__dirname, '..', 'uploads', 'cvs'),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, callback) => {
    const allowedTypes = ['application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'];
    callback(null, allowedTypes.includes(file.mimetype));
  },
});
const avatarUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024 },
  fileFilter: (_req, file, callback) => {
    callback(null, ['image/jpeg', 'image/png', 'image/gif'].includes(file.mimetype));
  },
});

router.use(authMiddleware);
const requireUploadedCv = async (req, res, next) => {
  try {
    const [rows] = await db.execute(
      'SELECT id FROM cvs WHERE user_id = ? AND is_active = TRUE LIMIT 1',
      [req.user.id],
    );
    if (!rows.length) {
      return res.status(403).json({
        success: false,
        code: 'CV_REQUIRED',
        message: 'Upload a CV before completing job seeker profile setup.',
        redirect_to: '/seeker/cv-upload',
      });
    }
    return next();
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Unable to verify CV upload.' });
  }
};
router.get('/profile', getProfile);
router.get('/profile/full', getProfile);
router.put('/profile', requireUploadedCv, updateProfile);
router.post('/profile', requireUploadedCv, updateProfile);
router.post('/profile/save', requireUploadedCv, saveProfile);
router.put('/profile/personal', requireUploadedCv, updatePersonalInfo);
router.post('/profile/avatar', avatarUpload.single('avatar'), uploadProfileAvatar);
router.delete('/profile/avatar', removeProfileAvatar);
router.put('/profile/skills', updateSkills);
router.get('/applications', getApplications);
router.get('/applications/:applicationId', getApplicationDetails);
router.post('/applications/:applicationId/withdraw', withdrawApplication);
router.post('/applications/:applicationId/notes', saveApplicationNote);
router.get('/applications/:applicationId/interview', getApplicationInterview);
router.post('/applications/:applicationId/interview/reschedule', requestInterviewReschedule);
router.post('/upload-cv', upload.single('cv'), uploadCv);
router.get('/:collection', listCollection);
router.post('/:collection', addCollectionItem);
router.delete('/:collection/:id', deleteCollectionItem);

module.exports = router;
