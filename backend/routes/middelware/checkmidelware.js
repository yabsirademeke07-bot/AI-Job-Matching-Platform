const jwt = require('jsonwebtoken');
const { getJwtSecret } = require('../../config/jwt');

// Verify the request's authentication token.
const protect = async (req, res, next) => {
  let token;

  // Check for a bearer token in the request header.
  if (
    req.headers.authorization &&
    req.headers.authorization.startsWith('Bearer')
  ) {
    try {
      // Extract the token.
      token = req.headers.authorization.split(' ')[1];

      // Verify the token.
      const decoded = jwt.verify(token, getJwtSecret());

      // Attach the user payload to the request.
      req.user = decoded;

      return next();
    } catch (error) {
      console.error('JWT Verification Error:', error.message);
      return res.status(401).json({
        success: false,
        message: 'Invalid or expired token. Please log in again.',
      });
    }
  }

  // Reject requests without a token.
  if (!token) {
    return res.status(401).json({
      success: false,
      message: 'Authentication token not found. Please log in.',
    });
  }
};

// Restrict access by user role.
const authorize = (...allowedRoles) => {
  return (req, res, next) => {
    if (!req.user || !req.user.role) {
      return res.status(403).json({
        success: false,
        message: 'You are not authorized to access this resource.',
      });
    }

    // Reject roles that are not in the allowed list.
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: `Your role (${req.user.role}) is not authorized to access this page or API.`,
      });
    }

    next();
  };
};

module.exports = { 
  protect, 
  authorize 
};