
const express = require("express");

const Child = require("../models/Child");
const User = require("../models/User");
const { protect } = require("../middleware/authMiddleware");
const { allowRoles } = require("../middleware/roleMiddleware");
const {
  SUPPORTED_LANGUAGES,
  getModuleProgress,
} = require("../utils/learningStats");

const router = express.Router();

// Helper to extract clean alphabet and number lists from completed item IDs
function extractCompletedCategories(completedItems = []) {
  const completedAlphabets = Array.from(
    new Set(
      completedItems
        .map((id) =>
          id.includes("_")
            ? id.split("_").pop().trim().toUpperCase()
            : id.trim().toUpperCase()
        )
        .filter((char) => /^[A-Z]$/.test(char))
    )
  ).sort();

  const completedNumbers = Array.from(
    new Set(
      completedItems
        .map((id) =>
          id.includes("_") ? id.split("_").pop().trim() : id.trim()
        )
        .filter((char) => /^[0-9]+$/.test(char))
    )
  ).sort((a, b) => Number(a) - Number(b));

  return { completedAlphabets, completedNumbers };
}

// ==========================================
// Get the logged-in parent's child profile
// GET /api/children/me
// ==========================================
router.get("/me", protect, allowRoles("user"), async (req, res) => {
  try {
    const child = await Child.findOne({
      parent: req.user._id,
    });

    if (!child) {
      return res.status(404).json({
        message: "Child profile not found.",
      });
    }

    return res.status(200).json({
      message: "Child profile retrieved successfully.",
      child: {
        id: child._id,
        name: child.name,
        age: child.age,
        preferredLanguage: child.preferredLanguage,
        completedItems: child.completedItems || [],
      },
    });
  } catch (error) {
    console.error("Get child profile error:", error.message);

    return res.status(500).json({
      message: "Could not retrieve child profile.",
    });
  }
});

// ==========================================
// Update the logged-in parent's child profile
// PUT /api/children/me
// ==========================================
router.put("/me", protect, allowRoles("user"), async (req, res) => {
  try {
    const { name, age, preferredLanguage } = req.body;
    const updates = {};

    // Validate child name if provided
    if (name !== undefined) {
      if (typeof name !== "string" || !name.trim()) {
        return res.status(400).json({
          message: "Child name must be a non-empty string.",
        });
      }

      updates.name = name.trim();
    }

    // Validate child age if provided
    if (age !== undefined) {
      const parsedAge = Number(age);

      if (
        age === "" ||
        !Number.isInteger(parsedAge) ||
        parsedAge < 1 ||
        parsedAge > 18
      ) {
        return res.status(400).json({
          message: "Child age must be a whole number between 1 and 18.",
        });
      }

      updates.age = parsedAge;
    }

    // Validate preferred language if provided
    if (preferredLanguage !== undefined) {
      if (!SUPPORTED_LANGUAGES.includes(preferredLanguage)) {
        return res.status(400).json({
          message: `Preferred language must be one of: ${SUPPORTED_LANGUAGES.join(", ")}.`,
        });
      }

      updates.preferredLanguage = preferredLanguage;
    }

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({
        message: "Provide at least one valid field to update.",
      });
    }

    // Find only the child linked to the authenticated parent
    const child = await Child.findOne({
      parent: req.user._id,
    });

    if (!child) {
      return res.status(404).json({
        message: "Child profile not found.",
      });
    }

    const parent =
      updates.age !== undefined || updates.preferredLanguage !== undefined
        ? await User.findById(req.user._id)
        : null;
    if (
      (updates.age !== undefined || updates.preferredLanguage !== undefined) &&
      !parent
    ) {
      return res.status(404).json({ message: "Parent account not found." });
    }

    Object.assign(child, updates);
    if (parent) {
      if (updates.age !== undefined) parent.learnerAge = updates.age;
      if (updates.preferredLanguage !== undefined) {
        parent.preferredLanguage = updates.preferredLanguage;
      }
      await parent.validate();
    }

    await child.save();
    if (parent) {
      await parent.save();
    }

    return res.status(200).json({
      message: "Child profile updated successfully.",
      child: {
        id: child._id,
        name: child.name,
        age: child.age,
        preferredLanguage: child.preferredLanguage,
        completedItems: child.completedItems || [],
      },
    });
  } catch (error) {
    console.error("Update child profile error:", error.message);

    return res.status(500).json({
      message: "Could not update child profile.",
    });
  }
});

// ==========================================
// Get the child's learning progress (completed alphabets & numbers)
// GET /api/children/me/progress
// ==========================================
router.get("/me/progress", protect, allowRoles("user"), async (req, res) => {
  try {
    const child = await Child.findOne({ parent: req.user._id });

    if (!child) {
      return res.status(404).json({ message: "Child profile not found." });
    }

    const { completedAlphabets, completedNumbers } = extractCompletedCategories(
      child.completedItems
    );

    return res.status(200).json({
      childId: child._id,
      childName: child.name,
      completedItems: child.completedItems || [],
      completedAlphabets,
      completedNumbers,
      ...getModuleProgress(child),
    });
  } catch (error) {
    console.error("Get progress error:", error.message);
    return res.status(500).json({ message: "Could not retrieve learning progress." });
  }
});

// ==========================================
// Toggle a learning item's completed status
// POST /api/children/me/progress/toggle
// Body: { itemIdentifier: string }
// ==========================================
router.post("/me/progress/toggle", protect, allowRoles("user"), async (req, res) => {
  try {
    const { itemIdentifier } = req.body;

    if (!itemIdentifier || typeof itemIdentifier !== "string") {
      return res
        .status(400)
        .json({ message: "itemIdentifier is required as a non-empty string." });
    }

    const child = await Child.findOne({ parent: req.user._id });

    if (!child) {
      return res.status(404).json({ message: "Child profile not found." });
    }

    if (!Array.isArray(child.completedItems)) {
      child.completedItems = [];
    }

    const trimmedId = itemIdentifier.trim();
    const index = child.completedItems.indexOf(trimmedId);
    let isCompleted = false;

    if (index > -1) {
      child.completedItems.splice(index, 1);
      isCompleted = false;
    } else {
      child.completedItems.push(trimmedId);
      isCompleted = true;
    }

    await child.save();

    const { completedAlphabets, completedNumbers } = extractCompletedCategories(
      child.completedItems
    );

    return res.status(200).json({
      message: isCompleted
        ? "Item marked as learned."
        : "Item marked as not learned.",
      itemIdentifier: trimmedId,
      isCompleted,
      completedItems: child.completedItems,
      completedAlphabets,
      completedNumbers,
    });
  } catch (error) {
    console.error("Toggle progress error:", error.message);
    return res.status(500).json({ message: "Could not update learning progress." });
  }
});

module.exports = router;
module.exports.extractCompletedCategories = extractCompletedCategories;
