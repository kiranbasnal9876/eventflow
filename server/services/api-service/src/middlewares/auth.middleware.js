import jwt from 'jsonwebtoken';

/**
 * JWT Authentication Middleware
 * Validates Authorization: Bearer <token> header and attaches payload to req.user
 */
export function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.status(401).json({
      success: false,
      error: { message: 'Authentication required. No token provided.' }
    });
  }

  const secret = process.env.JWT_SECRET || 'eventflow_dev_jwt_secret_key_99887766554433221100';

  jwt.verify(token, secret, (err, decodedUser) => {
    if (err) {
      return res.status(403).json({
        success: false,
        error: { message: 'Invalid or expired token.' }
      });
    }

    req.user = decodedUser;
    next();
  });
}

/**
 * Role-Based Access Control (RBAC) Middleware
 * @param {...string} allowedRoles
 */
export function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user || !req.user.role) {
      return res.status(403).json({
        success: false,
        error: { message: 'Forbidden. No role assigned.' }
      });
    }

    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        error: {
          message: `Forbidden. Role '${req.user.role}' is not authorized. Allowed: ${allowedRoles.join(', ')}`
        }
      });
    }

    next();
  };
}

