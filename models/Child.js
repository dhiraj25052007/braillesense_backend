
const mongoose = require("mongoose");
const {
  SUPPORTED_LANGUAGES,
  MODULE_IDS,
} = require("../utils/learningStats");

const dailyLearningLogSchema = new mongoose.Schema(
  {
    date: {
      type: String,
      required: true,
    },
    seconds: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  { _id: false }
);

const moduleProgressSchema = new mongoose.Schema(
  {
    moduleId: {
      type: String,
      enum: MODULE_IDS,
      required: true,
    },
    currentIndex: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    currentItemId: {
      type: String,
      default: null,
      trim: true,
      maxlength: 160,
    },
    completed: {
      type: Boolean,
      default: false,
    },
    lastUpdatedAt: {
      type: Date,
      required: true,
      default: Date.now,
    },
    checkpoint: {
      batchId: { type: String, default: null, maxlength: 160 },
      itemIds: { type: [String], default: [] },
      questionOrder: { type: [String], default: [] },
      currentQuestionIndex: { type: Number, default: 0, min: 0 },
      answers: {
        type: [
          {
            questionId: { type: String, required: true, maxlength: 160 },
            itemId: { type: String, required: true, maxlength: 160 },
            status: {
              type: String,
              enum: ["pending", "correct", "wrong", "skipped"],
              default: "pending",
            },
          },
        ],
        default: [],
      },
      completed: { type: Boolean, default: false },
      introductionShown: { type: Boolean, default: false },
      lastUpdatedAt: { type: Date, default: null },
    },
  },
  { _id: false }
);

const childSchema = new mongoose.Schema(
  {
    parent: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    age: {
      type: Number,
      required: true,
      min: 1,
      max: 18,
    },
    preferredLanguage: {
      type: String,
      enum: SUPPORTED_LANGUAGES,
      default: "English",
    },
    // Track learning progress: array of completed item identifiers
    completedItems: {
      type: [String],
      default: [],
    },
    completedModules: {
      type: [
        {
          type: String,
          enum: MODULE_IDS,
        },
      ],
      default: [],
    },
    prologueCompleted: {
      type: Boolean,
      default: false,
    },
    moduleProgress: {
      type: [moduleProgressSchema],
      default: [],
    },
    currentStreak: {
      type: Number,
      default: 0,
      min: 0,
    },
    longestStreak: {
      type: Number,
      default: 0,
      min: 0,
    },
    lastActivityDate: {
      type: String,
      default: null,
    },
    lastStreakUpdateDate: {
      type: String,
      default: null,
    },
    dailyLearningLogs: {
      type: [dailyLearningLogSchema],
      default: [],
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Child", childSchema);
