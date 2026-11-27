
const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

const User = require("../models/User");
const Child = require("../models/Child");
const { protect } = require("../middleware/authMiddleware");
const { allowRoles } = require("../middleware/roleMiddleware");
const { SUPPORTED_LANGUAGES } = require("../utils/learningStats");
const { getOnboardingProfile } = require("../utils/onboarding");

const router = express.Router();

// ==========================================
// Parent and Child Registration
// POST /api/auth/register
// ==========================================
router.post("/register", async (req, res) => {
  let parent;

  try {
    const {
      parentName,
      email,
      password,
      childName,
      childAge,
      preferredLanguage,
    } = req.body;

    // Validate required fields
    if (
      typeof parentName !== "string" ||
      !parentName.trim() ||
      typeof email !== "string" ||
      !email.trim() ||
      typeof password !== "string" ||
      !password ||
      password.length < 8 ||
      typeof childName !== "string" ||
      !childName.trim() ||
      childAge === undefined
    ) {
      return res.status(400).json({
        message:
          "Please provide valid parent and child details. Password must be at least 8 characters.",
      });
    }

    // Validate child age
    const age = Number(childAge);

    if (!Number.isInteger(age) || age < 1 || age > 18) {
      return res.status(400).json({
        message:
          "Child age must be a whole number between 1 and 18.",
      });
    }

    // Validate preferred language
    const language = preferredLanguage || "English";

    if (!SUPPORTED_LANGUAGES.includes(language)) {
      return res.status(400).json({
        message:
          `Preferred language must be one of: ${SUPPORTED_LANGUAGES.join(", ")}.`,
      });
    }

    const normalizedEmail = email.trim().toLowerCase();

    // Check whether the email already exists
    const existingUser = await User.findOne({
      email: normalizedEmail,
    });

    if (existingUser) {
      return res.status(409).json({
        message: "This email is already registered.",
      });
    }

    // Hash password before storing it
    const hashedPassword = await bcrypt.hash(password, 12);

    // Public registration can only create a user account.
    // Admin accounts must be created separately.
    parent = await User.create({
      name: parentName.trim(),
      email: normalizedEmail,
      password: hashedPassword,
      role: "user",
      preferredLanguage: language,
      learnerAge: age,
      onboardingCompleted: false,
    });

    // Create the child's profile linked to the parent
    await Child.create({
      parent: parent._id,
      name: childName.trim(),
      age,
      preferredLanguage: language,
    });

    return res.status(201).json({
      message: "Parent and child registered successfully.",
      user: {
        id: parent._id,
        name: parent.name,
        email: parent.email,
        role: parent.role,
        ...getOnboardingProfile(parent),
      },
    });
  } catch (error) {
    console.error("Registration error:", error.message);

    // Roll back parent creation if child creation fails
    if (parent?._id) {
      try {
        await User.deleteOne({ _id: parent._id });
      } catch (rollbackError) {
        console.error(
          "Registration rollback error:",
          rollbackError.message
        );
      }
    }

    if (error.code === 11000) {
      return res.status(409).json({
        message: "This email is already registered.",
      });
    }

    return res.status(500).json({
      message: "Registration failed. Please try again.",
    });
  }
});

// ==========================================
// Parent Login
// POST /api/auth/login
// ==========================================
router.post("/login", async (req, res) => {
  try {
    const { email, password } = req.body;

    // Validate input
    if (
      typeof email !== "string" ||
      !email.trim() ||
      typeof password !== "string" ||
      !password
    ) {
      return res.status(400).json({
        message: "Please provide email and password.",
      });
    }

    // Check JWT configuration
    if (!process.env.JWT_SECRET) {
      console.error("JWT_SECRET is not configured.");

      return res.status(500).json({
        message: "Server authentication is not configured.",
      });
    }

    const normalizedEmail = email.trim().toLowerCase();

    // Find parent account
    const user = await User.findOne({
      email: normalizedEmail,
    });

    if (!user) {
      return res.status(401).json({
        message: "Invalid email or password.",
      });
    }

    // Compare entered password with stored hash
    const passwordMatches = await bcrypt.compare(
      password,
      user.password
    );

    if (!passwordMatches) {
      return res.status(401).json({
        message: "Invalid email or password.",
      });
    }

    // Generate JWT token
    const token = jwt.sign(
      {
        userId: user._id.toString(),
        role: user.role,
      },
      process.env.JWT_SECRET,
      { expiresIn: "1d" }
    );

    // Fetch associated child profile for parent accounts
    const child =
      user.role === "user"
        ? await Child.findOne({ parent: user._id })
        : null;

    return res.status(200).json({
      message: "Login successful.",
      token,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        ...getOnboardingProfile(user, child),
      },
      child: child
        ? {
            id: child._id,
            name: child.name,
            age: child.age,
            preferredLanguage: child.preferredLanguage,
            completedItems: child.completedItems || [],
          }
        : null,
    });
  } catch (error) {
    console.error("Login error:", error.message);

    return res.status(500).json({
      message: "Login failed. Please try again.",
    });
  }
});

// ==========================================
// Get Logged-in User Profile
// GET /api/auth/me
// Requires a valid JWT token
// ==========================================
router.get("/me", protect, async (req, res) => {
  try {
    // The protect middleware verifies the token
    // and attaches the authenticated user to req.user.
    const user = req.user;

    // Fetch associated child profile
    const child =
      user.role === "user"
        ? await Child.findOne({ parent: user._id })
        : null;

    return res.status(200).json({
      message: "Authenticated successfully.",
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        ...getOnboardingProfile(user, child),
      },
      child: child
        ? {
            id: child._id,
            name: child.name,
            age: child.age,
            preferredLanguage: child.preferredLanguage,
            completedItems: child.completedItems || [],
          }
        : null,
    });
  } catch (error) {
    console.error("Profile error:", error.message);

    return res.status(500).json({
      message: "Could not fetch profile.",
    });
  }
});

// Admin-only test endpoint
// GET /api/auth/admin-test
router.get(
  "/admin-test",
  protect,
  allowRoles("admin"),
  (req, res) => {
    return res.status(200).json({
      message: "Admin access granted successfully.",
      role: req.user.role,
    });
  }
);
module.exports = router;
