
function allowRoles(...allowedRoles) {
  return (req, res, next) => {
    // Ensure the authentication middleware ran first.
    if (!req.user) {
      return res.status(401).json({
        message: "Authentication required. Please log in.",
      });
    }

    // Check whether the user's role is permitted.
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        message: "Access denied. You do not have permission.",
      });
    }

    next();
  };
}

module.exports = { allowRoles };
