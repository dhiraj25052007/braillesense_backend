
const express = require("express");
const mongoose = require("mongoose");
const Lesson = require("../models/Lesson");
const { protect } = require("../middleware/authMiddleware");
const { allowRoles } = require("../middleware/roleMiddleware");

const router = express.Router();

// Get published lessons for parents and learners
router.get("/", protect, allowRoles("user"), async (req, res) => {
  try {
    const lessons = await Lesson.find({ isPublished: true })
      .select("-__v")
      .sort({ createdAt: -1 });

    res.status(200).json({ lessons });
  } catch (error) {
    res.status(500).json({ message: "Failed to fetch lessons." });
  }
});

// Get all lessons for admin
router.get("/admin", protect, allowRoles("admin"), async (req, res) => {
  try {
    const lessons = await Lesson.find()
      .select("-__v")
      .sort({ createdAt: -1 });

    res.status(200).json({ lessons });
  } catch (error) {
    res.status(500).json({ message: "Failed to fetch lessons." });
  }
});

// Create a lesson (admin only)
router.post("/", protect, allowRoles("admin"), async (req, res) => {
  try {
    const {
      title,
      description,
      translations,
      language,
      category,
      difficulty,
      content,
      isPublished,
    } = req.body;

    const lesson = await Lesson.create({
      title,
      description,
      translations,
      language,
      category,
      difficulty,
      content,
      isPublished,
      createdBy: req.user._id,
    });

    res.status(201).json({
      message: "Lesson created successfully.",
      lesson,
    });
  } catch (error) {
    if (error.name === "ValidationError") {
      return res.status(400).json({
        message: "Invalid lesson details.",
        errors: error.message,
      });
    }

    res.status(500).json({ message: "Failed to create lesson." });
  }
});

// Get a single lesson
router.get("/:id", protect, async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: "Invalid lesson ID." });
    }

    const lesson = await Lesson.findById(req.params.id);

    if (!lesson) {
      return res.status(404).json({ message: "Lesson not found." });
    }

    // Learners cannot view unpublished lessons
    if (req.user.role !== "admin" && !lesson.isPublished) {
      return res.status(404).json({ message: "Lesson not found." });
    }

    if (!["admin", "user"].includes(req.user.role)) {
      return res.status(403).json({ message: "Access denied." });
    }

    res.status(200).json({ lesson });
  } catch (error) {
    res.status(500).json({ message: "Failed to fetch lesson." });
  }
});

// Update a lesson (admin only)
router.put("/:id", protect, allowRoles("admin"), async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: "Invalid lesson ID." });
    }

    const lesson = await Lesson.findById(req.params.id);

    if (!lesson) {
      return res.status(404).json({ message: "Lesson not found." });
    }

    const allowedFields = [
      "title",
      "description",
      "translations",
      "language",
      "category",
      "difficulty",
      "content",
      "isPublished",
    ];

    for (const field of allowedFields) {
      if (req.body[field] !== undefined) {
        lesson[field] = req.body[field];
      }
    }

    await lesson.save();

    res.status(200).json({
      message: "Lesson updated successfully.",
      lesson,
    });
  } catch (error) {
    if (error.name === "ValidationError") {
      return res.status(400).json({
        message: "Invalid lesson details.",
        errors: error.message,
      });
    }

    res.status(500).json({ message: "Failed to update lesson." });
  }
});

// Delete a lesson (admin only)
router.delete("/:id", protect, allowRoles("admin"), async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: "Invalid lesson ID." });
    }

    const lesson = await Lesson.findByIdAndDelete(req.params.id);

    if (!lesson) {
      return res.status(404).json({ message: "Lesson not found." });
    }

    res.status(200).json({ message: "Lesson deleted successfully." });
  } catch (error) {
    res.status(500).json({ message: "Failed to delete lesson." });
  }
});

module.exports = router;
